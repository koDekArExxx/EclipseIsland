const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalize,place,overlayFrame}=require('../src/island-position-core.js');
const {sanitize}=require('../electron/settings.cjs');

test('positions persist proportionally and clamp over the selected work area',()=>{
 assert.deepEqual(normalize({x:-2,y:4}),{x:0,y:1});
 assert.equal(normalize({x:NaN,y:0}),null);
 const display={bounds:{x:-1600,y:100,width:1600,height:900},workArea:{x:-1600,y:100,width:1600,height:860}};
 const shape={width:400,height:60};
 assert.deepEqual(overlayFrame(display,600,18,null,shape),{x:-1100,y:118,width:600,height:760});
 const config=sanitize({islandPosition:{x:1,y:1}});
 assert.deepEqual(overlayFrame(display,600,18,config.islandPosition,shape),{x:-500,y:880,width:600,height:760});
 const expanded=overlayFrame(display,600,18,config.islandPosition,{width:500,height:400});
 assert.equal(expanded.y+20+400,960);
 assert.equal(expanded.x+300+250,0);
});

test('the grid snaps near the center and keeps arbitrary positions elsewhere',()=>{
 assert.deepEqual(place(490,382,1000,800,328,50,true),{x:500,y:375,snappedX:true,snappedY:true});
 assert.deepEqual(place(490,382,1000,800,328,50,false),{x:490,y:382,snappedX:false,snappedY:false});
 assert.deepEqual(place(725,180,1000,800,328,50,true),{x:725,y:180,snappedX:false,snappedY:false});
});

test('editor saves dragged coordinates and Escape discards an unsaved change',async()=>{
 const fs=require('node:fs'),path=require('node:path');
 const {JSDOM}=require('jsdom');
 for(const cancel of [false,true]){
  const dir=path.join(__dirname,'../src');
  const dom=new JSDOM(fs.readFileSync(path.join(dir,'island-position.html'),'utf8'),{runScripts:'outside-only'});
  const w=dom.window,d=w.document,events=[];
  try{
   Object.defineProperty(w,'innerWidth',{value:1000});
   Object.defineProperty(w,'innerHeight',{value:800});
   const island=d.querySelector('.island');
   Object.defineProperty(island,'offsetWidth',{value:328});
   Object.defineProperty(island,'offsetHeight',{value:50});
   island.setPointerCapture=()=>{};
   w.positionEditor={
    init:async()=>({position:null,offset:18,scale:100,surface:'#111111',accent:'#ffffff',text:'#ffffff'}),
    ready:()=>events.push('ready'),save:value=>events.push({x:value.x,y:value.y}),
    cancel:()=>events.push('cancel'),reset:()=>events.push('reset')
   };
   for(const name of ['winter.js','island-position-core.js','island-position.js'])w.eval(fs.readFileSync(path.join(dir,name),'utf8'));
   await Promise.resolve();
   const pointer=(type,x,y)=>{
    const event=new w.MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:y});
    Object.defineProperty(event,'pointerId',{value:1});
    island.dispatchEvent(event);
   };
   pointer('pointerdown',500,49);
   pointer('pointermove',720,620);
   pointer('pointerup',720,620);
   assert.equal(island.style.left,'556px');
   assert.equal(island.style.top,'609px');
   if(cancel)w.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'}));else d.querySelector('#save').click();
   assert.deepEqual(events,['ready',cancel?'cancel':{x:.72,y:609/800}]);
  }finally{w.close();}
 }
});
