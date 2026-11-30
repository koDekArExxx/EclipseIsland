const fs=require('node:fs'),path=require('node:path');
function createNetworkJournal(directory){
 const file=path.join(directory,'network-errors.log'),seen=new Map();let writes=Promise.resolve();
 return {file,record({host,transport,code}){
  if(!host||/ABORT|CANCEL/i.test(String(code)))return;
  const key=[host,transport,code].join('|'),now=Date.now();if(now-(seen.get(key)||0)<60000)return;seen.set(key,now);while(seen.size>64)seen.delete(seen.keys().next().value);
  const entry=JSON.stringify({at:new Date(now).toISOString(),host:String(host).slice(0,200),transport:String(transport).slice(0,30),code:String(code).slice(0,100)})+'\n';
  writes=writes.catch(()=>{}).then(async()=>{try{if((await fs.promises.stat(file)).size>262144)await fs.promises.rename(file,file+'.previous');}catch{}await fs.promises.appendFile(file,entry);});writes.catch(()=>{});
 },flush:()=>writes};
}
module.exports={createNetworkJournal};
