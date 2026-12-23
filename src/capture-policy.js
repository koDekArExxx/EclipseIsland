(function(root){
 const policy={
  bitrate(config,width,height,fps){if(config.quality==='manual')return config.bitrate*1000000;
   // Preserve the two low-load replay budgets. Taper above Full HD.
   const pixels=width*height;
   const bitsPerPixel=config.mode==='replay' && config.bitrateLimit<=8 ? .22 : .26+.10*Math.min(1,1920*1080/pixels);
   return Math.round(Math.max(4000000,Math.min(200000000,pixels*fps*bitsPerPixel)));
  },
  async codecs(candidates,capabilities,video){
   if(!capabilities?.encodingInfo)return candidates.map(mimeType=>({mimeType}));
   const results=await Promise.all(candidates.map(async(mimeType,index)=>{
    let timer;try{const videoType=mimeType.replace(/,(opus|mp4a\.[^,;]+)$/,'');const info=await Promise.race([capabilities.encodingInfo({type:'record',video:{...video,contentType:videoType}}),new Promise(resolve=>timer=setTimeout(()=>resolve(null),600))]);return {mimeType,index,info};}catch{return {mimeType,index};}finally{clearTimeout(timer);}
   }));
   return results.sort((a,b)=>Number(a.info?.supported===false)-Number(b.info?.supported===false)||Number(a.info?.smooth===false)-Number(b.info?.smooth===false)||Number(!!b.info?.powerEfficient)-Number(!!a.info?.powerEfficient)||a.index-b.index);
  }
 };if(typeof module!=='undefined')module.exports=policy;else root.capturePolicy=policy;
})(typeof window==='undefined'?globalThis:window);
