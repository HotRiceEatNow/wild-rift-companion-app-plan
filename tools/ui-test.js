const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert');
const dir=process.argv[2],out=process.argv[3];
const types={html:'text/html',js:'text/javascript',json:'application/json',webp:'image/webp'};
const srv=http.createServer((q,r)=>{const f=path.join(dir,q.url==='/'?'index.html':q.url.split('?')[0]);if(!fs.existsSync(f)){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':types[f.split('.').pop()]});fs.createReadStream(f).pipe(r);});
// Stand-in for the artifact database, with the documented snapshot shape.
const fakeDb=()=>{const data={},subs=[];window.__db=data;const snap=c=>({docs:Object.entries(data).filter(([p])=>p.startsWith(c+'/')).map(([p,v])=>({id:p.split('/')[1],exists:true,data:()=>Object.freeze({...v}),metadata:{fromCache:false}})),metadata:{fromCache:false}});const fire=()=>subs.forEach(([c,f])=>setTimeout(()=>f(snap(c)),5));
 window.claude={use:async n=>n==='db'?{collection:c=>({onSnapshot:f=>{subs.push([c,f]);setTimeout(()=>f(snap(c)),20);return()=>{}}}),doc:p=>({set:async v=>{data[p]=v;fire();},delete:async()=>{delete data[p];fire();}})}:null};};
const sizes={iphone:[390,844],small:[360,640],iphone_land:[844,390],ipad_mini:[744,1133],ipad:[820,1180],ipad_land:[1180,820],ipad_pro_land:[1376,1032]};
(async()=>{await new Promise(r=>srv.listen(0,r));const url=`http://localhost:${srv.address().port}/`;const b=await chromium.launch();
await Promise.all(Object.entries(sizes).map(async([n,[w,h]],i)=>{
 const cx=await b.newContext({viewport:{width:w,height:h},hasTouch:true,colorScheme:i%2?'dark':'light'});await cx.route(/googleapis|gstatic/,r=>r.abort());const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()==='error'&&!/ERR_FAILED/.test(m.text())&&errs.push(m.text()));
 await p.addInitScript(fakeDb);await p.goto(url);await p.waitForSelector('#tips .strip');
 const phone=w<700,dock=w>=1080,shot=t=>p.screenshot({path:`${out}/${n}_${t}.png`}),draft=()=>p.evaluate(()=>JSON.parse(localStorage.draft)),txt=q=>p.textContent(q);
 const wide=async t=>{const o=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert(o<=0,`${n} ${t}: page is ${o}px too wide`);};
 const type=async(q,id)=>{await p.fill('#find',q);await p.tap(`#grid [data-champ="${id}"]`);assert.equal(await p.inputValue('#find'),'','search clears after a pick');};
 // opens in the ban phase, with search and every champion, before any tap
 assert.match(await txt('#ph'),/Ban phase: 0 of 10/);assert(await p.isVisible('#find'));assert.equal(await p.locator('#grid [data-champ]').count(),144);
 const y=await p.evaluate(()=>Math.round(document.querySelector('#grid').getBoundingClientRect().top+scrollY));await shot('1ban');await wide('ban');
 await p.tap('[data-lane=top]');
 // ban from the suggestions, the grid and search; one of them was never suggested
 const sug=await p.getAttribute('#tips .strip button >> nth=0','data-champ');await p.tap('#tips .strip button >> nth=0');assert.deepEqual((await draft()).bans,[sug]);
 await type('teem','teemo');await type('mundo','dr-mundo');await type('willump','nunu-and-willump');await p.tap('#grid button:not(:disabled) >> nth=0');
 const bi=await p.locator('[data-unban] i').first().boundingBox();assert(bi&&bi.width>=20&&bi.height>=20,n+' banned portrait is not visible');
 for(const[q,c]of[['yuu','yuumi'],['braum','braum'],['draven','draven'],['ziggs','ziggs']])await type(q,c);
 assert.match(await txt('#ph'),/Ban phase: 9 of 10/);await type('zil','zilean');
 // the tenth ban moves on by itself
 assert.match(await txt('#ph'),/Enemy picks: 0 of 5/);assert.equal((await draft()).bans.length,10);
 await type('aatr','aatrox');assert.match(await txt('#tips'),/Counters to Aatrox/);const five=await p.locator('#tips .pick').count();assert(five>=4&&five<=5,n+' counters '+five);await shot('2counters');await wide('counters');
 for(const[q,c]of[['lee','lee-sin'],['orian','orianna']])await type(q,c);
 // wrong lane guess can be fixed in one tap
 await p.tap('[data-opp=orianna]');assert.match(await txt('#tips'),/Counters to Orianna/);await p.tap('[data-opp=aatrox]');assert.match(await txt('#tips'),/Counters to Aatrox/);
 await p.tap('#seg [data-to=ally]');await type('jinx','jinx');await type('zed','zed');assert.match(await txt('#tips'),/Your team needs: a tank/);await shot('3team');await wide('team');
 // looking a champion up changes nothing
 const was=JSON.stringify(await draft());if(!dock)await p.tap('#look');await p.fill('#lookq','thresh');await p.tap('#detail [data-open=thresh]');assert.match(await txt('#detail'),/Countered by/);assert.equal(JSON.stringify(await draft()),was);await shot('4lookup');await wide('lookup');if(!dock){await p.tap('[data-close]');assert(!(await p.isVisible('#side')));}
 // my pick, then keep adding enemies
 const mine=await p.getAttribute('#tips [data-me] >> nth=0','data-me');await p.tap('#tips [data-me] >> nth=0');assert.equal((await draft()).me,mine);
 assert.match(await txt('#tips'),/Your pick/);assert(await p.locator(phone?'#tips .set.best':'#main .set.best').isVisible(),n+' runes are visible');await shot('5runes');await wide('runes');
 await p.tap('#seg [data-to=enemy]');await type('cait','caitlyn');await type('leona','leona');assert.equal((await draft()).enemy.length,5);assert.match(await txt(phone?'#tips':'#main'),/5 enemy picks|No set stands out/);
 await p.tap('#t-rune');await wide('rune tab');
 // notes
 await p.tap('#t-note');await p.tap('[data-note]');await p.selectOption('#nf-c',mine);await p.selectOption('#nf-v','aatrox');await p.selectOption('#nf-m','avoid');await p.fill('#nf-x','<img src=x onerror=window.bad=1> back off at 3');await p.tap('#nf .main');
 await p.waitForFunction(()=>Object.keys(window.__db).some(k=>k.startsWith('notes/'))&&/Saved to your account/.test(document.querySelector('#main').textContent));assert(!(await p.evaluate(()=>window.bad)),'note text must not run as HTML');
 await p.tap('#t-rune');assert.match(await txt('#main'),/Your notes for this draft/);
 // reload keeps a current draft; an old one starts over in the ban phase, and undo restores it
 await p.reload();await p.waitForSelector('#s-enemy [data-open]',{state:'attached'});assert.equal((await draft()).enemy.length,5);
 const small=await p.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>b.offsetParent&&(b.offsetHeight<43||b.offsetWidth<22)).map(b=>b.id||b.className||b.outerHTML.slice(0,40)));
 await p.evaluate(()=>{const u=JSON.parse(localStorage.ui);u.at=Date.now()-3600e3;localStorage.ui=JSON.stringify(u);});await p.reload();await p.waitForSelector('#tips .strip');assert.equal((await draft()).enemy.length,0);await p.tap('#undo');assert.equal((await draft()).enemy.length,5);
 await p.tap('#new');assert.match(await txt('#ph'),/Ban phase: 0 of 10/);
 // fewer than ten bans
 await p.tap('#skip');assert.match(await txt('#ph'),/Enemy picks/);
 console.log(n,'ok, all champions start at',y,'of',h,errs.length?errs:'- no errors',small.length?'small: '+[...new Set(small)]:'');
 await cx.close();}));
await b.close();srv.close();})().catch(e=>{console.error('FAIL',e.message);process.exit(1)});
