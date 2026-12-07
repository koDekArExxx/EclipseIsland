(function(root){
 'use strict';
 // In auto mode crop at most 10% of one dimension. Larger aspect mismatches
 // preserve the full recording; explicit fill mode is always available.
 function shouldFill(mode,videoWidth,videoHeight,stageWidth,stageHeight){
  if(mode==='fill')return true;
  if(mode!=='auto'||![videoWidth,videoHeight,stageWidth,stageHeight].every(n=>Number.isFinite(n)&&n>0))return false;
  const source=videoWidth/videoHeight,target=stageWidth/stageHeight;
  return Math.min(source/target,target/source)>=0.90;
 }
 const api={shouldFill};
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.EclipseVideoFit=api;
})(typeof window==='object'?window:globalThis);
