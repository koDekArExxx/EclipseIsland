(function(root){
 const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
 const inset=20;
 function normalize(value){
  if(!value||!Number.isFinite(value.x)||!Number.isFinite(value.y))return null;
  return {x:clamp(value.x,0,1),y:clamp(value.y,0,1)};
 }
 function place(x,y,width,height,islandWidth,islandHeight,snap=false){
  const half=Math.min(width,islandWidth)/2;
  const maxY=Math.max(0,height-islandHeight);
  const midX=width/2,midY=clamp((height-islandHeight)/2,0,maxY);
  const snappedX=snap&&Math.abs(x-midX)<=20;
  const snappedY=snap&&Math.abs(y-midY)<=20;
  return {x:clamp(snappedX?midX:x,half,width-half),y:clamp(snappedY?midY:y,0,maxY),snappedX,snappedY};
 }
 function overlayFrame(display,viewportWidth,offset,position,rect){
  const {x,y,width,height}=display.bounds;
  const w=Math.min(viewportWidth,width);
  if(!position){
   const top=Math.min(offset,Math.max(0,height-80));
   return {x:Math.round(x+(width-w)/2),y:y+top,width:w,height:Math.min(760,height-top)};
  }
  const area=display.workArea||display.bounds;
  const anchor=place(position.x*area.width,position.y*area.height,area.width,area.height,Math.min(w,rect.width),rect.height);
  return {x:Math.round(area.x+anchor.x-w/2),y:Math.round(area.y+anchor.y-inset),width:w,height:Math.min(760,area.height+inset)};
 }
 const api={normalize,place,overlayFrame,inset};
 if(typeof module==='object')module.exports=api;else root.islandPositionCore=api;
})(globalThis);
