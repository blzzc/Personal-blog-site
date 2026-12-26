'use strict';

// The page has no shared credential. GitHub authorizes each write using
// the signed-in author's own fine-grained token, including the blob SHA.
function authorSession(request) {
  const ownerId = 143722142, repositoryId = 1453648902;
  const root = '/repos/blzzc/Personal-blog-site';
  const file = root + '/contents/docs/relearn.json';
  const shaPattern = /^[\da-f]{40}$/;
  let credential = '', currentSha = '', generation = 0;

  function clear() {
    credential = currentSha = '';
    generation++;
  }

  async function api(path, method = 'GET', data) {
    if (!credential) throw Error('请先登录作者账号。');
    const start = generation;
    let response;
    try {
      response = await request('https://api.github.com' + path, {
        method, credentials: 'omit', redirect: 'error', cache: 'no-store',
        referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(45000),
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: 'Bearer ' + credential,
          ...(data ? {'Content-Type': 'application/json'} : {})
        },
        body: data ? JSON.stringify(data) : undefined
      });
    } catch {
      throw Error(method === 'PUT' ? '网络中断，提交状态未知。请先在 GitHub 核对文章。' : '无法连接 GitHub，请检查网络后重试。');
    }
    if (start !== generation) throw Error('登录已结束。');
    if (response.status === 401) {
      clear();
      throw Error('令牌无效或已过期，请重新登录。');
    }
    if ([403,404].includes(response.status)) throw Error('GitHub 拒绝访问。请检查仓库选择、Contents 读写权限和 API 限额。');
    if ([409,422].includes(response.status)) throw Error('线上文件已变化或提交被拒绝。请保留草稿，重新登录后核对最新版本。');
    if (!response.ok) throw Error('GitHub 请求失败（' + response.status + '），请稍后重试。');
    const result = await response.json();
    if (start !== generation) throw Error('登录已结束。');
    return result;
  }

  async function verify() {
    const user = await api('/user');
    if (user.id !== ownerId) {
      clear();
      throw Error('该账号不是本站作者。请用 @blzzc 登录。');
    }
    const target = await api(root);
    if (target.id !== repositoryId || target.owner?.id !== ownerId || target.permissions?.push !== true) {
      clear();
      throw Error('无法确认作者的仓库权限，请检查令牌和仓库设置。');
    }
  }

  async function login(value) {
    clear();
    if (!/^github_pat_[A-Za-z0-9_]{20,}$/.test(value)) throw Error('请使用 GitHub 细粒度访问令牌。');
    credential = value;
    const attempt = generation;
    try {
      await verify();
      const info = await api(file + '?ref=main');
      if (info.type !== 'file' || !shaPattern.test(info.sha)) throw Error('无法确认文章文件的版本。');
      const blob = info.encoding === 'base64' ? info : await api(root + '/git/blobs/' + info.sha);
      if (blob.sha !== info.sha || blob.encoding !== 'base64' || !blob.content) throw Error('无法读取线上文章。');
      const bytes = Uint8Array.from(atob(blob.content), c => c.charCodeAt(0));
      const manifest = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes));
      validateManifest(manifest);
      currentSha = info.sha;
      return manifest;
    } catch (error) {
      if (attempt === generation) clear();
      if (error instanceof SyntaxError) throw Error('线上文章文件解析失败，请检查文件格式。');
      throw error;
    }
  }

  async function publish(manifest) {
    if (!credential || !currentSha) throw Error('请先登录作者账号。');
    validateManifest(manifest);
    const json = JSON.stringify(manifest, null, 2) + '\n';
    if (json.includes(credential)) throw Error('文章中含有访问令牌，请移除后重试。');
    const bytes = new TextEncoder().encode(json);
    if (bytes.length > 24 * 1024 * 1024) throw Error('公开文件超过 24 MB，请先缩小配图。');
    let binary = '';
    for (let i=0; i<bytes.length; i+=16384) binary += String.fromCharCode(...bytes.subarray(i,i+16384));
    await verify();
    const result = await api(file, 'PUT', {
      message: 'Update Re:Learn articles', branch: 'main', sha: currentSha, content: btoa(binary)
    });
    if (!shaPattern.test(result.content?.sha)) throw Error('未收到新版本号，请在 GitHub 核对提交状态。');
    currentSha = result.content.sha;
  }

  return {login, publish, clear, active: () => Boolean(credential && currentSha)};
}

