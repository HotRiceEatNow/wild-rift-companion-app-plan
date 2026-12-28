const fs=require('fs'),path=require('path'),assert=require('assert');
const dir=path.join(__dirname,'..','site'); (0,eval)(fs.readFileSync(dir+'/engine.js','utf8'));
const D=globalThis.Draft, list=JSON.parse(fs.readFileSync(dir+'/champions.json')); D.load(list);
const runes=Object.fromEntries(JSON.parse(fs.readFileSync(dir+'/runes.json')).map(r=>[r.id,r]));
const S=o=>({lane:'top',enemy:[],ally:[],bans:[],me:null,notes:[],pool:new Set(),poolOnly:false,...o});
const en=(...a)=>a.map(id=>({id}));
// data
for(const c of list) for(const l of Object.values(c.lanes)) for(const v of l.v||[]){ assert.equal(v.r.length,5); assert.equal(runes[v.r[0]].kind,'keystone',c.id); v.r.slice(1).forEach(r=>assert.equal(runes[r].kind,'rune')); v.p.forEach(p=>assert.equal(runes[p].kind,'spell')); }
// lanes
const a=D.assign(en('darius','lee-sin','orianna','jinx','thresh')); assert.deepEqual(a,{darius:'top','lee-sin':'jungle',orianna:'mid',jinx:'adc',thresh:'support'});
assert.equal(D.assign([{id:'darius',lane:'jungle'},{id:'garen'}]).darius,'jungle');
// matchups are antisymmetric
for(const x of list) for(const y of list) assert.equal(D.matchup(x.id,'top',y.id,'top')+D.matchup(y.id,'top',x.id,'top'),0);
// nothing already in the draft is suggested
for(const l of D.LANES){ const s=S({lane:l,enemy:en('darius','lee-sin'),ally:en('jinx'),bans:['yasuo','ornn'],me:'garen'}); const no=D.used(s);
  for(const f of ['picks','bans']) D[f](s,50).forEach(r=>assert(!no.has(r.id))); }
// notes and pool move a champion
const g0=D.scorePick('garen',S({enemy:en('darius')})).score;
assert.equal(D.scorePick('garen',S({enemy:en('darius'),notes:[{champ:'garen',vs:'darius',mark:'good'}]})).score-g0,3);
assert.equal(D.scorePick('garen',S({enemy:en('fiora'),notes:[{champ:'garen',vs:'darius',mark:'good'}]})).score, D.scorePick('garen',S({enemy:en('fiora')})).score);
assert.equal(D.bans(S({notes:[{champ:'teemo',mark:'ban'}]}),1)[0].id,'teemo');
assert(D.picks(S({poolOnly:true,pool:new Set(['garen','sett'])}),9).every(r=>['garen','sett'].includes(r.id)));
// every lane build yields rune sets
let miss=0,tot=0; for(const c of list) for(const l of D.lanesOf(c.id)){tot++; if(!D.runeSets(c.id,l,S({})).sets.length) miss++;}
console.log('all checks passed; lanes with no rune set:',miss,'of',tot);
let un=0,n=0; for(const c of list) for(const l of Object.values(c.lanes)) for(const v of l.v||[]){n++; if(!D.traits(v.e).length){un++; if(un<14)console.log('  unread condition:',v.e);}} console.log('conditions understood',n-un,'of',n);
const show=(t,r)=>console.log(t+'\n'+r.map(x=>`  ${x.id} ${x.score.toFixed(1)}  ${x.why.map(w=>w.t+' '+w.v.toFixed(1)).join(' | ')}`).join('\n'));
show('BANS, empty draft',D.bans(S({lane:'jungle'})));
show('BANS, pool Yasuo+Ahri mid',D.bans(S({lane:'mid',pool:new Set(['yasuo','ahri'])})));
show('PICKS top vs Darius+Lee Sin',D.picks(S({enemy:en('darius','lee-sin'),ally:en('jinx','thresh')})));
for(const e of [['ornn','rammus','malphite','caitlyn','leona'],['soraka','aatrox','dr-mundo','vladimir','warwick'],['zed','akali','khazix','jinx','lux']]){
  const r=D.runeSets('yone','top',S({enemy:en(...e)})); console.log('YONE into',e.join()); r.sets.forEach(s=>console.log('  ',s.score.toFixed(3),s.l,'|',s.e,'|',s.why.join('; ')));}
let t=process.hrtime.bigint(); for(let i=0;i<50;i++){const s=S({enemy:en('darius','lee-sin','orianna','jinx','thresh'),ally:en('garen','vi','ahri','jhin')});D.picks(s);D.bans(s);} console.log('ms per full update',Number(process.hrtime.bigint()-t)/5e7);
