// real Electron on Windows, calls git-tools.js through its IPC handlers
const { app } = require('electron'); const path=require('path'),os=require('os');
const fs=require('original-fs'); const {execFileSync,spawn}=require('child_process');
const TERN=process.env.TERN; const log=(...a)=>fs.appendFileSync(process.env.OUT,a.join(' ')+'\n');
process.on('unhandledRejection',e=>{log('UNHANDLED',e.stack);app.exit(1)}); process.on('uncaughtException',e=>{log('UNCAUGHT',e.stack);app.exit(1)});
app.whenReady().then(async()=>{
 const h={}; require(TERN+'/git-tools.js').register({handle:(n,f)=>h[n]=f,on(){}});
 const call=(n,...a)=>h[n](null,...a);
 const base=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'ternwt-')));
 const count=(d)=>{let n=0;const s=[d];while(s.length){const x=s.pop();let l;try{l=fs.readdirSync(x,{withFileTypes:true})}catch{continue}for(const e of l){n++;if(e.isDirectory())s.push(path.join(x,e.name))}}return n};
 const long='d'.repeat(60);
 const cases={
  plain(){},
  asar(w){const d=path.join(w,'node_modules/electron/dist/resources');fs.mkdirSync(d,{recursive:true});fs.copyFileSync(TERN+'/node_modules/electron/dist/resources/default_app.asar',d+'/default_app.asar')},
  longpath(w){const d=path.join(w,'node_modules',long,long,long,long,long);fs.mkdirSync(d,{recursive:true});fs.writeFileSync(path.join(d,'f.js'),'x')},
  longpath_asar(w){cases.asar(w);cases.longpath(w)},
  readonly(w){const d=path.join(w,'node_modules/r');fs.mkdirSync(d,{recursive:true});fs.writeFileSync(d+'/f','x',{mode:0o444})},
  junction(w,b){const t=path.join(b,'outside');fs.mkdirSync(t);fs.writeFileSync(t+'/keep.txt','keep');fs.mkdirSync(w+'/node_modules');fs.symlinkSync(t,path.join(w,'node_modules/link'),'junction');return()=>'outside kept: '+fs.existsSync(t+'/keep.txt')},
  cwd_held(w){const p=spawn(process.env.ComSpec||'cmd.exe',['/c','ping -n 25 127.0.0.1 >NUL'],{cwd:w,stdio:'ignore'});return()=>{execFileSync('taskkill',['/pid',String(p.pid),'/t','/f']);return ''}},
  cwd_released_2s(w){spawn(process.env.ComSpec||'cmd.exe',['/c','ping -n 3 127.0.0.1 >NUL'],{cwd:w,stdio:'ignore'})},
 };
 for (const [name,prep] of Object.entries(cases)) {
  const b=path.join(base,name),m=path.join(b,'main'),w=path.join(b,'wt');
  const g=(...a)=>execFileSync('git',['-c','user.name=x','-c','user.email=x@x',...a],{cwd:m,stdio:['ignore','pipe','ignore']});
  fs.mkdirSync(m,{recursive:true}); execFileSync('git',['init','-q',m]); fs.writeFileSync(m+'/a.txt','a'); fs.writeFileSync(m+'/.gitignore','node_modules'); g('add','.'); g('commit','-qm','i'); g('worktree','add','-q','-b','feat',w);
  for(let i=0;i<30;i++){fs.mkdirSync(w+'/src'+i);fs.writeFileSync(w+'/src'+i+'/f.txt','x')}
  const after=prep(w,b); await new Promise(r=>setTimeout(r,500));
  const listed=async()=>(await call('gitx:worktrees',m)).list.some(x=>!x.main);
  const t=Date.now(); const r=await Promise.race([call('gitx:op',m,'removeWorktree',{path:w,force:true}),new Promise(r=>setTimeout(r,40000,{ok:'HANGS',err:'no answer after 40 s'}))]);
  log(`[${name}] ok=${r.ok} ${Date.now()-t}ms folder=${fs.existsSync(w)} entries=${count(w)} stillListed=${await listed()} err=${JSON.stringify(r.err)}`);
  if(r.ok!==true){ const d=await Promise.race([call('gitx:op',m,'deleteBranch',{name:'feat',force:true}),new Promise(r=>setTimeout(r,40000,{ok:'HANGS'}))]); log(`   then deleteBranch: ok=${d.ok} err=${JSON.stringify((d.err||'').slice(0,200))} folder=${fs.existsSync(w)}`); }
  const note=after?.(); if(note)log('   '+note);
  if(fs.existsSync(w)&&name==='cwd_held'){ await new Promise(r=>setTimeout(r,800)); const l=await listed(); const r2=l?await call('gitx:op',m,'removeWorktree',{path:w,force:true}):{ok:false,err:'no longer offered'}; log(`   retry after program ended: ok=${r2.ok} folder=${fs.existsSync(w)} err=${r2.err}`);}
 }

 { const b=path.join(base,'refuse'),m=path.join(b,'main'),x=path.join(b,'other'); fs.mkdirSync(x,{recursive:true}); fs.writeFileSync(x+'/keep','k'); execFileSync('git',['init','-q',m]); fs.writeFileSync(m+'/a','a'); execFileSync('git',['add','.'],{cwd:m}); execFileSync('git',['-c','user.name=x','-c','user.email=x@x','commit','-qm','i'],{cwd:m});
   const r1=await call('gitx:op',m,'removeWorktree',{path:x}),r2=await call('gitx:op',m,'removeWorktree',{path:m}); log(`[refuse] ok=${r1.ok},${r2.ok} kept=${fs.existsSync(x+'/keep')},${fs.existsSync(m+'/a')}`); }
 for (const how of ['git','tern']) { const b=path.join(base,'big'+how),m=path.join(b,'main'),w=path.join(b,'wt'); execFileSync('git',['init','-q',m]); fs.writeFileSync(m+'/.gitignore','node_modules'); execFileSync('git',['add','.'],{cwd:m}); execFileSync('git',['-c','user.name=x','-c','user.email=x@x','commit','-qm','i'],{cwd:m}); execFileSync('git',['worktree','add','-q','-b','f',w],{cwd:m,stdio:'ignore'});
   for(let i=0;i<600;i++){const p=path.join(w,'node_modules/p'+i);fs.mkdirSync(p,{recursive:true});for(let k=0;k<50;k++)fs.writeFileSync(p+'/'+k+'.js','x')}
   let last=performance.now(),max=0;const iv=setInterval(()=>{const n=performance.now();max=Math.max(max,n-last-5);last=n},5); await new Promise(r=>setTimeout(r,300)); max=0; const t=Date.now();
   if(how==='git') await new Promise(r=>require(TERN+'/exec-off.js').execFileOff('git',['worktree','remove','-f','-f',w],{cwd:m},r)); else await call('gitx:op',m,'removeWorktree',{path:w});
   clearInterval(iv); log(`[big] 30000 files via ${how}: ${Date.now()-t}ms longest main-thread stall ${max.toFixed(0)}ms folder=${fs.existsSync(w)}`); }
 app.exit(0);
});