const articleId = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
const sampleIds = ['feynman', 'indexing', 'gesture'];
const imageType = /^data:image\/(?:jpeg|gif|webp|png);base64,[a-zA-Z0-9+/=]+$/;
function validNote(n) {
  return n && [n.title,n.summary,n.body,n.category].every(v => typeof v === 'string')
    && Number.isFinite(n.date) && Math.abs(n.date)<8e15;
}

function validateManifest(data) {
  if (data?.format !== 'relearn-public-v1' || !Array.isArray(data.posts) || !Array.isArray(data.hidden)
    || !data.hidden.every(id => sampleIds.includes(id)) || !data.images || typeof data.images !== 'object'
    || Array.isArray(data.images) || !data.posts.every(p => typeof p.id === 'string' && articleId.test(p.id) && validNote(p.note))
    || new Set(data.posts.map(p => p.id)).size !== data.posts.length
    || !Object.entries(data.images).every(([key,src]) => articleId.test(key) && typeof src === 'string' && imageType.test(src))) {
    throw Error('线上文章格式异常，已停止写入。');
  }
}

// Only include images linked by this particular article. Never serialize the draft store.
function linkedImages(note, source) {
  const result = {};
  for (const [,key] of note.body.matchAll(/!\[[^\]\n]*\]\(\/api\/image\?id=([\da-f-]{36})\)/g)) {
    if (!articleId.test(key) || !imageType.test(source[key])) throw Error('文章缺少配图，请重新插入。');
    result[key] = source[key];
  }
  return result;
}

function changeArticle(live, id, note, photos = {}) {
  const next = {...live, posts:live.posts.filter(p => p.id !== id), images:{}};
  if (note) {
    const {title,body,summary,category,date} = note;
    if (!title.trim() || !body.trim()) throw Error('请补全标题和正文。');
    next.posts.push({id, note:{title,body,summary,category,date}});
  }
  const source = {...live.images,...photos};
  for (const row of next.posts) Object.assign(next.images,linkedImages(row.note,source));
  validateManifest(next);
  return next;
}

function importDrafts(data) {
  const rows = data.format === 'relearn-v1' ? data.entries : data.format === 'relearn-public-v1' ? data.posts : null;
  if (!Array.isArray(rows)) throw Error('请选择 Re:Learn 的 JSON 备份。');
  const drafts = [];
  for (const entry of rows) {
    if (sampleIds.includes(entry.id)) continue;
    const n = entry.draft || entry.published || entry.note;
    if (!validNote(n)) throw Error('文章格式不正确。');
    const {title,summary,category,date} = n;
    const photos = {}, keys = {};
    for (const [key,image] of Object.entries(linkedImages(n, data.images || {}))) {
      keys[key] = crypto.randomUUID();
      photos[keys[key]] = image;
    }
    const body = n.body.replace(/\/api\/image\?id=([\da-f-]{36})/g,(s,key) => keys[key] ? '/api/image?id='+keys[key] : s);
    drafts.push({id:crypto.randomUUID(), note:{title,summary,category,body,date}, photos, original:null});
  }
  return drafts;
}

