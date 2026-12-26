import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const read = file => readFileSync(new URL(file,import.meta.url),'utf8');
const reader = read('docs/reader.js'), writer = read('docs/author.js'), field = read('docs/field.js');
const html = read('docs/index.html'), examples = JSON.parse(read('docs/examples.json'));
const empty = {format:'relearn-public-v1',hidden:[],posts:[],images:{}};
let passed = 0;
function ok(value,reason) { assert.ok(value,reason); passed++; }
async function rejected(task,reason) { await assert.rejects(task,reason); passed++; }

const ids = [...html.matchAll(/ id="([a-zA-Z0-9-]+)"/g)].map(m=>m[1]);
const calls = [...(reader+writer).matchAll(/(?:byId|\$)\('([a-zA-Z0-9-]+)'\)/g)].map(m=>m[1]);
ok(calls.every(k=>ids.includes(k)),'missing DOM element');
ok(new Set(ids).size===ids.length,'duplicate DOM id');
ok(html.includes('id="studio" hidden') && html.includes('id="logout"') && html.includes('id="credential" autocomplete="off" type="password"'),'private view initially hidden');
ok(!/ReLearn-Author|\.zip|pack\.mjs|加入发布清单|下载公开/.test(html+reader+writer+read('README.md')),'no old downloads');
ok(!/localStorage|sessionStorage|document\.cookie|console\./.test(writer),'no credential persistence or logging');
new Function(field+'\n'+writer+'\n'+reader);
const readerCode=reader.slice(0,reader.lastIndexOf('start();'));
const R=new Function(readerCode+';return {combine,valid,pickComment,composeURL,card,subject,renderComment,markdown,sizeOf}')();
const A=new Function(writer+';return {authorSession,importDrafts,changeArticle,validateManifest}')();
const fieldData=new Function(field.slice(0,field.lastIndexOf('startField();'))+';return [stripes(0),stripes(0,200,130,1)]')();
ok(fieldData[0].filter(Boolean).length===4,'stripes');
ok(fieldData[0][1]!==fieldData[1][1],'interaction');
const list=R.combine(empty,examples);
ok(list.length===3&&list.map(R.card).filter(h=>h.includes('class="cover"')).length===2,'example cards');
ok(R.markdown(list[0].note.body).includes('./feynman.webp'),'cover URL');
ok(R.markdown(list[1].note.body).includes('./tree.svg'),'tree URL');
ok(R.markdown(list[2].note.body).includes('<pre><code>'),'code');
ok(!R.markdown('<img src=x onerror=alert(0)>').includes('<img'),'raw HTML');
ok(R.valid('字'.repeat(50))&&!R.valid('字'.repeat(51)),'50 boundary');
ok(!R.valid('\n  \u200b'),'blank');
ok(R.valid('👩‍💻'.repeat(50))&&R.sizeOf('🇭🇰')===1,'graphemes');
const comment={number:11,title:R.subject('gesture'),body:'A & B? #1',user:{login:'reader',type:'User'},created_at:'2026-12-26T02:00:00Z',state:'open'};
const url=R.composeURL('gesture',comment.body);
ok(decodeURIComponent(url.split('&body=')[1])===comment.body,'URL escaping');
ok(R.pickComment(comment,'gesture').who==='reader','account');
ok(!R.pickComment(comment,'feynman'),'article isolation');
for(const update of [{body:'a'.repeat(51)},{body:'   '},{state:'closed'},{pull_request:{}},{user:{type:'Bot'}}]){
  ok(!R.pickComment({...comment,...update},'gesture'),'bad comment');
}
ok(!R.renderComment(R.pickComment({...comment,body:'<script>alert(0)</script>'},'gesture')).includes('<script>'),'escape comment HTML');
const id='11111111-2222-4444-8345-111111111111',photo='22222222-2222-4444-8345-111111111111';
const published={title:'A',body:'![公开图](/api/image?id='+photo+')',date:1000000000,summary:'',category:''};
const draft={...published,title:'PRIVATE',body:'![秘密](/api/image?id='+id+')'};
const db={format:'relearn-v1',entries:[{id,draft,published},{id:photo,published:null,draft}],images:{[id]:'data:image/png;base64,cHJpdmF0ZQ==',[photo]:'data:image/png;base64,QQ=='}};

const imported = A.importDrafts(db);
ok(imported.length === 2 && imported[0].note.title === 'PRIVATE' && imported[0].id !== id, 'private backup imports as new drafts');
const file = A.changeArticle(empty,id,{...published,draft,extra:1},db.images);
ok(file.posts.length===1 && Object.keys(file.images).length===1 && !/PRIVATE|秘密|cHJpdmF0ZQ|draft|extra/.test(JSON.stringify(file)),'draft exclusion');
ok(R.combine(file,examples).length===4,'publication');
ok(R.card(file.posts[0]).includes('data:image/png;base64,QQ=='),'image publish');
ok(A.importDrafts(file).length===1,'public import as private draft');
const second=A.changeArticle(file,photo,{...published,title:'第二篇',body:'你好🌏'});
const removed=A.changeArticle(second,id,null);
ok(removed.posts[0].id===photo && !Object.keys(removed.images).length && second.posts.length===2,'unpublish preserves other posts and prunes images');
assert.throws(()=>A.changeArticle(empty,id,published,{}),/配图/);

