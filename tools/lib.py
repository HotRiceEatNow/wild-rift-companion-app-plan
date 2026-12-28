import re,json
def payload(path):
    s=open(path,encoding='utf8').read()
    parts=re.findall(r'self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)</script>',s)
    return ''.join(json.loads(p) for p in parts)
dec=json.JSONDecoder()
def after(b,key,start=0):
    out=[]
    for m in re.finditer(re.escape(key),b[start:]):
        try: out.append(dec.raw_decode(b,start+m.end())[0])
        except Exception as e: pass
    return out
