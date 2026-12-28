"""Pack the parsed Meta Radar data (raw.json) into the small files the page loads."""
import json,re,sys,os
W=sys.argv[1]; OUT=sys.argv[2]
d=json.load(open(f'{W}/raw.json')); C=d['C']
C.setdefault('nilah',dict(id='nilah',name='Nilah',img='/champion-art/nilah/portrait.webp',lanes={},role='XẠ THỦ · ĐẤU SĨ'))
if not C['reksai'].get('role'): C['reksai']['role']='ĐẤU SĨ · SÁT THỦ'
if not C['nilah']['lanes']:
    sys.path.insert(0,os.path.dirname(__file__)); from lib import payload,after
    p=f'{W}/mr/build/nilah.html'
    if os.path.exists(p):
        b=payload(p); bl=[x for x in after(b,'"builds":') if isinstance(x,list) and x and 'variants' in x[0]]
        for x in (bl[0] if bl else []):
            C['nilah']['lanes'][x['lane']]=dict(m=x['matchups'],d=x['date'],v=[dict(l=v['label'],t=v['team'],e=v['enemy'],r=v['runes'],p=v['spells']) for v in x['variants']])
            for q in after(b,'"runes":'):
                if isinstance(q,dict): d['runes'].update(q)
ROLE={'ĐỠ ĐÒN':'tank','ĐẤU SĨ':'fighter','SÁT THỦ':'assassin','PHÁP SƯ':'mage','XẠ THỦ':'marksman','HỖ TRỢ':'support'}
# Hand-written traits, used to read a team and match it to a rune set's conditions.
T=dict(
ap='ahri akali amumu annie aurelion-sol aurora brand chogath diana ekko evelynn fiddlesticks fizz galio gragas gwen heimerdinger hwei janna karma kassadin katarina kayle kennen lillia lissandra lulu lux malphite maokai mel milio mordekaiser morgana nami nidalee norra nunu-and-willump orianna rumble ryze seraphine singed sona soraka swain sylas syndra taliyah teemo twisted-fate veigar velkoz vex viktor vladimir yuumi ziggs zilean zoe zyra',
heal='aatrox alistar ambessa bard chogath darius dr-mundo fiddlesticks fiora gwen hecarim irelia janna kayn master-yi maokai milio nami nasus nidalee nilah nunu-and-willump olaf rakan renekton samira senna seraphine sona soraka swain sylas tryndamere viego vladimir volibear warwick yuumi',
cc='ahri alistar amumu annie ashe bard blitzcrank braum chogath fiddlesticks galio gnar gragas hecarim heimerdinger hwei irelia janna jarvan-iv kennen ksante leona lillia lissandra lulu lux malphite maokai morgana nami nautilus nunu-and-willump ornn pantheon poppy rakan rammus rell seraphine sett singed sion skarner swain sylas syndra taliyah thresh twisted-fate urgot varus veigar vex vi warwick wukong xin-zhao zoe zyra',
shield='camille janna jarvan-iv karma lulu milio mordekaiser norra orianna rakan riven seraphine sett shen sona thresh yuumi',
mobile='ahri akali akshan ambessa aurora camille corki diana ekko ezreal fiora fizz gnar graves gwen hecarim irelia jax kaisa kalista kassadin katarina kayn khazix kindred ksante lee-sin lillia lucian nidalee nilah nocturne pantheon reksai rengar riven samira smolder sylas talon tristana tryndamere vayne viego wukong yasuo yone zed zeri',
range='ashe aurelion-sol brand caitlyn corki ezreal heimerdinger hwei jayce jhin jinx karma kogmaw lux mel nidalee orianna senna seraphine smolder sona syndra taliyah teemo twisted-fate varus veigar velkoz viktor zeri ziggs zilean zoe zyra',
shred='brand camille darius fiora gwen jax kaisa kayle kogmaw lillia master-yi mordekaiser nasus sett vayne velkoz viego',
antiad='amumu jax malphite nasus poppy rammus sett shen singed teemo tryndamere volibear',
antiap='dr-mundo galio kassadin nocturne ornn',
engage='alistar amumu blitzcrank camille diana fiddlesticks galio gnar gragas hecarim jarvan-iv kennen ksante leona malphite maokai nautilus nunu-and-willump ornn pantheon rakan rammus rell sion skarner thresh vi volibear wukong xin-zhao')
tags={i:set() for i in C}
for t,s in T.items():
    for i in s.split():
        assert i in C,(t,i); tags[i].add(t)
for i,c in C.items():
    for r in c['role'].split(' · '): tags[i].add(ROLE[r])
    if 'ap' not in tags[i]: tags[i].add('ad')
ids=sorted(C,key=lambda i:C[i]['name']); runes=sorted(d['runes']); spells=sorted(d['spells'])
def one(v): return json.dumps(v,ensure_ascii=False,separators=(',',':'))
rows=[]
for n,i in enumerate(ids):
    c=C[i]; rows.append(one(dict(id=i,name=c['name'],img=n,tags=sorted(tags[i]),lanes=c['lanes'])))
open(f'{OUT}/champions.json','w').write('[\n'+',\n'.join(rows)+'\n]\n')
rr=[]
for n,i in enumerate(runes+spells):
    r=d['runes'].get(i) or d['spells'][i]; k=r.get('rune') or {}
    rr.append(one(dict(id=i,name=r['name'],img=n,kind='spell' if i in d['spells'] else 'keystone' if k.get('keystone') else 'rune',tagline=k.get('tagline') or '',text=' '.join(((e['name']+': ') if e.get('name') else '')+e['text'] for e in r.get('effects',[])))))
open(f'{OUT}/runes.json','w').write('[\n'+',\n'.join(rr)+'\n]\n')
try:
    from PIL import Image
    def sheet(srcs,cols,px,out,mode):
        im=Image.new(mode,(cols*px,-(-len(srcs)//cols)*px),(0,0,0,0) if mode=='RGBA' else (30,28,34))
        for n,s in enumerate(srcs):
            a=Image.open(f'{W}/img/'+(s[1:].replace('/','_') if s.startswith('/champion-art/') else os.path.basename(s))).convert('RGBA'); w,h=a.size; m=min(w,h)
            a=a.crop(((w-m)//2,(h-m)//2,(w+m)//2,(h+m)//2)).resize((px,px),Image.LANCZOS); im.paste(a,((n%cols)*px,(n//cols)*px),a)
        im.save(out,quality=78,method=6)
    if len(sys.argv)>3:
        sheet([C[i]['img'] for i in ids],12,96,f'{OUT}/champions.webp','RGB')
        sheet([(d['runes'].get(i) or d['spells'][i])['icon'] for i in runes+spells],8,80,f'{OUT}/runes.webp','RGBA')
except ImportError: print('no PIL')
print(len(ids),'champions',len(runes),'runes',len(spells),'spells',{f:os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)})