const owner=143722142, repoId=1453648902;
const sampleKey='github_pat_'+'mock'.repeat(8);
const publicUrl='https://blzzc.github.io/Personal-blog-site/';
const origin='https://api.github.com', project=origin+'/repos/blzzc/Personal-blog-site';
const path=project+'/contents/docs/relearn.json';
const initial='a'.repeat(40), updated='b'.repeat(40);
function mockGitHub() {
  const github = {
    calls: [], user:owner, push:true, repoOwner:owner, repoId, manifest:empty, sha:initial,
    async fetch(url,options) {
      github.calls.push({url,options});
      const response=(value,status=200)=>new Response(JSON.stringify(value),{status});
      if(url===origin+'/user') return response({id:github.user,login:'blzzc'},github.userStatus);
      if(url===project) return response({id:github.repoId,owner:{id:github.repoOwner},permissions:{push:github.push}});
      const info={type:'file',sha:github.sha,content:Buffer.from(JSON.stringify(github.manifest)).toString('base64'),encoding:'base64'};
      if(url===path+'?ref=main') return response(github.large ? {...info,encoding:'none',content:''} : info);
      if(url===project+'/git/blobs/'+github.sha) return response(info);
      if(url===path && options.method==='PUT') {
        if(github.deny) return response({},github.deny);
        const body=JSON.parse(options.body);
        if(body.sha!==github.sha) return response({},409);
        github.manifest=JSON.parse(Buffer.from(body.content,'base64').toString('utf8'));
        github.sha=updated;
        return response({content:{sha:github.sha}});
      }
      throw Error('Unexpected endpoint');
    }
  };
  return github;
}
for(const change of [{user:123},{repoId:91},{repoOwner:101},{push:false},{userStatus:401},{manifest:{}}]) {
  const gh=Object.assign(mockGitHub(),change);
  const s=A.authorSession(gh.fetch);
  await rejected(s.login(sampleKey),/账号|仓库|令牌|格式/);
  await rejected(s.publish(file),/登录/);
  ok(!s.active() && !gh.calls.some(c=>c.options.method==='PUT'),'reject wrong identity / missing permission / malformed data');
}
const gh=mockGitHub(), session=A.authorSession(gh.fetch);
await rejected(session.publish(file),/登录/);
await rejected(session.login('not-a-token'),/令牌/);
ok(!gh.calls.length,'no request with missing session or malformed token');
gh.large=true;
await session.login(sampleKey);
ok(gh.calls.some(c=>c.url.endsWith('/git/blobs/'+initial)),'large manifest fallback');
await session.publish(second);
ok(gh.manifest.posts[1].note.body==='你好🌏','UTF-8 roundtrip');
await session.publish(removed);
const puts=gh.calls.filter(c=>c.options.method==='PUT');
ok(puts.length===2 && puts.every(c=>c.url===path && JSON.parse(c.options.body).branch==='main') &&
  JSON.parse(puts[0].options.body).sha===initial && JSON.parse(puts[1].options.body).sha===updated,'save exact path and expected SHA');
ok(gh.calls.every(c=>c.url.startsWith(origin+'/') && c.options.credentials==='omit' && c.options.redirect==='error' &&
  c.options.headers.Authorization==='Bearer '+sampleKey && !c.url.includes(sampleKey) && !c.options.body?.includes(sampleKey)), 'credentials isolated');
gh.sha='d'.repeat(40);
await rejected(session.publish(file),/线上文件/);
gh.deny=403;
await rejected(session.publish(file),/读写权限/);
gh.user=222;
const count=gh.calls.length;
await rejected(session.publish(file),/作者/);
ok(gh.calls.length===count+1 && !session.active(),'reverify before each write');
session.clear();
await rejected(session.publish(file),/登录/);

