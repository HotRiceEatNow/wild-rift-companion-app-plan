// Checks the live reading logic. Usage: node tools/live-test.js
const fs=require('fs'),assert=require('assert'),dir=__dirname+'/../site/',j=f=>JSON.parse(fs.readFileSync(dir+f));
for(const f of ['engine.js','live.js'])(0,eval)(fs.readFileSync(dir+f,'utf8'));
const champs=j('champions.json'),runes=j('runes.json'),pc=fs.existsSync(dir+'counters.json')?j('counters.json'):[];
let t=1e6; const col=(...a)=>a.map((id,i)=>({id,y:.1+i*.15})), see=(l,r,n=1,step=700)=>{let o;for(let i=0;i<n;i++){t+=step;o=Live.see({left:col(...l),right:col(...r)},t);}return o;};
const page=(o={})=>({lane:'top',poolOnly:false,notes:[],pool:[],S:{enemy:[],ally:[],bans:[],me:null},...o}), ids=a=>a.map(x=>x.id);
Live.setup(champs,runes,pc);
assert.equal(Live.card().mode,'wait'); assert.equal(Live.card().items.length,5);
// one look isn't enough, two are
assert.deepEqual(see([],['aatrox']).draft.enemy,[]); let o=see([],['aatrox']); assert.deepEqual(ids(o.draft.enemy),['aatrox']); assert(o.changed); assert.equal(o.card.title,'Counters to Aatrox'); assert.equal(o.card.items.length,5);
// a single wrong read never shows
see([],['aatrox','zed']); assert.deepEqual(ids(see([],['aatrox'],3).draft.enemy),['aatrox']);
// an enemy swaps champion
see([],['aatrox','ahri'],2); assert.deepEqual(ids(see([],['aatrox','zed'],5).draft.enemy),['aatrox','zed']);
// team gaps and my own pick
o=see(['jinx','thresh'],['aatrox','zed'],2); assert.match(o.card.note,/Team needs /); assert.equal(o.draft.me,null); assert(o.card.items.some(x=>x.tag));
o=see(['jinx','thresh','singed'],['aatrox','zed'],2); assert.equal(o.draft.me,'singed'); if(pc.length) assert.match(o.card.note,/Your Singed wins 5\d% into Aatrox/);
// hidden for a moment (another screen): nothing is lost
o=see([],[],10); assert.equal(o.draft.enemy.length,2);
// all ten known: runes
o=see(['jinx','thresh','singed','vi','ahri'],['aatrox','zed','lee-sin','caitlyn','leona'],2); assert(o.over); assert.equal(o.card.mode,'runes'); assert.equal(o.card.items.length,5); assert.match(o.card.title,/Singed/);
// the in-game scoreboard shows the same ten and changes nothing, even mid-game and swapped around
see([],[],300); o=see(['aatrox','zed','lee-sin','caitlyn','leona'],['jinx','thresh','singed','vi','ahri'],6); assert(!o.changed); assert.equal(o.draft.me,'singed');
// next game starts clean
see([],[],60); o=see(['garen'],['darius'],2); assert.deepEqual(ids(o.draft.enemy),['darius']); assert(!o.over); assert.equal(o.draft.me,'garen');
// changes made by hand win: remove a wrong one, add a missing one, move a lane
Live.reset(); see([],['aatrox','zed'],2); o=Live.edit(page({user:true,S:{enemy:[{id:'zed',lane:'top'},{id:'lux'}],ally:[],bans:['teemo'],me:null}})); assert.deepEqual(ids(o.draft.enemy),['zed','lux']); assert.equal(o.card.title,'Counters to Zed');
o=see([],['aatrox','zed'],3); assert.deepEqual(ids(o.draft.enemy),['zed','lux']); o=see([],['aatrox','zed','lux'],3); assert.deepEqual(ids(o.draft.enemy),['zed','lux']); assert.deepEqual(o.draft.bans,['teemo']);
// "New draft" by hand clears what is still on screen
o=Live.edit(page({user:true})); assert.equal(o.card.mode,'wait'); assert.equal(see([],['aatrox','zed'],3).draft.enemy.length,0);
// teams on the other side
Live.flip(true); assert.deepEqual(ids(see(['aatrox'],['jinx'],2).draft.enemy),['aatrox']); Live.flip(false);
// every lane, every champion as opponent gives a card without errors
for(const lane of Draft.LANES){Live.edit(page({lane}));for(const c of champs){Live.reset();const k=see([],[c.id],2).card;assert(k.items.length>=1&&k.items.length<=5,c.id+lane);for(const x of k.items)assert(x.name&&!/undefined|NaN/.test(JSON.stringify(x)));}}
// every team label the engine can give has a short form that fits the floating window
const long=[...fs.readFileSync(dir+'engine.js','utf8').matchAll(/\b(?:add|foe)\([\d.]+(?: \* sure)?, (?:'[^']*'|`[^`]*`), '([^']*)', id =>/g)].map(m=>m[1]),src=fs.readFileSync(dir+'live.js','utf8');
assert.equal(long.length,10);for(const l of long){const m=src.split(`'${l}': '`)[1]?.split("'")[0];assert(m,`no short label for ${l}`);assert(m.length<=13,m);}
console.log('live reading checks passed',pc.length?'':'(without counters.json)');
