# Netz als kompakte Datei: 8-Bit-Gewichte, Normalisierung schon eingerechnet
import pickle,json,struct,sys,numpy as np
from gen import CH,H,XH,BASE
p,s=pickle.load(open('model.pkl','rb')); L=[]; body=b''
def pad(b): return b+b'\0'*(-len(b)%4)
for n in ['c1','c2','c3','c4','c5','d0','d1','d2','d3','o']:
    w=np.array(p[n]['w'],np.float64); b=np.array(p[n]['b'],np.float64)
    if n!='o':
        k=np.array(p[n]['g'])/np.sqrt(np.array(s[n]['v'])+1e-4); b=b-np.array(s[n]['m'])*k; w=w*k
    if n=='o': w=w.reshape(1,1,*w.shape)
    sc=np.maximum(np.abs(w).reshape(-1,w.shape[-1]).max(0),1e-9)/127; q=np.round(w/sc).astype(np.int8)
    L.append({'name':n,'shape':list(w.shape)}); body+=sc.astype('<f4').tobytes()+b.astype('<f4').tobytes()+pad(q.tobytes())
h=json.dumps({'chars':CH,'H':H,'XH':XH,'BASE':BASE,'layers':L},ensure_ascii=False).encode()
out=struct.pack('<I',len(h))+pad(b'\0\0\0\0'+h)[4:]; open(sys.argv[1],'wb').write(out+body); print(len(out+body))
