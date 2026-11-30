(function(root){
 function parseLRC(source){
  if(typeof source!=='string')return [];source=source.slice(0,200000);
  const offset=Number(source.match(/\[offset:([+-]?\d+)\]/i)?.[1]||0)/1000,lines=[];
  for(const row of source.split(/\r?\n/).slice(0,3000)){
   const tags=[...row.matchAll(/\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g)];
   const text=row.replace(/\[[^\]]*\]/g,'').replace(/<\d+:\d+(?:\.\d+)?>/g,'').trim().slice(0,500);
   for(const tag of tags){const at=Number(tag[1])*60+Number(tag[2])+Number('0.'+(tag[3]||'0'))-offset;if(Number.isFinite(at))lines.push({at:Math.max(0,at),text});}
  }
  return lines.sort((a,b)=>a.at-b.at).slice(0,5000);
 }
 function indexAt(lines,seconds){let lo=0,hi=lines.length;while(lo<hi){const mid=(lo+hi)>>1;if(lines[mid].at<=seconds)lo=mid+1;else hi=mid;}return lo-1;}
 const api={parseLRC,indexAt};root.EclipseLyrics=api;if(typeof module==='object')module.exports=api;
})(globalThis);
