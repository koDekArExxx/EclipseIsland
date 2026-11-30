// Shared, dependency-free pixel format used by settings, editor and desktop surface.
(function(root){
 const size=21,center=10;
 const presets={cross:'Крест',dot:'Точка',ring:'Кольцо',tee:'Т-образный',diamond:'Ромб'};
 function pattern(name='cross'){
  return Array.from({length:size*size},(_,i)=>{
   const x=i%size-center,y=Math.floor(i/size)-center,d=Math.hypot(x,y);
   return Number(name==='dot'?d<=1:name==='ring'?d>=4&&d<5.2:name==='diamond'?Math.abs(x)+Math.abs(y)===6:name==='tee'?(y===0&&Math.abs(x)>=3&&Math.abs(x)<=8)||(x===0&&y>=3&&y<=8):(x===0&&Math.abs(y)>=3&&Math.abs(y)<=8)||(y===0&&Math.abs(x)>=3&&Math.abs(x)<=8));
  }).join('');
 }
 function pixels(settings){return settings.crosshairPreset==='custom'&&valid(settings.crosshairPixels)?settings.crosshairPixels:pattern(settings.crosshairPreset);}
 function valid(value){return typeof value==='string'&&value.length===size*size&&/^[01]+$/.test(value);}
 function surfaceSize(scale){return Math.ceil((size*normalizeScale(scale)+4)/2)*2;}
 function prepareCanvas(canvas,width,height,ratio=1){
  ratio=Number.isFinite(ratio)&&ratio>0?ratio:1;
  const pixelsWide=Math.max(1,Math.round(width*ratio)),pixelsHigh=Math.max(1,Math.round(height*ratio));
  if(canvas.width!==pixelsWide)canvas.width=pixelsWide;
  if(canvas.height!==pixelsHigh)canvas.height=pixelsHigh;
  canvas.style.width=width+'px';canvas.style.height=height+'px';
  const ctx=canvas.getContext('2d');
  if(ctx)ctx.setTransform(pixelsWide/width,0,0,pixelsHigh/height,0,0);
  return ctx;
 }
 function drawPreset(ctx,preset,cell,color,outline){
  const middle=size*cell/2;
  ctx.beginPath();ctx.lineCap='round';ctx.lineJoin='round';
  if(preset==='dot'){
   if(outline){ctx.fillStyle='#000';ctx.arc(middle,middle,1.2*cell+1,0,Math.PI*2);ctx.fill();ctx.beginPath();}
   ctx.fillStyle=color;ctx.arc(middle,middle,1.2*cell,0,Math.PI*2);ctx.fill();return;
  }
  if(preset==='ring')ctx.arc(middle,middle,4.5*cell,0,Math.PI*2);
  else if(preset==='diamond'){
   ctx.moveTo(middle,middle-6*cell);ctx.lineTo(middle+6*cell,middle);ctx.lineTo(middle,middle+6*cell);ctx.lineTo(middle-6*cell,middle);ctx.closePath();
  }else{
   for(const [x,y]of [[-1,0],[1,0],[0,1],...(preset==='tee'?[]:[[0,-1]])]){
    ctx.moveTo(middle+x*3*cell,middle+y*3*cell);ctx.lineTo(middle+x*8*cell,middle+y*8*cell);
   }
  }
  if(outline){ctx.strokeStyle='#000';ctx.lineWidth=cell+2;ctx.stroke();}
  ctx.strokeStyle=color;ctx.lineWidth=cell;ctx.stroke();
 }
 function draw(ctx,bits,{cell=2,color='#7cff6b',opacity=100,outline=true,grid=false,preset='custom'}={}){
  if(!ctx)return;
  ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);ctx.restore();
  ctx.save();ctx.globalAlpha=1;
  if(grid){ctx.fillStyle='#12151c';ctx.fillRect(0,0,size*cell,size*cell);ctx.strokeStyle='#ffffff12';ctx.lineWidth=1;ctx.beginPath();for(let i=0;i<=size;i++){ctx.moveTo(i*cell+.5,0);ctx.lineTo(i*cell+.5,size*cell);ctx.moveTo(0,i*cell+.5);ctx.lineTo(size*cell,i*cell+.5);}ctx.stroke();}
  ctx.globalAlpha=opacity/100;
  if(!grid&&Object.hasOwn(presets,preset))drawPreset(ctx,preset,cell,color,outline);
  else{
   const points=Array.from(bits,(v,i)=>v==='1'?{x:i%size*cell,y:Math.floor(i/size)*cell}:null).filter(Boolean);
   if(outline){ctx.fillStyle='#000';for(const p of points)ctx.fillRect(p.x-1,p.y-1,cell+2,cell+2);}
   ctx.fillStyle=color;for(const p of points)ctx.fillRect(p.x,p.y,cell,cell);
  }
  ctx.restore();
 }
 function line(bits,from,to,value){
  const out=bits.split('');let [x,y]=from;const [ex,ey]=to,dx=Math.abs(ex-x),dy=-Math.abs(ey-y),sx=x<ex?1:-1,sy=y<ey?1:-1;let error=dx+dy;
  for(;;){if(x>=0&&x<size&&y>=0&&y<size)out[y*size+x]=value;if(x===ex&&y===ey)break;const e=2*error;if(e>=dy){error+=dy;x+=sx;}if(e<=dx){error+=dx;y+=sy;}}
  return out.join('');
 }
 function normalizeScale(value){return Number.isFinite(value)?Math.round(Math.max(.5,Math.min(8,value))*10)/10:2;}
 const api={size,presets,pattern,pixels,valid,draw,line,normalizeScale,surfaceSize,prepareCanvas};root.EclipseCrosshair=api;if(typeof module==='object')module.exports=api;
})(globalThis);
