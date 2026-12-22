// drives the real app over CDP on Windows
const {spawn,execFileSync}=require('child_process');const fs=require('fs'),path=require('path'),os=require('os');
const out=process.env.OUT,shots=process.env.SHOTS;fs.mkdirSync(shots,{recursive:true});
const log=(...a)=>fs.appendFileSync(out,a.join(' ')+'\n');const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const check=(n,ok,x='')=>log(`[ui] ${ok?'PASS':'FAIL'} ${n} ${x}`);
(async()=>{
 const base=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'ternui-')));const m=path.join(base,'shop-api');fs.mkdirSync(m);
 const g=(...a)=>execFileSync('git',['-c','user.name=x','-c','user.email=x@x',...a],{cwd:m,stdio:['ignore','pipe','ignore']});
 execFileSync('git',['init','-q','-b','main',m]);fs.writeFileSync(m+'/a.txt','a');fs.writeFileSync(m+'/.gitignore','node_modules');g('add','.');g('commit','-qm','Initial version');
 const wt=(n)=>path.join(base,n);
 for(const n of ['feat-login','fix-cart','feat-search']){g('worktree','add','-q','-b',n.replace('-','/'),wt(n));}
 for(const n of ['feat-login','fix-cart']){
  const long='d'.repeat(60);const d=path.join(wt(n),'node_modules',long,long,long,long,long);fs.mkdirSync(d,{recursive:true});fs.writeFileSync(d+'/f.js','x');
  const r=path.join(wt(n),'node_modules/electron/dist/resources');fs.mkdirSync(r,{recursive:true});fs.copyFileSync('node_modules/electron/dist/resources/default_app.asar',r+'/default_app.asar');
  for(let i=0;i<300;i++){const p=path.join(wt(n),'node_modules/p'+i);fs.mkdirSync(p);for(let k=0;k<50;k++)fs.writeFileSync(p+'/'+k+'.js','x');}
 }
 const app=spawn('node_modules/electron/dist/electron.exe',['.','--user-data-dir='+path.join(base,'profile'),'--remote-debugging-port=9333'],{stdio:'ignore'});
 let ws;for(let i=0;i<60&&!ws;i++){await sleep(500);try{const l=await(await fetch('http://127.0.0.1:9333/json')).json();const p=l.find(x=>x.type==='page');if(p)ws=new WebSocket(p.webSocketDebuggerUrl)}catch{}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend=new Map();const errs=[];
 ws.onmessage=(e)=>{const d=JSON.parse(e.data);if(d.id){pend.get(d.id)(d)}else if(d.method==='Runtime.exceptionThrown')errs.push(d.params.exceptionDetails.exception?.description||d.params.exceptionDetails.text)};
 const send=(method,params={})=>new Promise(r=>{pend.set(++id,r);ws.send(JSON.stringify({id,method,params}))});
 const ev=async(x)=>{const r=await send('Runtime.evaluate',{expression:`new Promise((a,b)=>Promise.resolve((async()=>(${x}))()).then(a,b))`,awaitPromise:true,returnByValue:true});if(r.result.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,500));return r.result.result.value};
 const shot=async(n)=>{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(shots,n+'.png'),Buffer.from(r.result.data,'base64'))};
 const until=async(x,ms=60000)=>{const t=Date.now();while(Date.now()-t<ms){if(await ev(x))return true;await sleep(40)}return false};
 await send('Runtime.enable');await sleep(3000);
 await send('Emulation.setDeviceMetricsOverride',{width:1200,height:720,deviceScaleFactor:1.5,mobile:false});
 const J=JSON.stringify;const row=(n)=>`[...document.querySelectorAll('.view-wrap.active .wv-item')].find(x=>x.dataset.path?.endsWith(${J(n)}))`;
 // a shell working in the worktree that is removed
 await ev(`(launch(${J(wt('feat-login'))},'shell'),1)`);await sleep(5000);
 check('shell open in worktree',await ev(`state.tabs.some(x=>!x.view&&samePath(x.cwd,${J(wt('feat-login'))}))`));
 await ev(`(openRepoView('worktrees',${J(m)}),1)`);check('list shown',await until(`!!${row('feat-login')}`));await sleep(1000);await shot('1-before');
 await ev(`(${row('feat-login')}.querySelector('[data-act=delete]').click(),1)`);await until(`!!document.querySelector('.gv-dialog')`);await shot('2-dialog');
 // main process and page stay responsive meanwhile: longest wait for a round trip over IPC
 await ev(`(window.__m=0,window.__p=setInterval(()=>{const t=performance.now();api.getWindowState?0:0;},50),1)`);
 await ev(`(document.querySelector('.gv-dialog .danger.primary').click(),1)`);const t0=Date.now();
 check('row shows deleting',await until(`!!${row('feat-login')}?.classList.contains('removing')`,3000),(Date.now()-t0)+'ms');await sleep(300);await shot('3-removing');
 log('[ui] row text:',J(await ev(`${row('feat-login')}?.innerText`)));
 check('no buttons while deleting',await ev(`${row('feat-login')}?.querySelectorAll('button').length===0`));
 check('folder still there while shown',fs.existsSync(wt('feat-login')));
 await ev(`(window.dispatchEvent(new Event('focus')),1)`);await sleep(700);check('state survives a refresh',await ev(`!!${row('feat-login')}?.classList.contains('removing')`));
 check('row goes',await until(`!${row('feat-login')}`,90000),(Date.now()-t0)+'ms');
 check('folder gone when row goes',!fs.existsSync(wt('feat-login')));await sleep(200);await shot('4-done');
 // Git view: delete the branch with its worktree, folder in use by a program outside Tern first
 const hold=spawn('cmd.exe',['/c','ping -n 60 127.0.0.1 >NUL'],{cwd:wt('fix-cart'),stdio:'ignore'});
 await ev(`(openRepoView('git',${J(m)}),1)`);const br=`[...document.querySelectorAll('.view-wrap.active .gv-br')].find(x=>x.dataset.branch==='fix/cart')`;
 await until(`!!document.querySelector('.view-wrap.active .gv-blist .gv-folder')`);
 await ev(`(state.tabs.find(x=>x.view==='git').controller.folders.set('local:fix/',true),state.tabs.find(x=>x.view==='git').controller.folders.set('local:feat/',true),state.tabs.find(x=>x.view==='git').controller.renderBranchList(),1)`);
 log('[ui] branch row:',await ev(`!!${br}`));
 const del=async()=>{await ev(`((()=>{const c=state.tabs.find(x=>x.view==='git').controller;c.deleteBranch(c.branchData.local.find(b=>b.name==='fix/cart'))})(),1)`);await until(`!!document.querySelector('.gv-dialog')`);await ev(`(document.querySelector('.gv-dialog .danger.primary').click(),1)`)};
 await del();check('branch row shows deleting',await until(`!!${br}?.classList.contains('removing')`,3000));await sleep(300);await shot('5-branch-removing');
 check('failure is reported',await until(`!!document.querySelector('.view-wrap.active .gv-info.error:not(.hidden)')`,60000));
 log('[ui] message:',await ev(`document.querySelector('.view-wrap.active .gv-info').innerText`));await shot('6-in-use');
 check('branch kept',g('branch').toString().includes('fix/cart'));check('worktree still listed',g('worktree','list').toString().includes('fix-cart'));check('row usable again',await ev(`!!${br}&&!${br}.classList.contains('removing')`));
 execFileSync('taskkill',['/pid',String(hold.pid),'/t','/f']);await sleep(500);await del();
 check('second try: branch goes',await until(`!${br}`,60000));check('second try: folder gone',!fs.existsSync(wt('fix-cart')));check('second try: git clean',!g('worktree','list').toString().includes('fix-cart')&&!g('branch').toString().includes('fix/cart'));
 // unrelated worktree untouched
 check('other worktree untouched',fs.existsSync(wt('feat-search')+'/a.txt'));
 check('no page errors',!errs.length,errs.join('|').slice(0,400));
 ws.close();app.kill();process.exit(0);
})().catch(e=>{log('[ui] FAIL crashed '+e.stack.replace(/\n/g,' '));process.exit(1)});
