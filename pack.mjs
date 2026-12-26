import { readFileSync, writeFileSync } from 'node:fs';
function zipHtml(filename,content) {
  function utf8(s) {
    const out=[];
    for(const c of s){
      const cp=c.codePointAt(0);
      if(cp<128)out.push(cp);
      else if(cp<2048)out.push(192|cp>>6,128|cp&63);
      else if(cp<65536)out.push(224|cp>>12,128|cp>>6&63,128|cp&63);
      else out.push(240|cp>>18,128|cp>>12&63,128|cp>>6&63,128|cp&63);
    }
    return out;
  }
  const name=utf8(filename),data=utf8(content);
  let crc=-1;
  for(const octet of data){crc^=octet;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
  crc^=-1;
  const u16=x=>[x&255,(x>>>8)&255], u32=x=>[...u16(x),...u16(x>>>16)];
  const common=[...u16(20),...u16(2048),...u16(0),...u16(0),...u16(((2026-1980)<<9)|(12<<5)|26),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0)];
  const local=[80,75,3,4,...common,...name,...data];
  const dir=[80,75,1,2,20,0,...common,...u16(0),...u16(0),...u16(0),...u32(0),...u32(0),...name];
  return Uint8Array.from([...local,...dir,80,75,5,6,0,0,0,0,1,0,1,0,...u32(dir.length),...u32(local.length),0,0]);
}
const name='ReLearn-Author.html';
writeFileSync(new URL('docs/ReLearn-Author.zip', import.meta.url), zipHtml(name,readFileSync(new URL(name,import.meta.url),'utf8')));
