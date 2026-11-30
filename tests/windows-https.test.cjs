const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {createWindowsFetch}=require('../electron/windows-https.cjs');
function mock(){const children=[];const spawnProcess=(exe,args,options)=>{const child=new EventEmitter();child.stdout=new EventEmitter();child.stdin=new EventEmitter();child.stdin.end=value=>child.input=JSON.parse(value);child.kill=()=>child.killed=true;children.push(Object.assign(child,{exe,args,options}));return child;};return {children,spawnProcess};}
const complete=(child,status=200,text='{"ok":true}')=>{child.stdout.emit('data',Buffer.from(JSON.stringify({ok:true,status,headers:{'Content-Type':'application/json'},body:Buffer.from(text).toString('base64')})));child.emit('close',0);};
test('Windows HTTPS helper passes the URL as stdin data and parses a bounded response without Chromium',async()=>{
 const m=mock(),fetch=createWindowsFetch({...m,platform:'win32'});const result=fetch('https://lrclib.net/api/get?track_name=Song',{headers:{'User-Agent':'EclipseIsland','Authorization':'not forwarded'}});const c=m.children[0];assert.equal(c.options.shell,false);assert.equal(c.options.windowsHide,true);assert.equal(c.args.includes(c.input.url),false);assert.equal(c.input.headers.Authorization,undefined);complete(c);assert.deepEqual(await(await result).json(),{ok:true});
});
test('helper limits concurrency, and a queued cancellation settles without waiting for another request',async()=>{
 const m=mock(),fetch=createWindowsFetch({...m,platform:'win32'}),a=fetch('https://a.test/'),b=fetch('https://b.test/'),abort=new AbortController(),c=fetch('https://c.test/',{signal:abort.signal});assert.equal(m.children.length,2);abort.abort();await assert.rejects(c);assert.equal(m.children.length,2);complete(m.children[0]);complete(m.children[1]);await Promise.all([a,b]);
});
test('an interrupted active system request is killed and malformed output is rejected',async()=>{
 const m=mock(),fetch=createWindowsFetch({...m,platform:'win32'}),abort=new AbortController(),a=fetch('https://a.test/',{signal:abort.signal});abort.abort();await assert.rejects(a);assert.equal(m.children[0].killed,true);
 const b=fetch('https://b.test/');await new Promise(r=>setImmediate(r));m.children[1].stdout.emit('data','invalid json');m.children[1].emit('close',0);await assert.rejects(b);
});
test('only credential-free HTTPS GET requests are accepted by the system helper',async()=>{
 const m=mock(),fetch=createWindowsFetch({...m,platform:'win32'});await assert.rejects(fetch('http://a.test/'));await assert.rejects(fetch('https://a.test/',{method:'POST'}));await assert.rejects(fetch('https://user:pass@a.test/'));assert.equal(m.children.length,0);
});

test('network journal records only host/transport/code and coalesces identical failures',async()=>{
 const fs=require('node:fs/promises'),path=require('node:path'),{createNetworkJournal}=require('../electron/network-journal.cjs');const dir=await fs.mkdtemp(path.join(process.cwd(),'.tmp-journal-'));
 try{const journal=createNetworkJournal(dir),value={host:'lrclib.net',transport:'node',code:'ECONNRESET',url:'https://lrclib.net/api/get?track=private',headers:{Authorization:'secret'}};journal.record(value);journal.record(value);journal.record({...value,transport:'windows-system'});await journal.flush();const text=await fs.readFile(journal.file,'utf8'),rows=text.trim().split('\n').map(JSON.parse);assert.equal(rows.length,2);assert.equal(rows[0].host,'lrclib.net');assert.equal(text.includes('private'),false);assert.equal(text.includes('secret'),false);}finally{await fs.rm(dir,{recursive:true,force:true});}
});
