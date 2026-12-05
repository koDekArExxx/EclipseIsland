const hud=document.querySelector('#hud');
const format=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1});
const labels={cpu:'ЦП',memory:'ОЗУ',disk:'Диск',gpu:'GPU',vram:'Видеопамять'};
const rows=new Map();

function metricValue(key,stats){
  const value=stats?.[key],gib=1024**3;
  if(key==='memory')return stats?.total?format.format(stats.used/gib)+' / '+format.format(stats.total/gib)+' ГБ':'—';
  if(!Number.isFinite(value))return '—';
  if(key==='vram')return format.format(value/gib)+' ГБ';
  const percent=Math.round(value)+'%';
  return key==='disk'&&Number.isFinite(stats.diskSpace)&&stats.systemDrive
    ? percent+' · '+stats.systemDrive+' '+stats.diskSpace+'% занято'
    : percent;
}

window.systemHud.onUpdate(({side,entries,stats})=>{
  if(hud.dataset.side!==side)hud.dataset.side=side;
  for(const [key,row] of rows){
    if(entries.some(entry=>entry.key===key))continue;
    row.remove();
    rows.delete(key);
  }

  for(const [index,{key,color}] of entries.entries()){
    let row=rows.get(key);
    if(!row){
      row=document.createElement('div');
      rows.set(key,row);
    }
    const before=hud.children[index]||null;
    if(before!==row)hud.insertBefore(row,before);
    if(row.dataset.color!==color){row.style.color=color;row.dataset.color=color;}
    const text=labels[key]+' '+metricValue(key,stats);
    if(row.textContent!==text)row.textContent=text;
  }
});
