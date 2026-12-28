"""Collect PC lane counters from OP.GG's own MCP data server and write counters.json.

Usage: python3 tools/counters.py [output folder]   (default: site)
OP.GG's terms forbid scraping its website and republishing its content, so this uses only the
data server it provides for tools, and counters.json stays out of the public repository.
Each call returns three counters, so several rank brackets are combined to get enough of them.
"""
import json,re,sys,os,time,urllib.request,collections
from concurrent.futures import ThreadPoolExecutor
HERE=os.path.dirname(os.path.abspath(__file__)); SITE=os.path.join(HERE,'..','site'); OUT=sys.argv[1] if len(sys.argv)>1 else SITE
URL='https://mcp-api.op.gg/mcp'; TIERS=['all','gold_plus','platinum_plus','emerald_plus','diamond_plus']
FIELDS=['data.weak_counters[].{champion_name,play,win}','data.strong_counters[].{champion_name,play,win}','data.summary.positions[].name','data.summary.positions[].counters[].{champion_name,play,win}']
champs=json.load(open(f'{SITE}/champions.json')); plain=lambda s:re.sub('[^a-z]','',s.lower()); byname={plain(c['name']):c['id'] for c in champs}
def call(tool,args):
    body=json.dumps(dict(jsonrpc='2.0',id=1,method='tools/call',params=dict(name=tool,arguments=args))).encode()
    q=urllib.request.Request(URL,body,{'content-type':'application/json','accept':'application/json, text/event-stream','user-agent':'draft-helper/1.0'})
    for n in range(3):
        try: d=json.loads(re.search(r'\{.*\}',urllib.request.urlopen(q,timeout=25).read().decode(),re.S).group(0)); break
        except Exception as e:
            if n==2: return 'ERR '+str(e)[:120]
            time.sleep(2*(n+1))
    if 'result' not in d or d['result'].get('isError'): return 'ERR '+json.dumps(d.get('error') or d.get('result'))[:160]
    return d['result']['content'][0]['text']
def key(name): return re.sub('_+','_',re.sub('[^A-Z]+','_',re.sub("['.]",'',name.upper()))).strip('_')
ODD={'nunu-and-willump':'NUNU'}
def job(a):
    c,lane,tier=a; return a,call('lol_get_champion_analysis',dict(game_mode='ranked',champion=ODD.get(c['id'],key(c['name'])),position=lane,tier=tier,desired_output_fields=FIELDS))
ITEM=r'"((?:[^"\\]|\\.)*)",(\d+),(\d+)'
def parse(t,lane):
    got=[]
    for kind in ('WeakCounter','StrongCounter'): got+=[(n,int(p),int(w)) for n,p,w in re.findall(rf'\b{kind}\({ITEM}',t)]
    m=re.search(rf'Position\("{lane.upper()}",\[(.*?)\]\)',t)
    if m: got+=[(n,int(p),int(w)) for n,p,w in re.findall(rf'\bCounter\({ITEM}',m.group(1))]
    return got
if __name__=='__main__':
    first=[(c,(sorted(c['lanes'],key=lambda l:-(c['lanes'][l].get('s') or [0]*4)[3]) or ['top'])[0],'all') for c in champs]
    with ThreadPoolExecutor(3) as ex: probe=list(ex.map(job,first))
    bad={a[0]['id']:t for a,t in probe if t.startswith('ERR')}; print('no PC data for:',bad)
    done={(a[0]['id'],a[1],a[2]) for a,_ in probe}
    rest=[(c,l,t) for c in champs if c['id'] not in bad for l in c['lanes'] for t in TIERS if (c['id'],l,t) not in done]
    with ThreadPoolExecutor(3) as ex: res=probe+list(ex.map(job,rest))
    err=[(a[0]['id'],a[1],a[2],t) for a,t in res if t.startswith('ERR') and a[0]['id'] not in bad]; print('calls',len(res),'failed',len(err),err[:3])
    M=collections.defaultdict(dict); unknown=collections.Counter()
    for (c,l,_),t in res:
        if t.startswith('ERR'): continue
        for n,p,w in parse(t,l):
            o=byname.get(plain(n))
            if not o: unknown[n]+=1; continue
            old=M[(c['id'],l)].get(o)
            if p>=100 and (not old or p>old[1]): M[(c['id'],l)][o]=[round(100*w/p,1),p]     # brackets overlap, so keep the largest sample
    rows=[json.dumps(dict(id=i,lane=l,m=m),separators=(',',':')) for (i,l),m in sorted(M.items()) if m]
    open(f'{OUT}/counters.json','w').write('[\n'+',\n'.join(rows)+'\n]\n')
    print(len(rows),'champion lanes,',sum(len(m) for m in M.values()),'matchups; not in Wild Rift:',[n for n,_ in unknown.most_common(12)])