async function openDraftStore() {
  const db = await new Promise((resolve,reject) => {
    const open = indexedDB.open('relearn-143722142-drafts',1);
    open.onupgradeneeded = () => open.result.createObjectStore('articles',{keyPath:'id'});
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  const entries = await new Promise((resolve,reject) => {
    const all = db.transaction('articles').objectStore('articles').getAll();
    all.onsuccess = () => resolve(new Map(all.result.map(row => [row.id,row])));
    all.onerror = () => reject(all.error);
  });

  async function update(changes) {
    const rows = changes.map(row => ({...row,revision:crypto.randomUUID()}));
    await new Promise((resolve,reject) => {
      const tx = db.transaction('articles','readwrite');
      const store = tx.objectStore('articles');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(Error('无法保存草稿，请检查浏览器的可用空间。'));
      for (const row of rows) {
        const query = store.get(row.id);
        query.onsuccess = () => {
          if (query.result?.revision !== entries.get(row.id)?.revision) {
            tx.abort();
            reject(Error('其他标签页已修改草稿。请先复制内容，再刷新页面。'));
            return;
          }
          if (row.note) store.put(row);
          else store.delete(row.id);
        };
      }
    });
    for (const row of rows) {
      if (row.note) entries.set(row.id,row);
      else entries.delete(row.id);
    }
  }

  return {entries,update,close:()=>db.close()};
}

function setupAuthor(examples) {
  const $ = byId, session = authorSession(window.fetch.bind(window));
  const fields = ['title','category','summary','body'];
  const safeSite = location.origin === 'https://blzzc.github.io'
    && /^\/Personal-blog-site\/(?:index\.html)?$/.test(location.pathname) && window.self === window.top;
  let live, drafts, selected = '', baseline = '', photos = {}, busy = false;
  let afterLeave, pendingChange, readerScroll = 0, studioScroll = 0, viewHash = '';
  let timer, sequence = 0;
  const signedIn = () => session.active() && !!live;
  const editing = () => signedIn() && !$('studio').hidden && !!selected;
  const published = id => live.posts.find(p => p.id === id)?.note;
  const current = () => Object.fromEntries(fields.map(k => [k,$(k).value]));
  const dirty = () => !!selected && JSON.stringify(current()) !== baseline;

  function notify(message) {
    clearTimeout(timer);
    $('status').textContent = message;
    if (message) timer = setTimeout(() => $('status').textContent = '',6500);
  }
  function lock(value) {
    busy = value;
    $('verify').disabled = $('credential').disabled = $('mode').disabled = $('logout').disabled = value;
    $('studio').inert = value;
    $('verify').textContent = value ? '正在验证…' : '验证并进入创作模式 ↗';
  }
  function updateHeader() {
    const author = signedIn(), writing = !$('studio').hidden;
    $('search').hidden = writing;
    $('modeLabel').textContent = !author ? '作者登录' : writing ? '读者视图' : '创作模式';
    $('mode').classList.toggle('is-author',author && !writing);
    $('search').classList.toggle('acid',!author);
    $('logout').hidden = !author;
  }
  function showStudio() {
    if (!signedIn()) return;
    readerScroll = window.scrollY;
    viewHash = location.hash;
    $('home').hidden = $('reading').hidden = true;
    $('studio').hidden = false;
    updateHeader();
    document.title = '创作模式 · Re:Learn';
    window.scrollTo(0,studioScroll);
  }
  function showReader() {
    if (!$('studio').hidden) studioScroll = window.scrollY;
    $('studio').hidden = true;
    updateHeader();
    const previousReview = $('review').value;
    const previousId = active?.id;
    const same = viewHash === location.hash;
    if (same && previousId && !posts.some(p => p.id === previousId)) {
      history.replaceState(null,'','#home');
      readerScroll = 0;
    }
    route();
    if (same) {
      if (active && active.id === previousId && previousReview) {
        $('review').value = previousReview;
        check();
      }
      window.scrollTo(0,readerScroll);
    }
  }
  function clearEditor() {
    selected = baseline = '';
    photos = {};
    for (const key of fields) $(key).value = '';
    $('preview').replaceChildren();
    $('compose').hidden = true;
    $('photo').value = $('file').value = '';
  }
  function logout() {
    sequence++;
    session.clear();
    drafts?.close();
    drafts = live = pendingChange = afterLeave = null;
    clearEditor();
    $('mine').replaceChildren();
    $('publishText').textContent = $('authorTotal').textContent = $('credential').value = '';
    $('desk').hidden = true;
    for (const id of ['login','leave','publish']) if ($(id).open) $(id).close();
    lock(false);
    notify('');
    if (!$('studio').hidden) showReader();
    else updateHeader();
  }
  function authError(text) {
    $('authError').textContent = text;
    $('authError').hidden = !text;
  }
  function loginDialog() {
    $('credential').value = '';
    $('loginControls').hidden = !safeSite;
    authError(safeSite ? '' : '请直接打开 https://blzzc.github.io/Personal-blog-site/ 登录。');
    $('login').showModal();
    if (safeSite) $('credential').focus();
  }
  function cancelLogin() {
    if (busy) {
      sequence++;
      session.clear();
      lock(false);
    }
    $('credential').value = '';
    $('login').close();
  }
  async function authenticate() {
    if (busy || !safeSite || !$('login').open || signedIn()) return;
    const attempt = ++sequence;
    authError('');
    lock(true);
    try {
      const check = session.login($('credential').value.trim());
      $('credential').value = '';
      const latest = await check;
      if (sequence !== attempt) return;
      let store;
      try { store = await openDraftStore(); } catch { store = null; }
      if (sequence !== attempt) { store?.close(); return; }
      live = latest;
      drafts = store;
      posts = combine(live,examples);
      feed();
      $('login').close();
      studioScroll = 0;
      showStudio();
      showList();
      if (!drafts) notify('无法保存草稿或发布。请允许浏览器使用网站存储后重新登录。');
    } catch (error) {
      if (attempt !== sequence) return;
      session.clear();
      authError(error.message);
    } finally {
      if (attempt === sequence) lock(false);
    }
  }
  function showList() {
    if (!signedIn()) return;
    clearEditor();
    $('desk').hidden = false;
    const rows = new Map(live.posts.map(p => [p.id,{id:p.id,note:p.note,online:true}]));
    for (const d of drafts?.entries.values() || []) {
      if (!articleId.test(d.id) || !validNote(d.note)) continue;
      rows.set(d.id, {id:d.id,note:d.note,online:rows.has(d.id),draft:true});
    }
    $('authorTotal').textContent = String(rows.size).padStart(2,'0');
    $('samples').textContent = live.hidden.length === sampleIds.length ? '显示示例文章' : '隐藏示例文章';
    $('mine').innerHTML = [...rows.values()].sort((a,b) => b.note.date-a.note.date).map(row => {
      const label = row.draft ? (row.online ? '修改草稿' : '草稿') : '已发布';
      const action = (key,text,style) => '<button class="'+style+'" data-action="'+key+'" data-key="'+row.id+'">'+text+'</button>';
      return '<article class="paper item"><div><span class="tag tint'+(row.draft?0:1)+'">'+label+'</span><time>'+stamp(row.note.date)+'</time><h3>'+
        escapeHTML(row.note.title || '未命名文章')+'</h3></div><div class="controls">'+
        action('edit',row.draft?'继续写':'编辑','btn acid')+
        (row.draft ? action('drop','删除草稿','plain danger') : '')+
        (row.online ? action('unpublish','撤下','plain danger') : '')+'</div></article>';
    }).join('') || '<div class="empty paper"><b>写下第一篇文章</b>可以先存草稿，等讲清楚了再发布。</div>';
    window.scrollTo(0,0);
  }

  function edit(id = crypto.randomUUID()) {
    if (!signedIn() || busy || $('studio').hidden || !articleId.test(id)) return;
    if (!drafts) { notify('无法保存草稿。请允许浏览器使用网站存储后重新登录。'); return; }
    const draft = drafts?.entries.get(id), remote = published(id) || null;
    if (draft && JSON.stringify(draft.original) !== JSON.stringify(remote)
      && !confirm('这篇文章的线上版本已经改变。继续打开本地草稿？发布前请先核对读者视图。')) return;
    selected = id;
    const note = draft?.note || remote;
    photos = {...draft?.photos};
    for (const key of fields) $(key).value = note?.[key] || '';
    baseline = JSON.stringify(current());
    $('desk').hidden = true;
    $('compose').hidden = false;
    $('ready').textContent = remote ? '更新文章' : '发布文章';
    preview(false);
    window.scrollTo(0,0);
    $('title').focus();
  }
  function preview(on) {
    if (!editing()) return;
    $('input').hidden = on;
    $('preview').hidden = !on;
    $('toggle').textContent = on ? '继续编辑' : '预览';
    if (!on) return;
    const n = current(), readerImages = images;
    try {
      images = {...live.images,...photos};
      $('preview').innerHTML = '<h1>'+escapeHTML(n.title || '未命名文章')+'</h1>'+
        (n.summary ? '<p class="intro">'+escapeHTML(n.summary)+'</p>' : '')+
        '<div class="prose">'+markdown(n.body)+'</div>';
    } finally { images = readerImages; }
  }

  async function perform(task) {
    if (busy || !signedIn() || $('studio').hidden) return;
    const start = sequence;
    lock(true);
    try {
      await task();
    } catch (error) {
      if (start !== sequence) return;
      if (!session.active()) logout();
      notify(error.message);
    } finally {
      if (start === sequence) lock(false);
    }
  }
  async function saveDraft() {
    if (!drafts) throw Error('请允许浏览器存储后再存草稿。');
    const note = {...current(),date:Date.now()};
    const original = published(selected) || null;
    const linked = linkedImages(note,{...live.images,...photos});
    await drafts.update([{id:selected,note,original,photos:linked}]);
    baseline = JSON.stringify(current());
  }
  function save(done) {
    if (!editing()) return;
    perform(async () => {
      await saveDraft();
      notify('草稿已保存在当前浏览器。');
      if (done) done();
    });
  }
  function leave(done) {
    if (busy || !signedIn()) return;
    if (!dirty()) { done(); return; }
    if ($('studio').hidden) showStudio();
    afterLeave = done;
    $('leave').showModal();
  }
  function confirmChange(kind,id) {
    if (!signedIn() || busy || $('studio').hidden) return;
    const note = current();
    if (kind === 'publish' && (!editing() || !note.title.trim() || !note.body.trim())) {
      notify('请补全标题和正文。');
      return;
    }
    const hiding = live.hidden.length !== sampleIds.length;
    const action = kind === 'samples' ? (hiding ? '隐藏示例文章' : '显示示例文章')
      : kind === 'unpublish' ? '撤下文章' : published(id) ? '更新文章' : '发布文章';
    $('confirmTitle').textContent = action;
    $('publishText').textContent = kind === 'samples' ? '确定要'+action+'？你的文章不受影响。'
      : kind === 'unpublish' ? '将《'+published(id).title+'》从博客撤下？本地保留草稿。'
      : '公开《'+note.title+'》和正文中的配图？';
    $('confirmPublish').textContent = '确认' + action.slice(0,2);
    pendingChange = {kind,id,hiding};
    $('publish').showModal();
  }
  function commitChange() {
    if (!pendingChange || !$('publish').open || busy || !signedIn()) return;
    const {kind,id,hiding} = pendingChange;
    pendingChange = null;
    $('publish').close();
    perform(async () => {
      let next;
      if (kind === 'samples') {
        next = {...live,hidden:hiding ? sampleIds.slice() : []};
      } else if (kind === 'unpublish') {
        const note = published(id);
        if (!note || !drafts) throw Error('无法保存本地草稿，已取消撤下。');
        next = changeArticle(live,id,null);
        const draft = drafts.entries.get(id);
        if (!draft) await drafts.update([{id,note,photos:linkedImages(note,live.images),original:note}]);
      } else {
        if (!editing() || id !== selected) return;
        const note = {...current(),date:published(id)?.date || Date.now()};
        next = changeArticle(live,id,note,photos);
        await saveDraft();
      }
      notify('正在提交到 GitHub…');
      const start = sequence;
      await session.publish(next);
      if (start !== sequence) return;
      live = next;
      posts = combine(live,examples);
      feed();
      let message = '已提交到 GitHub。读者视图已更新，公开网站稍后同步。';
      try {
        if (kind === 'publish') await drafts.update([{id}]);
        if (kind === 'unpublish') await drafts.update([{...drafts.entries.get(id),original:null}]);
      } catch { message = '已提交到 GitHub。本地草稿未同步，请重新登录后核对。'; }
      if (start !== sequence) return;
      showList();
      notify(message);
    });
  }

  function insert(before,after='',fallback='') {
    if (!editing()) return;
    const el = $('body'), a = el.selectionStart, b = el.selectionEnd, mid = el.value.slice(a,b) || fallback;
    el.setRangeText(before+mid+after,a,b,'end');
    el.focus();
    if (after) el.setSelectionRange(a+before.length,a+before.length+mid.length);
  }
  function addImage(file) {
    if (!file || !editing()) return;
    if (file.size > 10485760 || !/^image\/(?:jpeg|png|gif|webp)$/.test(file.type)) {
      notify('请使用 10 MB 内的 JPG、PNG、GIF 或 WebP。');
      return;
    }
    perform(async () => {
      const start = sequence;
      const encoded = await new Promise((resolve,reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(Error('无法读取图片。'));
        reader.readAsDataURL(file);
      });
      if (start !== sequence || !editing()) return;
      const id = crypto.randomUUID();
      photos[id] = encoded;
      $('body').selectionEnd = $('body').selectionStart;
      insert('\n![配图](/api/image?id='+id+')\n');
    });
  }

  $('mode').onclick = () => {
    if (busy) return;
    if (!signedIn()) loginDialog();
    else if ($('studio').hidden) showStudio();
    else showReader();
  };
  document.querySelector('.brand').addEventListener('click',event => {
    if ($('studio').hidden) return;
    event.preventDefault();
    if (busy) return;
    if (location.hash !== '#home') history.pushState(null,'','#home');
    showReader();
  });
  $('verify').onclick = authenticate;
  $('credential').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) authenticate(); };
  $('cancelLogin').onclick = cancelLogin;
  $('login').oncancel = e => { e.preventDefault(); cancelLogin(); };
  $('logout').onclick = () => leave(logout);
  $('new').onclick = () => edit();
  $('mine').onclick = e => {
    const {key,action} = e.target.dataset;
    if (!signedIn() || busy || !articleId.test(key)) return;
    if (action === 'edit') edit(key);
    else if (action === 'unpublish') confirmChange('unpublish',key);
    else if (action === 'drop' && confirm('删除这份本地草稿？已发布的文章不会改变。')) {
      perform(async () => { await drafts.update([{id:key}]); showList(); });
    }
  };
  $('exit').onclick = () => leave(showList);
  $('keep').onclick = () => $('leave').close();
  $('discard').onclick = () => { $('leave').close(); afterLeave?.(); };
  $('saveExit').onclick = () => { $('leave').close(); save(afterLeave); };
  $('save').onclick = () => save();
  $('ready').onclick = () => confirmChange('publish',selected);
  $('samples').onclick = () => confirmChange('samples');
  $('toggle').onclick = () => preview($('preview').hidden);
  $('cancelPublish').onclick = $('backToDesk').onclick = () => $('publish').close();
  $('confirmPublish').onclick = commitChange;
  $('restore').onclick = () => $('file').click();
  $('file').onchange = e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    perform(async () => {
      if (!drafts) throw Error('请允许浏览器存储后再导入。');
      const rows = importDrafts(JSON.parse(await file.text()));
      if (!rows.length) throw Error('备份中没有可导入的文章。');
      await drafts.update(rows);
      showList();
      notify('已导入 '+rows.length+' 篇本地草稿，网站内容未改变。');
    });
  };
  $('image').onclick = () => $('photo').click();
  $('photo').onchange = e => { addImage(e.target.files[0]); e.target.value = ''; };
  $('body').onpaste = e => { if (e.clipboardData.files[0]) { e.preventDefault(); addImage(e.clipboardData.files[0]); } };
  $('toolbar').onclick = e => {
    const mode = e.target.dataset.style;
    const options = {head:['\n## ','','小标题'],bold:['**','**','加粗文字'],italic:['*','*','斜体'],quote:['\n> ','','引用内容'],list:['\n- ','','列表项'],code:['`','`','代码'],link:['[','](https://)','链接文字']};
    if (Object.hasOwn(options,mode)) insert(...options[mode]);
  };
  window.addEventListener('beforeunload',e => {
    if (dirty() || (signedIn() && busy)) { e.preventDefault(); e.returnValue = true; }
  });
  window.addEventListener('pagehide',logout);
  window.addEventListener('keydown',e => {
    if (editing() && !e.isComposing && !document.querySelector('dialog[open]') &&
      e.key.toLowerCase() === 's' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault(); save();
    }
  });
  $('mode').disabled = false;
  updateHeader();
}
