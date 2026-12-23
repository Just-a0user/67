import glob,time,sys,json,threading,queue,numpy as np,jax,jax.numpy as jnp,optax
from gen import CH
N=len(CH)+1
def cinit(k,sh): return jax.random.normal(k,sh)*np.sqrt(2/(np.prod(sh[:-1])))
SPEC=[('c1',(3,3,1,16),(2,2)),('c2',(3,3,16,32),(2,1)),('c3',(3,3,32,48),(2,1)),('c4',(3,3,48,64),None),('c5',(5,3,64,128),'v')]
DIL=[1,2,4,1]
def init(key):
    p,s={},{}
    for n,sh,_ in SPEC+[('d%d'%i,(1,5,128,128),None) for i in range(4)]:
        key,k=jax.random.split(key); p[n]={'w':cinit(k,sh),'g':jnp.ones(sh[-1]),'b':jnp.zeros(sh[-1])}; s[n]={'m':jnp.zeros(sh[-1]),'v':jnp.ones(sh[-1])}
    key,k=jax.random.split(key); p['o']={'w':jax.random.normal(k,(128,N+1))*.05,'b':jnp.zeros(N+1).at[0].set(1.)}
    return p,s
def bn(p,s,x,tr):
    if tr:
        m=x.mean((0,1,2)); v=x.var((0,1,2)); ns={'m':.97*s['m']+.03*m,'v':.97*s['v']+.03*v}
    else: m,v,ns=s['m'],s['v'],s
    return (x-m)/jnp.sqrt(v+1e-4)*p['g']+p['b'],ns
def conv(x,w,pad,d=1): return jax.lax.conv_general_dilated(x,w,(1,1),pad,rhs_dilation=(1,d),dimension_numbers=('NHWC','HWIO','NHWC'))
def net(p,s,x,tr,key=None):
    ns={}
    for n,sh,pool in SPEC:
        x=conv(x,p[n]['w'],((0,0),(1,1)) if pool=='v' else 'SAME'); x,ns[n]=bn(p[n],s[n],x,tr); x=jax.nn.relu(x)
        if pool and pool!='v': x=jax.lax.reduce_window(x,-jnp.inf,jax.lax.max,(1,)+pool+(1,),(1,)+pool+(1,),'VALID')
    for i,d in enumerate(DIL):
        n='d%d'%i; y=conv(x,p[n]['w'],'SAME',d); y,ns[n]=bn(p[n],s[n],y,tr); y=jax.nn.relu(y)
        if tr: key,k=jax.random.split(key); y=y*jax.random.bernoulli(k,.9,(y.shape[0],1,1,y.shape[3]))/.9
        x=x+y
    o=x[:,0]@p['o']['w']+p['o']['b']; return o,ns
def loss(p,s,x,y,c,key):
    o,ns=net(p,s,x,True,key); L=o[...,:N]; ypad=(y==0).astype(jnp.float32)
    ctc=optax.ctc_loss(L,jnp.zeros(L.shape[:2]),y,ypad); ctc=(ctc/jnp.maximum(1,(y>0).sum(1))).mean()
    t=c/2.; q=o[...,N]; w=1+3*(c==2); bce=(w*(jnp.maximum(q,0)-q*t+jnp.log1p(jnp.exp(-jnp.abs(q))))).mean()
    return ctc+.7*bce,(ns,ctc,bce)
def decode(L):
    a=L.argmax(-1); out=[]
    for r in a:
        t='';pv=0
        for k in r:
            if k!=pv and k: t+=CH[k-1]
            pv=k
        out.append(t)
    return out
def lev(a,b):
    d=list(range(len(b)+1))
    for i,x in enumerate(a):
        e=[i+1]
        for j,y in enumerate(b): e.append(min(d[j]+(x!=y),d[j+1]+1,e[-1]+1))
        d=e
    return d[-1]
if __name__=='__main__':
    steps=int(sys.argv[1]); B=64; t0=time.time()
    D=[np.load(f) for f in sorted(glob.glob('sh/t*.npz'))]; X=np.concatenate([d['X'] for d in D]); Y=np.concatenate([d['Y'] for d in D]).astype(np.int32); C=np.concatenate([d['C'] for d in D]); del D
    V=np.load('sh/v00001.npz'); VX,VY=V['X'][:512],V['Y'][:512]; VT=[''.join(CH[k-1] for k in y if k) for y in VY]
    p,s=init(jax.random.PRNGKey(0)); print(len(X),'Beispiele',sum(a.size for a in jax.tree.leaves(p)),'Gewichte',flush=True)
    sched=optax.warmup_cosine_decay_schedule(1e-4,2.5e-3,300,steps,2e-5); tx=optax.chain(optax.clip_by_global_norm(1.),optax.adamw(sched,weight_decay=1e-2)); st=tx.init(p)
    @jax.jit
    def step(p,s,st,x,y,c,key):
        (l,(ns,a,b)),g=jax.value_and_grad(loss,has_aux=True)(p,s,x[...,None]/255.,y,c,key); u,st=tx.update(g,st,p); return optax.apply_updates(p,u),ns,st,a,b
    ev=jax.jit(lambda p,s,x: net(p,s,x[...,None]/255.,False)[0]); rng=np.random.default_rng(0); key=jax.random.PRNGKey(1); A=B_=0
    for i in range(1,steps+1):
        k=rng.integers(0,len(X),B); x=X[k].astype(np.float32); key,q=jax.random.split(key)
        p,s,st,a,b=step(p,s,st,x,Y[k],C[k].astype(np.float32),q); A+=float(a); B_+=float(b)
        if i in (20,100) or i%250==0:
            n=250 if i%250==0 else i; T=[]
            for j in range(0,512,128): T+=decode(np.asarray(ev(p,s,VX[j:j+128].astype(np.float32)))[...,:N])
            e=sum(lev(a,b) for a,b in zip(T,VT))/sum(map(len,VT)); print(i,round(time.time()-t0),'s ctc %.3f cut %.3f cer %.3f'%(A/n,B_/n,e),T[:3],flush=True); A=B_=0
            import pickle; pickle.dump(jax.tree.map(np.asarray,(p,s)),open('model.pkl','wb'))
