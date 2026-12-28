from lib import *
import glob,os,collections,html
b=payload('mr/tier.html')
entries=max(after(b,'"entries":'),key=len); champs=max(after(b,'"champions":'),key=len)
m=re.search(r'"entries":',b); print('tier meta:',re.sub(r'\s+',' ',b[m.start()-500:m.start()])[-420:])
C={c['id']:dict(id=c['id'],name=c['name'],img=c['portrait'],lanes={}) for c in champs}
for e in entries: C[e['championId']]['lanes'].setdefault(e['lane'],{})['s']=[e['rank'],e['tier'],e['win'],e['pick'],e['ban']]
runes={};spells={};nob=[];dates=collections.Counter();mis=collections.Counter()
for f in sorted(glob.glob('mr/build/*.html')):
    cid=os.path.basename(f)[:-5]; p=payload(f); s=open(f,encoding='utf8').read()
    bl=after(p,'"builds":'); bl=[x for x in bl if isinstance(x,list) and x and 'variants' in x[0]]
    if cid not in C: mis['page not in tier list '+cid]+=1; continue
    r=re.search(r'Vai trò</[^>]+>\s*(?:<[^>]+>\s*)*([^<]+)',s); C[cid]['role']=html.unescape(r.group(1)).strip() if r else None
    if not bl: nob.append(cid); continue
    for d in after(p,'"runes":'):
        if isinstance(d,dict): runes.update(d)
    for d in after(p,'"spells":'):
        if isinstance(d,dict): spells.update(d)
    for x in bl[0]:
        L=C[cid]['lanes'].setdefault(x['lane'],{}); dates[(x['date'],x['patch'])]+=1
        L['d']=x['date']; L['m']=x['matchups']; L['v']=[dict(l=v['label'],t=v['team'],e=v['enemy'],r=v['runes'],p=v['spells']) for v in x['variants']]
json.dump(dict(C=C,runes=runes,spells=spells),open('raw.json','w'),ensure_ascii=False)
print('champs',len(C),'lanes',collections.Counter(l for c in C.values() for l in c['lanes']))
print('no builds',nob,'| no page',[c for c in C if not os.path.exists(f'mr/build/{c}.html')],'|',dict(mis))
print('runes',len(runes),'spells',{k:v['name'] for k,v in spells.items()})
print('stats w/o runes',sum('s' in l and 'v' not in l for c in C.values() for l in c['lanes'].values()),'runes w/o stats',sum('v' in l and 's' not in l for c in C.values() for l in c['lanes'].values()))
print('roles',collections.Counter(c.get('role') for c in C.values()))
print('dates',dates.most_common(8))
print('variants/lane',collections.Counter(len(l['v']) for c in C.values() for l in c['lanes'].values() if 'v' in l),'runes/variant',collections.Counter(len(v['r']) for c in C.values() for l in c['lanes'].values() for v in l.get('v',[])))
print('unknown runes',{r for c in C.values() for l in c['lanes'].values() for v in l.get('v',[]) for r in v['r'] if r not in runes},'unknown matchup ids',{i for c in C.values() for l in c['lanes'].values() for k in (l.get('m') or {}).values() for i in k if i not in C})
print('matchup sizes',collections.Counter((len(l['m']['strong']),len(l['m']['weak']),len(l['m']['synergy'])) for c in C.values() for l in c['lanes'].values() if l.get('m')).most_common(6))
