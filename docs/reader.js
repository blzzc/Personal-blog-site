'use strict';
const repo='blzzc/Personal-blog-site';
const issues='https://github.com/'+repo+'/issues';
const byId=id=>document.getElementById(id);
const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const stamp=ms=>new Date(ms+8*3600000).toISOString().slice(0,10).replace(/-/g,'.');
const contentID=/^(?:feynman|indexing|gesture|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/;
let images={},posts=[],active=null,position=0;

function asset(s){
  if(s==='/feynman.webp'||s==='/tree.svg')return '.'+s;
  const id=s.match(/^\/api\/image\?id=([\da-f-]{36})$/)?.[1];
  return id&&/^data:image\/(?:jpeg|png|gif|webp);base64,[a-zA-Z0-9+/=]+$/.test(images[id])?images[id]:'';
}
function plain(s){
  return s.replace(/!\[[^\]\n]*\]\([^)]+\)/g,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
    .replace(/^```.*$/gm,'').replace(/^(?:#{1,6}|>|-|\d+\.)\s+/gm,'').replace(/[*_`~]/g,'').replace(/\s+/g,' ').trim();
}
function inline(text){
  const parts=text.split(/(!\[[^\]\n]*\]\([^\n)]+\)|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)|`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g);
  return parts.map((s,i)=>{
    if(i%2===0)return escapeHTML(s);
    const br=s.indexOf('](');
    if(s.startsWith('!')){
      const src=asset(s.slice(br+2,-1));
      return src?'<img src="'+src+'" alt="'+escapeHTML(s.slice(2,br))+'">':escapeHTML(s.slice(2,br));
    }
    if(s.startsWith('['))return '<a href="'+escapeHTML(s.slice(br+2,-1))+'" target="_blank" rel="noreferrer">'+escapeHTML(s.slice(1,br))+'</a>';
    if(s.startsWith('`'))return '<code>'+escapeHTML(s.slice(1,-1))+'</code>';
    if(s.startsWith('**'))return '<strong>'+escapeHTML(s.slice(2,-2))+'</strong>';
    return '<em>'+escapeHTML(s.slice(1,-1))+'</em>';
  }).join('');
}
function markdown(source){
  const lines=source.replace(/\r/g,'').split('\n'),out=[];
  for(let i=0;i<lines.length;){
    const s=lines[i++].trimEnd();
    if(!s)continue;
    if(s.startsWith('```')){
      const code=[];
      while(i<lines.length&&!lines[i].startsWith('```'))code.push(lines[i++]);
      i++;out.push('<pre><code>'+escapeHTML(code.join('\n'))+'</code></pre>');
    }else if(/^#{1,3} /.test(s)){
      const h=s.startsWith('###')?'h3':'h2';
      out.push('<'+h+'>'+inline(s.slice(s.indexOf(' ')+1))+'</'+h+'>');
    }else if(s.startsWith('>')){
      out.push('<blockquote>'+inline(s.replace(/^> ?/,''))+'</blockquote>');
    }else if(/^(?:[-*] |\d+\. )/.test(s)){
      const tag=/^\d/.test(s)?'ol':'ul',re=tag==='ol'?/^\d+\. /:/^[-*] /;
      out.push('<'+tag+'>');i--;
      while(i<lines.length&&re.test(lines[i]))out.push('<li>'+inline(lines[i++].replace(re,''))+'</li>');
      out.push('</'+tag+'>');
    }else if(s==='---')out.push('<hr>');
    else{
      const block=[s];
      while(i<lines.length&&lines[i].trim()&&!/^(?:>|#{1,3} |```|---|[-*] |\d+\. )/.test(lines[i]))block.push(lines[i++]);
      out.push('<p>'+inline(block.join('\n'))+'</p>');
    }
  }
  return out.join('');
}
function meta(n){
  const index=['学习方法','数据库','图形交互'].indexOf(n.category);
  const tone=index<0?n.category.charCodeAt(0)%5:index;
  const minutes=Math.max(1,Math.ceil((plain(n.body).match(/[\u3400-\u9fff]|[a-zA-Z0-9]+|[^\x00-\x7f\p{P}\s]/gu)||[]).length/300));
  return '<div class="meta">'+(n.category?'<span class="tag tint'+tone+'">'+escapeHTML(n.category)+'</span>':'')+
    '<time>'+stamp(n.date)+'</time><span class="dot">·</span><span class="duration"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 6v6h4"/></svg>'+minutes+' 分钟阅读</span></div>';
}
function card({id,note:n}){
  const first=n.body.match(/!\[[^\]\n]*\]\((\/api\/image\?id=[\da-f-]{36}|\/(?:feynman\.webp|tree\.svg))\)/)?.[1];
  const cover=first&&asset(first);
  return '<article class="card"><div class="summary">'+meta(n)+'<h3><a href="#read/'+id+'">'+escapeHTML(n.title)+
    '</a></h3><p>'+escapeHTML(n.summary||plain(n.body).slice(0,160))+'</p></div>'+
    (cover?'<div class="cover"><img src="'+cover+'" alt=""></div>':'')+'</article>';
}
function feed(){
  posts.sort((a,b)=>(byId('sort').value==='old'?1:-1)*(a.note.date-b.note.date));
  byId('total').textContent=String(posts.length).padStart(2,'0');
  byId('feed').innerHTML=posts.map(card).join('')||'<p class="paper empty">还没有文章。</p>';
}
function find(){
  const key=byId('query').value.toLowerCase().trim();
  byId('matches').innerHTML=posts.filter(({note:n})=>[n.title,n.summary,n.category,n.body].join(' ').toLowerCase().includes(key))
    .map(({id,note})=>'<a href="#read/'+id+'">'+escapeHTML(note.title)+'</a>').join('')||'<p>没有找到匹配的文章</p>';
}
function openSearch(){
  byId('query').value='';find();byId('finder').showModal();byId('query').focus();
}
function layout(grid){
  byId('feed').classList.toggle('grid',grid);
  byId('list').setAttribute('aria-pressed',String(!grid));
  byId('tiles').setAttribute('aria-pressed',String(grid));
}

const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'grapheme'}):null;
const normalize=text=>text.normalize('NFC').trim().replace(/\s+/gu,' ');
const sizeOf=text=>segmenter?Array.from(segmenter.segment(text)).length:Array.from(text).length;
function valid(text){
  const clean=normalize(text);
  return clean.length<=512&&sizeOf(clean)<=50&&/[^\p{C}\s]/u.test(clean)&&!/\p{Cc}|[\u202a-\u202e\u2066-\u2069]/u.test(clean);
}
const subject=article=>'[Re:Learn] '+article;
function composeURL(id,text){
  if(!contentID.test(id)||!valid(text))throw Error('请写下 1 至 50 字的评论。');
  return issues+'/new?title='+encodeURIComponent(subject(id))+'&body='+encodeURIComponent(normalize(text));
}
function pickComment(item,id){
  if(!item||item.pull_request||item.state!=='open'||item.title!==subject(id)||typeof item.body!=='string')return null;
  if(item.user?.type!=='User'||typeof item.user.login!=='string'||!item.user.login||!valid(item.body))return null;
  if(!Number.isSafeInteger(item.number)||item.number<1||!Number.isFinite(Date.parse(item.created_at)))return null;
  return {key:item.number,text:normalize(item.body),who:item.user.login,date:Date.parse(item.created_at)};
}
function renderComment(c){
  return '<article><div><a target="_blank" rel="noreferrer" href="'+issues+'/'+c.key+'">@'+escapeHTML(c.who)+'</a><time>'+
    stamp(c.date)+'</time></div><p>'+escapeHTML(c.text)+'</p></article>';
}
let next=1,controller=null,comments=[],pending=null;
function check(){
  const s=byId('review').value,n=sizeOf(normalize(s));
  byId('counter').textContent=n+' / 50';
  byId('send').disabled=!valid(s);
  byId('composer').classList.toggle('over',n>50);
  byId('help').textContent=n>50?'超出 '+(n-50)+' 字，请精简后再提交。':'最多 50 字。在 GitHub 确认提交后，评论和用户名会公开显示。';
}
function notice(s){
  byId('notice').hidden=!s;byId('notice').textContent=s;
}
function send(){
  const text=normalize(byId('review').value);
  if(!active||!valid(text))return;
  pending={text,after:comments[0]?.key||0};
  notice('请在 GitHub 保留预填标题，确认提交。返回后可点「刷新」查看。');
  window.open(composeURL(active.id,text),'_blank','noopener,noreferrer');
}
async function loadReviews(page=1){
  if(!active)return;
  controller?.abort();
  const req=controller=new AbortController();
  const id=active.id,timeout=setTimeout(()=>req.abort('timeout'),12000);
  const panel=byId('responses');
  byId('refresh').disabled=byId('more').disabled=true;
  if(!comments.length)panel.innerHTML='<p class="empty">正在加载评论…</p>';
  try{
    const r=await fetch('https://api.github.com/repos/'+repo+'/issues?state=open&per_page=100&sort=created&direction=desc&page='+page,
      {headers:{Accept:'application/vnd.github+json'},cache:'no-cache',credentials:'omit',signal:req.signal});
    if(!r.ok)throw Error(String(r.status));
    const rows=await r.json();
    if(req!==controller||active?.id!==id)return;
    const matches=rows.map(row=>pickComment(row,id)).filter(Boolean);
    const merged=page===1?matches:comments.concat(matches);
    comments=Array.from(new Map(merged.map(item=>[item.key,item])).values());
    next=page+1;
    byId('more').hidden=rows.length<100;
    panel.innerHTML=comments.map(renderComment).join('')||'<p class="empty">'+(rows.length<100?'还没有评论，留下一句想法吧。':'暂无匹配评论，可继续查看更早的留言。')+'</p>';
    if(pending&&comments.some(c=>c.key>pending.after&&pending.text===c.text)){
      byId('review').value='';pending=null;check();notice('评论已显示。');
    }
  }catch(error){
    if(req!==controller||active?.id!==id)return;
    const msg=['403','429'].includes(error.message)?'GitHub 请求频繁，请稍后刷新。':'暂时无法加载评论，请检查网络后刷新。';
    panel.innerHTML=comments.map(renderComment).join('')+'<p class="feedback">'+msg+'</p>';
  }finally{
    clearTimeout(timeout);
    if(controller===req)byId('refresh').disabled=byId('more').disabled=false;
  }
}
function route(){
  if(!byId('studio').hidden)return;
  const key=location.hash.startsWith('#read/')?location.hash.slice(6):'';
  const post=posts.find(p=>p.id===key);
  if(!active&&post)position=window.scrollY;
  if(byId('finder').open)byId('finder').close();
  controller?.abort();controller=null;pending=null;comments=[];next=1;
  active=post;
  byId('home').hidden=!!post;byId('reading').hidden=!post;
  document.title=post?post.note.title+' · Re:Learn':'Re:Learn — Max’s Blog';
  if(!post){window.scrollTo(0,position);return}
  const n=post.note;
  byId('article').innerHTML=meta(n)+'<h1>'+escapeHTML(n.title)+'</h1>'+
    (n.summary?'<p class="intro">'+escapeHTML(n.summary)+'</p>':'')+'<div class="prose">'+markdown(n.body)+'</div>';
  byId('review').value='';notice('');check();byId('more').hidden=true;
  window.scrollTo(0,0);loadReviews();
}
function bind(){
  byId('list').onclick=()=>layout(false);
  byId('tiles').onclick=()=>layout(true);
  byId('sort').onchange=feed;
  byId('search').onclick=openSearch;
  byId('query').oninput=find;
  byId('close').onclick=()=>byId('finder').close();
  byId('matches').onclick=e=>{if(e.target.closest('a'))byId('finder').close()};
  byId('jump').onclick=()=>{byId('comments').scrollIntoView({block:'start'});byId('review').focus({preventScroll:true})};
  byId('review').oninput=()=>{pending=null;notice('');check()};
  byId('send').onclick=send;
  byId('refresh').onclick=()=>loadReviews();
  byId('more').onclick=()=>loadReviews(next);
  byId('copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(location.href);byId('copy').textContent='已复制'}
    catch{byId('copy').textContent='请复制地址栏链接'}
    setTimeout(()=>byId('copy').textContent='复制链接',2200);
  };
  window.addEventListener('focus',()=>{if(pending)loadReviews()});
  window.addEventListener('hashchange',route);
  document.addEventListener('keydown',e=>{
    if(!byId('studio').hidden||document.querySelector('dialog[open]')||e.isComposing||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
    if(e.key==='Escape'&&active)location.hash='home';
    if(e.key==='/'||((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k')){e.preventDefault();openSearch()}
  });
}
function combine(data,examples){
  if(data.format!=='relearn-public-v1'||!Array.isArray(data.posts)||!Array.isArray(data.hidden))throw Error('文章格式错误');
  images=data.images||{};
  return data.posts.concat(examples.filter(e=>!data.hidden.includes(e.id))).filter(({id,note:n})=>
    typeof id==='string'&&contentID.test(id)&&n&&[n.title,n.summary,n.body,n.category].every(v=>typeof v==='string')&&Number.isFinite(n.date)&&Math.abs(n.date)<8e15);
}
async function start(){
  const load=async file=>{
    const res=await fetch('./'+file,{cache:'no-cache'});
    if(!res.ok)throw Error(String(res.status));
    return res.json();
  };
  try{
    const [data,examples]=await Promise.all([load('relearn.json'),load('examples.json')]);
    posts=combine(data,examples);feed();bind();route();
    setupAuthor(examples);
  }catch(e){
    byId('feed').innerHTML='<p>文章暂时无法加载，请刷新页面重试。</p>';console.error(e);
  }
}
start();