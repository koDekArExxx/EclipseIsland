// Migration for users unpacking the feature-removal archive over an older project.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
if(require(path.join(root,'package.json')).name!=='eclipse-island')throw Error('Unexpected project');
const files=['TASKBAR-1.0.9.md','electron/taskbar.cjs','electron/taskbar-preload.cjs','native/TaskbarHost.cs','native/TaskbarNative.cs','native/TaskbarPolicy.cs','native/TaskbarShell.cs','src/taskbar.css','src/taskbar.html','src/taskbar.js','tests/taskbar-ui-check.py','tests/taskbar.test.cjs'];
for(const file of files)fs.rmSync(path.join(root,file),{force:true});