// Exercise the actual event handlers with a simulated browser, GitHub and draft store.
function mockBrowser(address = publicUrl) {
  const elements={};
  for (const match of html.matchAll(/<[^>]+?\bid="([^"]+)"[^>]*>/g)) {
    elements[match[1]] = {
      hidden:/\bhidden\b/.test(match[0]), value:'', innerHTML:'', textContent:'', open:false,
      classList:{toggle(){}}, setAttribute(){}, replaceChildren(){this.innerHTML='';},
      showModal(){this.open=true;}, close(){this.open=false;}, focus(){}
    };
  }
  const document={
    getElementById:id=>elements[id],
    querySelector:s=>s==='.brand'?{addEventListener(){}}:null,
    addEventListener(){}
  };
  const gh=mockGitHub(),events={},entries=new Map();
  const window={fetch:gh.fetch,scrollY:0,scrollTo(){},addEventListener(key,fn){events[key]=fn;}};
  window.top=window.self=window;
  const store={entries,close(){},async update(rows){
    for(const row of rows) {
      assert.ok(!JSON.stringify(row).includes(sampleKey));
      if (row.note) entries.set(row.id,structuredClone(row));
      else entries.delete(row.id);
    }
  }};
  new Function('window','document','location','examples','store','setTimeout','confirm',
    readerCode+'\n'+writer+'\nopenDraftStore=async()=>store;bind();setupAuthor(examples);'
  )(window,document,new URL(address),examples,store,()=>0,()=>true);
  return {gh,entries,events,...elements};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const copy=mockBrowser('https://example.org/Personal-blog-site/');
copy.mode.onclick();
copy.credential.value=sampleKey;
await copy.verify.onclick();
ok(copy.loginControls.hidden && !copy.gh.calls.length,'copied site does not accept credentials');

const ui=mockBrowser();
ui.new.onclick();
ui.ready.onclick();
ui.confirmPublish.onclick();
ok(ui.studio.hidden && ui.compose.hidden && !ui.gh.calls.length,'guest event handlers blocked');
ui.mode.onclick();
ui.credential.value=sampleKey;
ui.gh.user=999;
await ui.verify.onclick();
ok(ui.login.open && ui.studio.hidden && ui.credential.value==='' && !ui.authError.hidden, 'non-owner not logged in');
ui.gh.user=owner;
ui.credential.value=sampleKey;
await ui.verify.onclick();
ok(!ui.login.open && !ui.studio.hidden && !ui.desk.hidden && ui.credential.value==='' && !ui.logout.hidden,'owner sees editor');
ui.new.onclick();
ui.title.value='尚未发布';
ui.body.value='只保存在本机 🦉';
ui.toggle.onclick();
ok(ui.preview.innerHTML.includes('尚未发布'),'preview');
ui.mode.onclick();
ok(ui.studio.hidden && !ui.home.hidden && !ui.feed.innerHTML.includes('尚未发布'),'reader never sees drafts');
ui.mode.onclick();
ok(!ui.studio.hidden && ui.body.value==='只保存在本机 🦉','switch and restore unsaved edits');
ui.exit.onclick();
ok(ui.leave.open,'offer to save on exit');
ui.saveExit.onclick(); await tick();
ok(ui.entries.size===1 && !ui.desk.hidden && ui.gh.manifest.posts.length===0,'save draft without publishing');
const key=[...ui.entries.keys()][0];
const action=type=>ui.mine.onclick({target:{dataset:{key,action:type}}});
action('edit');
ui.ready.onclick();
ok(ui.publish.open && !ui.gh.calls.some(c=>c.options.method==='PUT'),'explicit publication confirmation');
ui.gh.deny=409;
ui.confirmPublish.onclick(); await tick();
ok(ui.entries.has(key) && !ui.compose.hidden && ui.status.textContent.includes('线上文件'),'conflict keeps editor and draft');
ui.gh.deny=0;
ui.ready.onclick(); ui.confirmPublish.onclick(); await tick();
ok(!ui.entries.has(key) && ui.gh.manifest.posts[0].id===key && ui.feed.innerHTML.includes('尚未发布'),'publish and refresh');
action('edit');
ui.title.value='已更新';
ui.ready.onclick(); ui.confirmPublish.onclick(); await tick();
ok(ui.gh.manifest.posts.length===1 && ui.gh.manifest.posts[0].note.title==='已更新','update in place');
action('unpublish');
ui.confirmPublish.onclick(); await tick();
ok(ui.entries.has(key) && !ui.gh.manifest.posts.length,'unpublish preserves local copy');
ui.samples.onclick(); ui.confirmPublish.onclick(); await tick();
ok(ui.gh.manifest.hidden.length===3 && !ui.feed.innerHTML.includes('class="card"'),'hide example articles');
action('edit');
ui.title.value='私密草稿';
ui.mode.onclick();
ui.logout.onclick();
ok(ui.leave.open,'logout from reader prompts for edits');
ui.saveExit.onclick(); await tick();
ok(ui.logout.hidden && ui.studio.hidden && !ui.title.value && !ui.preview.innerHTML && !ui.mine.innerHTML &&
  ui.entries.get(key).note.title==='私密草稿','logout removes private content from DOM and keeps saved draft');
ui.mode.onclick();
ui.credential.value=sampleKey;
ui.events.pagehide();
ok(!ui.credential.value && !ui.login.open,'navigation clears credential');
console.log(passed+' checks passed');
