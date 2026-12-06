window.EclipseWinter.mount(document.body,{flakes:20});
const selection=document.querySelector('#selection'),shade=document.querySelector('#shade'),dimensions=document.querySelector('#dimensions'),sizeValue=document.querySelector('#size-value');
let start=null,rect=null,done=false,pointer=null,frameSize=null;
function releasePointer(){const id=pointer;pointer=null;if(id!==null){try{if(document.body.hasPointerCapture?.(id))document.body.releasePointerCapture(id);}catch{}}}
function finish(value){if(done)return;done=true;releasePointer();start=null;window.screenshot.finish(value);}
function point(event){return {x:Math.max(0,Math.min(innerWidth,event.clientX)),y:Math.max(0,Math.min(innerHeight,event.clientY))};}
function reset(){releasePointer();start=null;rect=null;selection.hidden=true;dimensions.hidden=true;shade.hidden=false;document.body.classList.remove('selecting');}
function update(event){
 if(!start||event.pointerId!==pointer)return;const end=point(event);rect={x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),width:Math.abs(end.x-start.x),height:Math.abs(end.y-start.y)};
 selection.hidden=false;shade.hidden=true;dimensions.hidden=false;Object.assign(selection.style,{left:rect.x+'px',top:rect.y+'px',width:rect.width+'px',height:rect.height+'px'});
 const sx=frameSize?frameSize.width/innerWidth:devicePixelRatio,sy=frameSize?frameSize.height/innerHeight:devicePixelRatio;
 sizeValue.textContent=(Math.ceil((rect.x+rect.width)*sx)-Math.floor(rect.x*sx))+' × '+(Math.ceil((rect.y+rect.height)*sy)-Math.floor(rect.y*sy));
 const w=dimensions.offsetWidth,h=dimensions.offsetHeight,pad=8;
 const x=Math.max(pad,Math.min(innerWidth-w-pad,rect.x+(rect.width-w)/2));
 let y=rect.y+rect.height+pad;if(y+h>innerHeight-pad)y=rect.y-h-pad;if(y<pad)y=Math.max(pad,Math.min(innerHeight-h-pad,rect.y+pad));
 Object.assign(dimensions.style,{left:x+'px',top:y+'px'});
}
document.addEventListener('pointerdown',event=>{if(done||start||event.button!==0||event.target.closest('#hint'))return;start=point(event);pointer=event.pointerId;rect=null;document.body.classList.add('selecting');document.body.setPointerCapture?.(pointer);update(event);});
document.addEventListener('pointermove',update);document.addEventListener('pointerup',event=>{if(!start||event.pointerId!==pointer)return;update(event);if(rect.width>=3&&rect.height>=3){const value=rect;finish(value);}else reset();});
document.addEventListener('pointercancel',event=>{if(event.pointerId===pointer)reset();});
document.addEventListener('lostpointercapture',event=>{if(event.pointerId===pointer)reset();});
document.addEventListener('keydown',event=>{if(event.key==='Escape')finish(null);});document.addEventListener('contextmenu',event=>{event.preventDefault();finish(null);});document.querySelector('#cancel').onclick=()=>finish(null);
window.addEventListener('blur',()=>finish(null));
window.screenshot.frame().then(value=>{document.documentElement.classList.toggle('reduced-motion',value.theme?.reducedMotion===true);if(value.pixelWidth>0&&value.pixelHeight>0)frameSize={width:value.pixelWidth,height:value.pixelHeight};const image=document.querySelector('#frame');image.onload=()=>window.screenshot.ready();image.onerror=()=>finish(null);image.src=value.image;}).catch(()=>finish(null));
