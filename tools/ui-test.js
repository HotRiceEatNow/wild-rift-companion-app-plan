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
 await p.addInitScript(fakeDb);await p.goto(url);await p.waitForSelector('#main .row');
 const phone=w<700,shot=t=>p.screenshot({path:`${out}/${n}_${t}.png`});
 const wide=async t=>{const o=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert(o<=0,`${n} ${t}: page is ${o}px too wide`);};
 await shot('1start');await wide('start');
 await p.tap('[data-lane=top]');
 const tapC=async id=>{if(phone&&!(await p.isVisible('#picker')))await p.tap('#t-add');await p.tap(`[data-champ="${id}"]`);};
 await p.tap('#s-bans .next');await tapC('nidalee');await tapC('syndra');
 assert.equal(await p.locator('[data-unban]').count(),2);
 const bi=await p.locator('[data-unban] i').first().boundingBox();assert(bi&&bi.width>=20&&bi.height>=20,n+' banned portrait is not visible');
 if(phone){const g=await p.evaluate(()=>document.querySelector('#grid').getBoundingClientRect().top+scrollY);console.log(n,'grid starts at',Math.round(g),'of',h);}
 await p.tap('.seg [data-to=enemy]').catch(async()=>{await p.tap('#t-add');await p.tap('.seg [data-to=enemy]')});
 await p.fill('#find','orn');await p.tap('[data-champ=ornn]');assert.equal(await p.inputValue('#find'),'');
 for(const c of['rammus','orianna','jinx'])await tapC(c);await shot('2adding');await wide('adding');
 await tapC('leona');
 assert.equal(await p.locator('#s-enemy [data-open]').count(),5);
 assert.equal(await p.getAttribute('.seg [data-to=ally]','aria-pressed'),'true',n+' moves on to ally');
 await tapC('jhin');await tapC('thresh');
 await p.tap('#t-pick');await p.waitForSelector('#main .row');await shot('3picks');await wide('picks');
 await p.tap('#main .row >> nth=0');await shot('4detail');await wide('detail');
 if(await p.isVisible('[data-close]'))await p.tap('[data-close]');
 // choose Yone through his detail panel
 if(phone)await p.tap('#t-add');await p.tap('.seg [data-to=enemy]');
 await p.tap('#s-enemy [data-open=ornn]');assert((await p.textContent('#detail')).includes('Lane'));
 await p.tap('#detail [data-setlane=support]');assert.match(await p.textContent('#s-enemy [data-open=ornn]'),/Support/);
 if(await p.isVisible('[data-close]'))await p.tap('[data-close]');
 await p.tap('#t-pick');const first=await p.getAttribute('#main .row >> nth=0','data-open');await p.tap('#main .row >> nth=0');await p.tap('[data-me]');
 assert.match(await p.textContent('#main'),/Runes for/);assert(await p.locator('#s-ally .me [class=ci], #s-ally .me i').count());await shot('5runes');await wide('runes');
 // notes
 await p.tap('#t-note');await p.tap('[data-note]');await p.selectOption('#nf-c',first);await p.selectOption('#nf-v','ornn');await p.selectOption('#nf-m','avoid');await p.fill('#nf-x','<img src=x onerror=window.bad=1> back off at 3');await shot('6note');await p.tap('#nf .main');
 await p.waitForFunction(()=>Object.keys(window.__db).some(k=>k.startsWith('notes/')));await p.waitForFunction(()=>/Saved to your account/.test(document.querySelector('#main').textContent));
 assert(!(await p.evaluate(()=>window.bad)),'note text must not run as HTML');
 await p.tap('#t-rune');assert.match(await p.textContent('#main'),/Your notes for this draft/);
 await p.tap('#undo');const me=await p.evaluate(()=>JSON.parse(localStorage.draft).me);assert.equal(me,null);
 await p.tap('#t-pick');const again=await p.evaluate(()=>[...document.querySelectorAll('#main .row')].map(x=>x.dataset.open));assert(again[0]!==first,'avoid note lowers the pick');
 // reload keeps the draft
 await p.reload();await p.waitForSelector('#s-enemy [data-open]');assert.equal(await p.locator('#s-enemy [data-open]').count(),5);
 const smallT=await p.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>b.offsetParent&&(b.offsetHeight<43||b.offsetWidth<24)).map(b=>b.id||b.className||b.outerHTML.slice(0,60)));
 await p.tap('#new');assert.equal(await p.locator('#s-enemy [data-open]').count(),0);
 console.log(n,'ok',errs.length?errs:'no errors',smallT.length?'small targets '+[...new Set(smallT)]:'');
 await cx.close();}));
await b.close();srv.close();})().catch(e=>{console.error('FAIL',e.message);process.exit(1)});
