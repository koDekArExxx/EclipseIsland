const api=window.positionEditor;
const core=window.islandPositionCore;
const island=document.querySelector('.island');
const grid=document.querySelector('.grid');
const toolbar=document.querySelector('.toolbar');
let point,drag,finished=false;
window.EclipseWinter.mount(document.body,{flakes:20});

function move(x,y,snap){
 const width=island.offsetWidth,height=island.offsetHeight;
 point=core.place(x,y,innerWidth,innerHeight,width,height,snap);
 island.style.left=(point.x-width/2)+'px';
 island.style.top=point.y+'px';
 grid.dataset.x=point.snappedX;
 grid.dataset.y=point.snappedY;
 toolbar.toggleAttribute('data-top',point.y+height>innerHeight-130);
}
island.addEventListener('pointerdown',event=>{
 if(event.button!==0||!point||drag)return;
 drag={id:event.pointerId,x:event.clientX-point.x,y:event.clientY-point.y};
 island.setPointerCapture(event.pointerId);
});
island.addEventListener('pointermove',event=>{
 if(drag?.id===event.pointerId)move(event.clientX-drag.x,event.clientY-drag.y,!event.altKey);
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])island.addEventListener(type,event=>{
 if(drag?.id===event.pointerId)drag=null;
});
island.addEventListener('keydown',event=>{
 const vector={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
 if(!vector||!point)return;
 event.preventDefault();
 const step=event.shiftKey?10:1;
 move(point.x+step*vector[0],point.y+step*vector[1],false);
});
function finish(callback){
 if(finished)return;
 finished=true;
 callback();
}
document.querySelector('#save').addEventListener('click',()=>{
 if(point)finish(()=>api.save({x:point.x/innerWidth,y:point.y/innerHeight}));
});
document.querySelector('#reset').addEventListener('click',()=>finish(api.reset));
document.querySelector('#cancel').addEventListener('click',()=>finish(api.cancel));
window.addEventListener('keydown',event=>{if(event.key==='Escape')finish(api.cancel);});
api.init().then(data=>{
 island.style.width=Math.min(innerWidth,Math.round(328*data.scale/100))+'px';
 island.style.height=Math.round(50*data.scale/100)+'px';
 document.documentElement.classList.toggle('reduced-motion',data.reducedMotion===true);
 move((data.position?.x??.5)*innerWidth,data.position?data.position.y*innerHeight:data.offset+core.inset,false);
 api.ready();
}).catch(()=>finish(api.cancel));
