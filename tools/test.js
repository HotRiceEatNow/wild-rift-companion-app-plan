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
  [...D.picks(s,50).list,...D.bans(s,50)].forEach(r=>assert(!no.has(r.id))); }
// PC counters
const file=dir+'/counters.json', pc=fs.existsSync(file);
if(pc){ D.loadCounters(JSON.parse(fs.readFileSync(file)));
  const e=D.edge('fiora','aatrox','top'), f=D.edge('aatrox','fiora','top'); assert(e.v>0&&Math.abs(e.v+f.v)<1e-9);
  const p=D.picks(S({enemy:en('aatrox')})); assert.equal(p.opp,'aatrox'); assert(p.list.length>=4&&p.list.length<=5); assert(p.list.every(r=>/ounter/.test(r.why[0].t)),'every pick into Aatrox is a counter');
  // overall win rate must not matter: change it and nothing moves
  const bak=JSON.stringify(list), order=()=>D.picks(S({enemy:en('aatrox','lee-sin'),ally:en('jinx','thresh')})).list.map(r=>r.id+r.score.toFixed(6)).join();
  const before=order(); for(const c of list)for(const l of Object.values(c.lanes))if(l.s)l.s[2]=40+Math.random()*20; assert.equal(order(),before,'win rate must not change picks'); JSON.parse(bak).forEach((c,i)=>list[i].lanes=c.lanes);
  // the team's gaps are found, and they reorder counters without replacing them
  const need=o=>D.teamRead(S(o)).needs.map(x=>x.label); assert(need({ally:en('jinx','yasuo')}).includes('a tank')); assert(!need({ally:en('ornn','jinx')}).includes('a tank')); assert(need({ally:en('jinx','zed','lee-sin')}).includes('magic damage')); assert.deepEqual(need({}),[]);
  // every lane champion gets something to pick
  for(const c of list)for(const l of D.lanesOf(c.id)){const r=D.picks(S({lane:l,enemy:[{id:c.id,lane:l}]})).list; assert(r.length>=4&&r.length<=5,c.id+' '+l+' '+r.length); assert(!r.some(x=>x.id===c.id));}
} else console.log('counters.json missing: run python3 tools/counters.py. PC counter checks skipped.');
// notes and pool
const rank=(o,id)=>D.picks(S(o),200).list.findIndex(r=>r.id===id), top=D.picks(S({enemy:en('darius')})).list[0].id;
assert(rank({enemy:en('darius'),notes:[{champ:top,vs:'darius',mark:'avoid'}]},top)!==0);
assert.equal(rank({enemy:en('fiora'),notes:[{champ:'garen',vs:'darius',mark:'good'}]},'garen'),rank({enemy:en('fiora')},'garen'));
assert.equal(D.picks(S({enemy:en('darius'),notes:[{champ:'garen',vs:'darius',mark:'good'}]})).list.some(r=>r.id==='garen'),true);
assert.equal(D.bans(S({notes:[{champ:'teemo',mark:'ban'}]}),1)[0].id,'teemo');
assert(D.picks(S({poolOnly:true,pool:new Set(['garen','sett'])}),9).list.every(r=>['garen','sett'].includes(r.id)));
// every lane build yields rune sets
let miss=0,tot=0; for(const c of list) for(const l of D.lanesOf(c.id)){tot++; if(!D.runeSets(c.id,l,S({})).sets.length) miss++;}
console.log('all checks passed; lanes with no rune set:',miss,'of',tot);
let un=0,n=0; for(const c of list) for(const l of Object.values(c.lanes)) for(const v of l.v||[]){n++; if(!D.traits(v.e).length){un++; if(un<14)console.log('  unread condition:',v.e);}} console.log('conditions understood',n-un,'of',n);
const show=(t,r)=>console.log(t+'\n'+r.map(x=>`  ${x.id} ${x.score.toFixed(1)}  ${x.why.map(w=>w.t+' '+w.v.toFixed(1)).join(' | ')}`).join('\n'));
show('BANS, empty draft',D.bans(S({lane:'jungle'})));
show('BANS, pool Yasuo+Ahri mid',D.bans(S({lane:'mid',pool:new Set(['yasuo','ahri'])})));
for(const [t,o] of [['PICKS into Aatrox',{enemy:en('aatrox')}],['PICKS into Aatrox, allies Jinx Zed Lee Sin',{enemy:en('aatrox'),ally:en('jinx','zed','lee-sin')}],['PICKS mid into Yasuo, allies Ornn Vi',{lane:'mid',enemy:en('yasuo','leona'),ally:en('ornn','vi')}],['PICKS adc into Jinx',{lane:'adc',enemy:en('jinx')}],['PICKS top, no opponent yet',{ally:en('jinx','zed')}]]) show(t,D.picks(S(o)).list);
for(const e of [['ornn','rammus','malphite','caitlyn','leona'],['soraka','aatrox','dr-mundo','vladimir','warwick'],['zed','akali','khazix','jinx','lux']]){
  const r=D.runeSets('yone','top',S({enemy:en(...e)})); console.log('YONE into',e.join()); r.sets.forEach(s=>console.log('  ',s.score.toFixed(3),s.l,'|',s.e,'|',s.why.join('; ')));}
let t=process.hrtime.bigint(); for(let i=0;i<50;i++){const s=S({enemy:en('darius','lee-sin','orianna','jinx','thresh'),ally:en('garen','vi','ahri','jhin')});D.picks(s);D.bans(s);} console.log('ms per full update',Number(process.hrtime.bigint()-t)/5e7);
