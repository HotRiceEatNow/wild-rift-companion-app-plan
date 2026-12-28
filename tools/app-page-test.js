// Checks the page as it runs inside the iPhone and iPad app, with a stand-in for the app. Usage: node tools/app-page-test.js
const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),assert=require('assert'),dir=require('path').join(__dirname,'../site/');
(async()=>{const srv=http.createServer((q,r)=>{const f=dir+q.url.slice(1);if(q.url==='/counters.json'||!fs.existsSync(f)){r.writeHead(404);r.end();return;}r.setHeader('content-type',f.endsWith('html')?'text/html':f.endsWith('js')?'text/javascript':'application/octet-stream');r.end(fs.readFileSync(f));}).listen(0);
const b=await chromium.launch(),p=await b.newPage({viewport:{width:390,height:700}}),errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{window.sent=[];window.webkit={messageHandlers:{draft:{postMessage:m=>sent.push(JSON.parse(m))}}};window.appSaved={notes:{n1:{champ:'fiora',vs:'',mark:'good',text:'hi',at:1}},pool:{garen:{on:true}}};});
await p.goto(`http://localhost:${srv.address().port}/index.html`);await p.waitForSelector('#tips .strip');
let s=await p.evaluate(()=>sent);assert.equal(s.length,1);assert.equal(s[0].user,false);assert.deepEqual(s[0].pool,['garen']);assert.equal(s[0].notes[0].champ,'fiora');
await p.evaluate(()=>liveDraft({enemy:[{id:'aatrox'},{id:'zed'}],ally:[{id:'jinx'}],me:null,bans:[]}));assert.match(await p.textContent('#tips'),/Counters to Aatrox/);assert.match(await p.textContent('#ph'),/Enemy picks: 2 of 5/);
await p.click('[data-lane=mid]');s=await p.evaluate(()=>sent.at(-1));assert.equal(s.user,true);assert.equal(s.lane,'mid');assert.equal(s.S.enemy.length,2);
await p.evaluate(()=>liveDraft({enemy:[{id:'aatrox'},{id:'zed'}],ally:[{id:'jinx'}],me:'ahri',bans:[]}));assert.match(await p.textContent('#tips'),/Your pick: Ahri/);
await p.click('#new');s=await p.evaluate(()=>sent.at(-1));assert.equal(s.user,true);assert.equal(s.S.enemy.length,0);assert.deepEqual(errs,[]);
// Restarts: picks are read again, unfinished bans stay, and a finished draft is gone.
const saved=d=>p.evaluate(d=>{localStorage.setItem('draft',JSON.stringify(d));const u=JSON.parse(localStorage.getItem('ui'));u.at=Date.now();u.to='enemy';localStorage.setItem('ui',JSON.stringify(u));},d),C=a=>a.map(id=>({id}));
const back=async()=>{await p.reload();await p.waitForSelector('#tips .strip, #tips h2, #tips h3');return p.evaluate(()=>({m:sent.at(-1),ph:document.querySelector('#ph').textContent,tips:document.querySelector('#tips').textContent}));};
await saved({enemy:C(['aatrox','zed']),ally:C(['jinx']),bans:['yasuo','lux'],me:null});let r=await back();assert.deepEqual([r.m.S.enemy.length,r.m.S.ally.length,r.m.S.bans.length,r.m.user],[0,0,2,false]);assert.match(r.ph,/Ban phase: 2 of 10/);
await saved({enemy:C(['aatrox','zed','lee-sin','caitlyn','leona']),ally:C(['jinx','thresh','vi','ahri']),bans:['yasuo','lux'],me:'singed'});r=await back();assert.deepEqual([r.m.S.enemy.length,r.m.S.bans.length,r.m.S.me],[0,0,null]);assert.match(r.ph,/Ban phase: 0 of 10/);assert.match(r.tips,/Suggested bans/);assert.deepEqual(errs,[]);
console.log('page and app bridge passed, also without counters.json');await b.close();srv.close();})().catch(e=>{console.log('FAIL',e.message);process.exit(1);});
