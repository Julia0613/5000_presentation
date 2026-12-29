(() => {
 const reduced = matchMedia('(prefers-reduced-motion: reduce)');
 const scene = document.querySelector('.journeyScene');
 const story = document.querySelector('.journey');
 const layers = [...scene.querySelectorAll('.flux')].map(c => c.getContext('2d'));
 const visible = new Set();
 const sections = [...document.querySelectorAll('.journey, #modes, #sensor, #thermal, #light, #smart, #design, #basket, #flat, #offer, .orderRibbon')];
 const clamp = x => Math.max(0, Math.min(1,x));
 let frame = 0, last = 0, width = 0, height = 0, pointer = 0, sway = 0, dirty = true;
 function wake(){if(!frame && !document.hidden && !reduced.matches)frame=requestAnimationFrame(draw)}
 const observer = new IntersectionObserver(entries => {
  for(const entry of entries) entry.isIntersecting ? visible.add(entry.target) : visible.delete(entry.target);
  dirty=true; wake();
 });
 sections.forEach(section => observer.observe(section));
 document.querySelectorAll('#basket .meal,#flat .meal').forEach(node=>node.classList.add('foodPortrait'));
 function resize(){
  width=scene.clientWidth; height=scene.clientHeight;
  const ratio=Math.min(devicePixelRatio,1.25);
  for(const ctx of layers){ctx.canvas.width=Math.round(width*ratio);ctx.canvas.height=Math.round(height*ratio);ctx.setTransform(ratio,0,0,ratio,0,0)}
  dirty=true;wake();
 }
 new ResizeObserver(resize).observe(scene);
 function renderFlux(t){
  const progress=clamp((scrollY-story.offsetTop)/Math.max(1,story.offsetHeight-height));
  const mobile=width<768;
  const focus=Math.sin(Math.PI*clamp(progress/.6));
  const cx=width*(mobile?.51:.745-.46*focus)+sway*10;
  const cy=height*(mobile?.7:.53);
  const radius=Math.min(width*(mobile?.49:.27),height*(mobile?.34:.53));
  const alpha=(1-clamp((progress-.37)/.11))*(1-clamp((progress-.8)/.12));
  for(const ctx of layers)ctx.clearRect(0,0,width,height);
  if(alpha<.005)return;
  // A twisted metallic ribbon projected through a perspective camera.
  // Its far and near halves straddle the actual product canvas.
  for(let strand=0;strand<3;strand++){
   let prev=null;
   for(let i=0;i<=96;i++){
    const a=i/96*Math.PI*2+t*.14+strand*.4;
    const depth=Math.sin(a), scale=1/(1-depth*.15);
    const x=Math.cos(a)*radius*(1+strand*.045), y=depth*radius*.19+Math.sin(2*a+t*.34)*radius*.075;
    const roll=-.28+focus*.3+strand*.07+sway*.05;
    const px=cx+(x*Math.cos(roll)-y*Math.sin(roll))*scale;
    const py=cy+(x*Math.sin(roll)+y*Math.cos(roll))*scale;
    const band=(strand===0?5.8:1.65)*Math.sin(a*1.5+t*.34)*scale;
    if(prev){
     const ctx=layers[depth>0?1:0];
     const shine=(Math.cos(a*2.6-t*.6)+1)*.5;
     ctx.fillStyle='hsla('+ (154+shine*65) +' 69% '+ (38+shine*55) +'% / '+alpha*(depth>0?.76:.5)+')';
     ctx.beginPath();ctx.moveTo(prev.x,prev.y-prev.b);ctx.lineTo(px,py-band);ctx.lineTo(px,py+band+1);ctx.lineTo(prev.x,prev.y+prev.b+1);ctx.closePath();ctx.fill();
    }
    prev={x:px,y:py,b:band};
   }
  }
  for(let i=0;i<8;i++){
   const a=t*.22+i*2.4+progress*4,z=Math.sin(a),ctx=layers[z>0?1:0];
   const x=cx+Math.cos(a)*radius*1.12,y=cy+Math.sin(a*1.7+i)*radius*.62;
   const r=(2.8+(z+1)*2.1)*(mobile?.73:1);
   const grad=ctx.createRadialGradient(x-r*.35,y-r*.4,0,x,y,r);grad.addColorStop(0,'#fff');grad.addColorStop(.33,'#c7ffff');grad.addColorStop(.54,'#425f71');grad.addColorStop(.8,'#193d3b');grad.addColorStop(1,'#bbe2d0');
   ctx.globalAlpha=alpha*.94;ctx.fillStyle=grad;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();ctx.globalAlpha=1;
  }
 }
 function draw(now){
  frame=0;if(document.hidden||reduced.matches)return;
  if(now-last>32||dirty){
   sway+=(pointer-sway)*.18;
   for(const node of visible){
    const box=node.getBoundingClientRect();
    node.style.setProperty('--travel',clamp((innerHeight-box.top)/(innerHeight+box.height)).toFixed(3));
    node.style.setProperty('--sway',sway.toFixed(3));
   }
   if(visible.has(story)&&width&&height)renderFlux(now*.001);
   last=now;dirty=false;
  }
  if(visible.has(story)||Math.abs(pointer-sway)>.008)wake();
 }
 addEventListener('scroll',()=>{dirty=true;wake()},{passive:true});
 addEventListener('pointermove',ev=>{if(ev.pointerType==='mouse'){pointer=ev.clientX/innerWidth*2-1;wake()}},{passive:true});
 document.addEventListener('visibilitychange',wake);reduced.addEventListener('change',wake);
 const lamp=document.querySelector('#light');
 const keys=[...lamp.querySelectorAll('.key button')];
 function syncLight(){
  const active=keys.find(button=>button.matches('[aria-pressed="true"],.on,.active'));
  if(active)lamp.style.setProperty('--aura',active.style.getPropertyValue('--dot'));
 }
 new MutationObserver(syncLight).observe(lamp.querySelector('.key'),{subtree:true,attributes:true,attributeFilter:['class','aria-pressed']});
 keys.forEach(button=>button.addEventListener('click',()=>lamp.style.setProperty('--aura',button.style.getPropertyValue('--dot'))));
 syncLight();
})();
