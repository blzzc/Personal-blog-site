'use strict';
function stripes(t, hitX=-400, hitY=-400, strength=0){
  const nx=126, ny=296, step=4;
  const light=new Uint8Array(nx*ny),depth=new Float32Array(nx*ny);
  depth.fill(-10);
  const a=-.25+.045*Math.sin(t*.87), cs=Math.cos(a), sn=Math.sin(a);
  const r=.68+.023*Math.cos(t*1.37);
  const rx=61.5, ry=38.3;
  const bob=4*Math.sin(t*.94);
  for(let k=0;k<640;k++){
    const u=k*Math.PI*2/640;
    const x=Math.sin(u)+2*Math.sin(2*u), y=Math.cos(u)-2*Math.cos(2*u), z=-1.34*Math.sin(3*u);
    const px=238+rx*(cs*x-sn*y+.085*Math.sin(t)*z);
    const py=154+bob+ry*(sn*x+cs*y+.09*Math.cos(t*.9)*z);
    const start=Math.max(0,Math.ceil((px-rx*r)/step));
    const stop=Math.min(nx-1, Math.floor((px+rx*r)/step));
    for(let i=start;i<=stop;i++){
      const dx=(i*step-px)/rx, span=r*r-dx*dx, h=ry*Math.sqrt(span);
      const top=Math.max(0,Math.ceil(py-h)), bot=Math.min(ny-1, Math.floor(py+h));
      for(let j=top;j<=bot;j++) {
        const dy=(j-py)/ry, dz=Math.sqrt(Math.max(0,span-dy*dy)), index=i*ny+j;
        if(z+dz<=depth[index])continue;
        depth[index]=z+dz;
        const l=(-.43*dx-.78*dy+.43*dz)/r+.09*z;
        light[index]=l>.78?1:l>.46?2:l>.07?3:4;
      }
    }
  }
  const paths=['','','',''];
  for(let i=0;i<nx;i++){
    const x=i*step;
    let from=0, prev=0;
    for(let j=0;j<=ny;j++){
      const level=j===ny?0:light[i*ny+j];
      if(level!==prev){
        if(prev) {
          const v=(j+from)/2, dx=x-hitX, dy=v-hitY;
          const push=strength*Math.exp(-(dx*dx+dy*dy)/5300);
          const offset=Math.round(dx*push*.75*10)/10;
          const lift=Math.round(dy*push*.55-3*Math.sin(i*.09+t*1.4));
          paths[prev-1]+='M'+(x+offset)+' '+(from+lift)+'v'+(j-from);
        }
        from=j;prev=level;
      }
    }
  }
  return paths;
}
function startField(){
  const svg=document.querySelector('.knot'),lens=document.getElementById('lens');
  const lines=svg.querySelectorAll('.stripe'),label=lens.querySelector('text');
  const button=document.querySelector('.pause');
  let paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible=true,last=0,t=0,force=0,speed=0,hx=0,hy=0,over=false;
  function toggle(){
    button.setAttribute('aria-label',paused?'播放动画':'暂停动画');
    button.textContent=paused?'▶':'Ⅱ';
  }
  button.onclick=()=>{paused=!paused;toggle()};toggle();
  function draw(){stripes(t,hx,hy,force).forEach((d,i)=>lines[i].setAttribute('d',d))}
  draw();
  svg.onpointermove=e=>{
    const m=svg.getScreenCTM();
    if(!m)return;
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
    hx=p.x;hy=p.y;over=true;
    const x=Math.max(0,Math.round(hx/12)*12),y=Math.max(0,Math.round(hy/12)*12);
    lens.setAttribute('transform','translate('+x+' '+y+')');
    lens.setAttribute('opacity','1');
    label.textContent='X'+String(x).padStart(3,'0')+' Y'+String(y).padStart(3,'0');
    label.parentNode.setAttribute('transform','translate('+(x>420?-53:0)+' '+(y>222?-109:0)+')');
  };
  svg.onpointerleave=svg.onpointercancel=()=>{over=false;lens.setAttribute('opacity','0')};
  if(window.IntersectionObserver)new IntersectionObserver(([e])=>visible=e.isIntersecting).observe(svg);
  function tick(stamp){
    requestAnimationFrame(tick);
    if(!visible||document.hidden||stamp-last<32)return;
    const dt=Math.min(50,stamp-last);
    last=stamp;
    if(!paused)t+=dt*.00068;
    if(paused&&force===0)return;
    const target=over&&!paused?1:0;
    speed=(speed+(target-force)*.19)*.73;
    force+=speed;
    if(!target && Math.abs(force)+Math.abs(speed)<.001)force=speed=0;
    draw();
  }
  requestAnimationFrame(tick);
}
startField();