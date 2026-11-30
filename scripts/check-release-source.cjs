const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
const lock=JSON.parse(fs.readFileSync(path.join(root,'package-lock.json'),'utf8'));
const expected=process.env.RELEASE_VERSION||pkg.version;
if(pkg.version!==expected||lock.version!==expected||lock.packages?.['']?.version!==expected){
 throw Error('Release version must match package.json and package-lock.json. Upload the intended source before dispatching the release.');
}
for(const name of ['electron/voice.cjs','native/VoiceHost.cs','native/VoicePhrases.cs','src/voice-commands.js','electron/lyrics.cjs','electron/crosshair.cjs']){
 if(!fs.existsSync(path.join(root,name)))throw Error('Release source is missing '+name);
}
const app=fs.readFileSync(path.join(root,'src/app.js'),'utf8');
if(!app.includes('voicePage')||!app.includes('voiceMicrophone'))throw Error('Voice settings are missing from the renderer.');
const preload=fs.readFileSync(path.join(root,'electron/preload.cjs'),'utf8');
if(!preload.includes('voice:devices')||!preload.includes('voice:retry'))throw Error('Voice IPC is missing from the preload.');
console.log('Release source verified for '+expected);
