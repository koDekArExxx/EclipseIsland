// Keep Node and Chromium as independent HTTPS transports. A broken Chromium
// handshake must not be retried by every artwork/weather/lyrics update.
function createNetworkFetch({nodeFetch=globalThis.fetch,chromiumFetch,fallbackFetch,onFailure=()=>{},now=Date.now,timeout=3500,cooldown=300000}={}){
 const blocked=new Map(),secondary=fallbackFetch||chromiumFetch;
 const failure=(url,transport,error)=>{try{onFailure({host:new URL(url).host,transport,code:error?.cause?.code||error?.code||error?.name||'NETWORK_ERROR'});}catch{}};
 async function attempt(fetch,url,options){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);timer.unref?.();
  const signal=options.signal?AbortSignal.any([options.signal,controller.signal]):controller.signal;
  try{return await fetch(url,{...options,signal});}finally{clearTimeout(timer);}
 }
 const request=async(url,options={})=>{
  const target=new URL(typeof url==='string'?url:url.url);
  if(target.protocol!=='https:')throw Error('HTTPS required');
  options.signal?.throwIfAborted();let last;
  try{return await attempt(nodeFetch,url,options);}catch(error){last=error;if(options.signal?.aborted)throw error;failure(url,'node',error);}
  if(secondary&&!(blocked.get(target.host)>now())){
   blocked.set(target.host,now()+cooldown);while(blocked.size>32)blocked.delete(blocked.keys().next().value);
   try{const result=await attempt(secondary,url,options);blocked.delete(target.host);return result;}
   catch(error){last=error;if(options.signal?.aborted){blocked.delete(target.host);throw error;}failure(url,fallbackFetch?'windows-system':'chromium',error);}
  }
  const error=new Error('Не удалось установить HTTPS-соединение',{cause:last});error.code=last?.cause?.code||last?.code||'NETWORK_UNAVAILABLE';error.transportExhausted=true;throw error;
 };
 request.handlesFallback=true;return request;
}
module.exports={createNetworkFetch};
