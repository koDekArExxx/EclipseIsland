const os=require('node:os');

function cpuTotals(){
  const totals={idle:0,sum:0};
  for(const {times} of os.cpus()){
    totals.idle+=times.idle;
    totals.sum+=times.user+times.nice+times.sys+times.idle+times.irq;
  }
  return totals;
}

function createSystemStats(app){
  let previous=null,cpu=null,sampledAt=-Infinity;
  return (includeProcesses=true)=>{
    const now=performance.now();
    if(now-sampledAt>=900){
      const current=cpuTotals();
      const span=previous?current.sum-previous.sum:0;
      cpu=span>0?Math.round(Math.max(0,Math.min(1,1-(current.idle-previous.idle)/span))*100):null;
      previous=current;
      sampledAt=now;
    }
    const total=os.totalmem();
    const stats={cpu,total,used:Math.max(0,total-os.freemem())};
    if(includeProcesses)stats.processes=app.getAppMetrics().map(({pid,type,name,cpu,memory})=>({
      pid,type,name:name||'',cpu:cpu?.percentCPUUsage??0,memory:(memory?.workingSetSize??0)*1024
    }));
    return stats;
  };
}

module.exports={createSystemStats};
