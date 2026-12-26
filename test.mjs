import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');
function runTests(reader,writer,field,examples,empty,readerPage,writerPage) {
  let passed=0;
  function ok(value,reason){if(!value)throw Error(reason);passed++}
  for(const [code,html] of [[reader,readerPage],[writer,writerPage]]){
    const ids=[...html.matchAll(/ id="([a-zA-Z0-9-]+)"/g)].map(m=>m[1]);
    const calls=[...code.matchAll(/(?:byId|\$)\('([a-zA-Z0-9-]+)'\)/g)].map(m=>m[1]);
    ok(calls.every(k=>ids.includes(k)),'missing DOM element');
    ok(new Set(ids).size===ids.length,'duplicate DOM id');
    new Function(code);
  }
  ok(!/草稿箱|写文章|编辑文章|导入备份|indexedDB|\/api\/entries/.test(reader+readerPage),'visitor write capability');
  const R=new Function(reader.slice(0,reader.lastIndexOf('start();'))+';return {combine,valid,pickComment,composeURL,card,subject,renderComment,markdown,sizeOf}')();
  const A=new Function('structuredClone',writer.slice(0,writer.lastIndexOf('bindWriter();'))+';return {payload,merge}')(
    x=>JSON.parse(JSON.stringify(x)));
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
  const imported=A.merge({format:'relearn-v1',entries:[],images:{}},db);
  ok(imported.entries[0].draft.title==='PRIVATE','old backup');
  const file=A.payload(imported);
  ok(file.posts.length===1&&Object.keys(file.images).length===1&&!/PRIVATE|秘密|cHJpdmF0ZQ|draft/.test(JSON.stringify(file)),'draft exclusion');
  ok(R.combine(file,examples).length===4,'publication');
  ok(R.card(file.posts[0]).includes('data:image/png;base64,QQ=='),'image publish');
  ok(A.payload(A.merge({format:'relearn-v1',entries:[],images:{}},file)).posts.length===1,'public import');
  return passed;
}
const writerPage=read('ReLearn-Author.html');
const passed=runTests(read('docs/reader.js'),writerPage.split('<script>')[1].split('</script>')[0],read('docs/field.js'),JSON.parse(read('docs/examples.json')),{format:'relearn-public-v1',hidden:[],posts:[],images:{}}, read('docs/index.html'),writerPage);
console.log(passed+' checks passed');