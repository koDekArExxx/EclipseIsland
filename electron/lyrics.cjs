const {parseLRC}=require('../src/lyrics-core.js');
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path');
const identity=m=>JSON.stringify([m.title?.trim(),m.artist?.trim(),m.album?.trim()||'',m.duration>0?Math.round(m.duration):0]);
const cleanTitle=value=>String(value||'').replace(/\s*[([](?:feat\.?|ft\.?|official\s+(?:audio|video)|lyrics?\s*(?:video)?)[^\])]*[\])]/gi,'').replace(/\s+[-–—]\s+(?:official\s+(?:audio|video)|lyrics?)$/i,'').trim();
const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu,'');
const artists=value=>String(value||'').split(/\s*(?:\bfeat\.?|\bft\.?|[,;&·]|\s+\/\s+)\s*/i).map(normalize).filter(Boolean);
function selectRecord(records,media){
 const title=normalize(cleanTitle(media.title)),names=artists(media.artist),full=normalize(media.artist);
 return (Array.isArray(records)?records.slice(0,30):[]).filter(r=>r&&typeof r==='object').map(record=>{
  if(normalize(cleanTitle(record.trackName||record.name))!==title)return null;
  const other=artists(record.artistName);if(!names.some(n=>other.includes(n)))return null;
  const distance=Number.isFinite(record.duration)&&media.duration>0?Math.abs(record.duration-media.duration):0;
  if(distance>5)return null;
  return {record,score:(typeof record.syncedLyrics==='string'&&parseLRC(record.syncedLyrics).some(l=>l.text)?100:0)+(normalize(record.artistName)===full?20:0)-distance};
 }).filter(Boolean).sort((a,b)=>b.score-a.score)[0]?.record||null;
}
function recordValue(data){
 if(data?.instrumental===true)return {status:'instrumental'};
 const lines=parseLRC(data?.syncedLyrics);if(lines.some(line=>line.text))return {status:'ready',synced:true,lines};
 const text=typeof data?.plainLyrics==='string'?data.plainLyrics.slice(0,100000).trim():'';
 return text?{status:'ready',synced:false,text}:{status:'missing'};
}
class Lyrics {
 constructor(onUpdate,{fetch=globalThis.fetch,now=Date.now,delay=600,requestGap=300,retryDelays=[5000,15000,60000],cacheFile}={}){
  Object.assign(this,{onUpdate,fetch,now,delay,requestGap,retryDelays,cacheFile});this.cache=new Map();this.state={status:'off'};this.generation=0;this.enabled=false;this.cooldown=0;this.writes=Promise.resolve();this.attempts=0;this.readCache();
 }
 publish(value){this.state=value;this.onUpdate(value);}
 readCache(){
  if(!this.cacheFile)return;
  try{
   if(fs.statSync(this.cacheFile).size>2097152)return;
   const stored=JSON.parse(fs.readFileSync(this.cacheFile,'utf8'));
   if(stored.version!==1||!Array.isArray(stored.entries))return;
   for(const [key,entry]of stored.entries.slice(-24)){
    let value=entry?.value;if(typeof key!=='string'||key.length>2000||!(entry.until>this.now())||value?.status!=='ready')continue;
    if(value.synced===true){
     if(!Array.isArray(value.lines)||value.lines.length>5000||!value.lines.every(l=>l&&Number.isFinite(l.at)&&l.at>=0&&typeof l.text==='string'&&l.text.length<=500))continue;
     value={status:'ready',synced:true,lines:value.lines.slice().sort((a,b)=>a.at-b.at)};
    }else{if(value.synced!==false||typeof value.text!=='string'||value.text.length>100000||!value.text.trim())continue;value={status:'ready',synced:false,text:value.text};}
    this.cache.set(key,{until:Math.min(entry.until,this.now()+30*86400000),value});
   }
  }catch{}
 }
 remember(key,value){
  this.cache.delete(key);this.cache.set(key,{value,until:this.now()+(value.status==='ready'?30*86400000:value.status==='error'?30000:300000)});
  while(this.cache.size>64)this.cache.delete(this.cache.keys().next().value);
  if(!this.cacheFile||value.status!=='ready')return;
  const entries=[...this.cache].filter(([,e])=>e.until>this.now()&&e.value.status==='ready').slice(-24);
  let data=JSON.stringify({version:1,entries});while(Buffer.byteLength(data)>2097152&&entries.length){entries.shift();data=JSON.stringify({version:1,entries});}
  this.writes=this.writes.catch(()=>{}).then(async()=>{await fsp.mkdir(path.dirname(this.cacheFile),{recursive:true});await fsp.writeFile(this.cacheFile+'.tmp',data);await fsp.rename(this.cacheFile+'.tmp',this.cacheFile);});this.writes.catch(()=>{});
 }
 update(enabled,media={}, {force=false}={}){
  const key=enabled&&media.active&&media.title?.trim()&&media.artist?.trim()?identity(media):'';
  this.media={...media};
  if(!force&&this.enabled===enabled&&this.key===key&&this.trackKey===media.trackKey)return;
  if(this.key!==key||force)this.attempts=0;
  this.enabled=enabled;this.key=key;this.trackKey=media.trackKey;const generation=++this.generation;
  clearTimeout(this.timer);this.abort?.abort();this.abort=null;
  if(!enabled||!key){this.publish({status:enabled?'empty':'off',trackKey:media.trackKey||'',reason:enabled&&media.active?'metadata':undefined});return;}
  const cached=this.cache.get(key);
  if(!force&&cached&&cached.until>this.now()&&cached.value.status!=='error'){this.publish({...cached.value,trackKey:media.trackKey,provider:'LRCLIB'});return;}
  this.publish({status:'loading',trackKey:media.trackKey});this.schedule(key,generation,Math.max(this.delay,this.cooldown-this.now()));
 }
 schedule(key,generation,delay){clearTimeout(this.timer);this.timer=setTimeout(()=>this.load({...this.media},key,generation),Math.min(2147483647,Math.max(0,delay)));this.timer.unref?.();}
 async json(url,controller){
  const response=await this.fetch(url.href,{signal:controller.signal,headers:{'User-Agent':`EclipseIsland v${require('../package.json').version} (https://github.com/koDekArExxx/EclipseIsland)`},redirect:'error'});
  if(response.status===429||response.status===503){const raw=response.headers?.get('retry-after'),seconds=Number(raw),until=raw&&!Number.isFinite(seconds)?Date.parse(raw):this.now()+Math.max(1,seconds||60)*1000;this.cooldown=Math.max(this.cooldown,Number.isFinite(until)?until:this.now()+60000);const error=Error('Rate limited');error.reason='rate-limit';throw error;}
  if(response.status===404)return null;if(!response.ok){const error=Error('Service unavailable');error.reason='service';throw error;}
  if(Number(response.headers?.get('content-length'))>1000000)throw Error('Lyrics too large');
  let text='';const reader=response.body?.getReader?.();
  if(reader){const chunks=[];let length=0;try{for(;;){const part=await reader.read();if(part.done)break;length+=part.value.byteLength;if(length>1000000){await reader.cancel();throw Error('Lyrics too large');}chunks.push(part.value);}}finally{reader.releaseLock();}text=Buffer.concat(chunks).toString('utf8');}
  else {text=await response.text();if(text.length>1000000)throw Error('Lyrics too large');}
  controller.signal.throwIfAborted();return JSON.parse(text);
 }
 async gap(signal){if(!this.requestGap)return;await new Promise((resolve,reject)=>{const finish=()=>{signal.removeEventListener('abort',abort);resolve();};const timer=setTimeout(finish,this.requestGap);const abort=()=>{clearTimeout(timer);reject(signal.reason);};signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();});}
 async lookup(media,controller){
  const url=new URL('https://lrclib.net/api/get');url.searchParams.set('track_name',media.title.trim().slice(0,300));url.searchParams.set('artist_name',media.artist.trim().slice(0,300));if(media.album)url.searchParams.set('album_name',media.album.slice(0,300));if(media.duration>=1&&media.duration<=3600)url.searchParams.set('duration',String(Math.round(media.duration)));
  const exact=await this.json(url,controller);let value=recordValue(exact);
  if(value.synced||value.status==='instrumental')return value;
  // /get can return 404 for a harmless duration/album difference or an unsynced
  // duplicate. Search the catalog and verify title, artist AND duration locally.
  const search=new URL('https://lrclib.net/api/search'),title=cleanTitle(media.title).slice(0,300),artist=media.artist.split(/\s*(?:\bfeat\.?|\bft\.?|[,;&·]|\s+\/\s+)\s*/i)[0].trim().slice(0,300);
  search.searchParams.set('track_name',title);search.searchParams.set('artist_name',artist);
  for(let attempt=0;attempt<2;attempt++){
   await this.gap(controller.signal);const records=await this.json(search,controller),selected=selectRecord(records,media),candidate=recordValue(selected);
   if(candidate.synced||candidate.status==='instrumental')return candidate;
   if(candidate.status==='ready')value=candidate;
   if(Array.isArray(records)&&records.length&&selected)break;
   search.search='';search.searchParams.set('q',title+' '+artist);
  }
  return value;
 }
 async load(media,key,generation){
  if(generation!==this.generation||!this.enabled)return;
  if(this.cooldown>this.now()){this.schedule(key,generation,this.cooldown-this.now()+200);return;}
  const controller=this.abort=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);timeout.unref?.();this.attempts++;
  try{
   const value=await this.lookup(media,controller);if(generation!==this.generation)return;
   this.remember(key,value);this.publish({...value,trackKey:media.trackKey,provider:'LRCLIB'});
  }catch(error){
   if(generation===this.generation){
    const wait=this.retryDelays[this.attempts-1],delay=Math.max(wait||0,this.cooldown-this.now()+200),retryAt=wait!==undefined?this.now()+delay:null;
    const value={status:'error',reason:error?.reason||'network',retryAt};this.remember(key,value);this.publish({...value,trackKey:media.trackKey});
    if(wait!==undefined)this.schedule(key,generation,delay);
   }
  }finally{clearTimeout(timeout);if(this.abort===controller)this.abort=null;}
 }
 flush(){return this.writes;}
 stop(){this.enabled=false;this.generation++;clearTimeout(this.timer);this.abort?.abort();}
}
module.exports={Lyrics,selectRecord,cleanTitle};
