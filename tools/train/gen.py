import sys,os,glob,random,json,numpy as np
from PIL import Image,ImageDraw,ImageFont
from skimage.morphology import skeletonize
from wordfreq import top_n_list,word_frequency
H,W,XH,BASE=40,256,12,27
CH=" abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZäöüßÄÖÜ0123456789.,!?:;-()'\"/+=&%"
IDX={c:i+1 for i,c in enumerate(CH)}
VAL={'homemade-apple','reenie-beanie','indie-flower','nothing-you-could-do','cedarville-cursive','schoolbell','gochi-hand','mansalva','kristi','bad-script','playwrite-de-grund','shadows-into-light'}
def words():
    out=[]
    for l in ('de','en'):
        for w in top_n_list(l,30000):
            if all(c in IDX for c in w) and 1<=len(w)<=14: out.append((w,word_frequency(w,l)**0.35,l))
    p=np.array([x[1] for x in out]); return [x[0] for x in out],[x[2] for x in out],p/p.sum()
class Font:
    def __init__(s,path):
        s.name=os.path.basename(path)[:-5]; big=ImageFont.truetype(path,200)
        def hh(c): b=big.getbbox(c,anchor='ls'); return -b[1]
        xh=np.median([hh(c) for c in 'xzuvn']); s.ok=xh>10 and hh('H')/xh>1.18 and hh('b')/xh>1.18
        if not s.ok: return
        s.f=ImageFont.truetype(path,max(8,200*2*XH/xh)); s.k=200*2*XH/xh
        s.has={c for c in CH if s._real(big,c)}
        s.ok=all(c in s.has for c in 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ')
        if s.ok: s.slant=s._slant()
    def _real(s,big,c):
        if c==' ': return True
        a=big.getmask(c); b=big.getmask('\uffff'); return a.size!=b.size or bytes(a)!=bytes(b)
    def skel(s,t):
        w=int(s.f.getlength(t))+80; im=Image.new('L',(w,120),0); ImageDraw.Draw(im).text((40,72),t,font=s.f,fill=255,anchor='ls')
        y,x=np.nonzero(skeletonize(np.asarray(im)>110)); return x-40.0,y-72.0
    def _slant(s):
        x,y=s.skel('Halbfinale Tidnum hinpflh'); best=(0,0)
        for a in np.arange(-.3,1.01,.05):
            h=np.histogram(x+a*y,bins=np.arange(-80,900,2))[0]; v=(h.astype(float)**2).sum()
            if v>best[0]: best=(v,a)
        return best[1]
def text(rnd,WL,LA,P,npr,has):
    n=rnd.choice([1,1,2,2,3,4]); out=[]
    for _ in range(n):
        r=rnd.random()
        if r<.72:
            i=npr.choice(len(WL),p=P); w=WL[i]; q=rnd.random()
            if q<(.45 if LA[i]=='de' else .2): w=w[:1].upper()+w[1:]
            elif q>.96 and 'ß' not in w: w=w.upper()
        elif r<.84: w=''.join(rnd.choice('0123456789') for _ in range(rnd.randint(1,4)))
        elif r<.95:
            w=''.join(rnd.choice('abcdefghijklmnopqrstuvwxyzäöüßjqxyvpkz') for _ in range(rnd.randint(2,7)))
            if rnd.random()<.6: w=rnd.choice('ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜXYQCJV')+w
        else: w=''.join(rnd.choice(CH[1:]) for _ in range(rnd.randint(1,4)))
        q=rnd.random()
        if q<.2: w+=rnd.choice('.,,..!?:;')
        elif q<.23: w='('+w+')'
        elif q<.25: w='"'+w+'"'
        elif q<.28: w+=rnd.choice(['-','/','+','=','&','%',"'"])+rnd.choice(['','a','b','2'])
        out.append(w)
    t=' '.join(out)[:22].strip()
    return ''.join(c if c in has else {'ä':'a','ö':'o','ü':'u','Ä':'A','Ö':'O','Ü':'U','ß':'s'}.get(c,'a') for c in t)
def sample(F,rnd,npr,WL,LA,P):
    f=rnd.choice(F); t=text(rnd,WL,LA,P,npr,f.has)
    x,y=f.skel(t)
    if len(x)<4: return None
    # Buchstaben etwas auseinander oder zusammen: zusätzliche Wort- und Zeichenabstände
    cut=np.array([f.f.getlength(t[:i]) for i in range(len(t)+1)])
    cx,cy=cut.copy(),np.full(len(cut),-XH*1.0)
    sl=f.slant+npr.normal(0,.13); rot=npr.normal(0,.018); sx=np.exp(npr.normal(0,.13)); sy=np.exp(npr.normal(0,.11)); g=np.exp(npr.normal(0,.07))
    ph=npr.uniform(0,6.28,8); am=npr.uniform(0,1,8); L=npr.uniform(25,110,8); wob=rnd.choice([.3,1,1,1.8])
    def warp(x,y):
        x=x+f.slant*y; x,y=x*sx*g,y*sy*g
        dx=wob*(am[0]*1.7*np.sin(x/L[0]*6.28+ph[0])+am[1]*1.3*np.sin(y/L[1]*6.28+x/90+ph[1])+am[2]*.8*np.sin((x+y)/L[2]*12+ph[2]))
        dy=wob*(am[3]*1.6*np.sin(x/L[3]*6.28+ph[3])+am[4]*1.0*np.sin(x/L[4]*12+y/60+ph[4])+am[5]*2.0*np.sin(x/(L[5]*4)*6.28+ph[5]))
        x,y=x+dx,y+dy
        x=x-(sl-f.slant)*y; return x/2,y/2+rot*x/2
    X,Y=warp(x,y); CX,_=warp(cx,cy)
    lo,hi=X.min(),X.max()
    if hi-lo>W-8: return None
    ox=4-lo+npr.uniform(0,min(6,W-8-(hi-lo))); oy=BASE+npr.normal(0,1.6)
    X,Y,CX=X+ox,Y+oy,CX+ox
    im=np.zeros((H+2,W+2),np.float32); xi=np.floor(X).astype(int); yi=np.floor(Y).astype(int); fx,fy=X-xi,Y-yi
    ok=(xi>=0)&(xi<W)&(yi>=0)&(yi<H); xi,yi,fx,fy=xi[ok],yi[ok],fx[ok],fy[ok]
    if ok.sum()<4: return None
    for dx,dy,w in ((0,0,(1-fx)*(1-fy)),(1,0,fx*(1-fy)),(0,1,(1-fx)*fy),(1,1,fx*fy)): np.add.at(im,(yi+dy,xi+dx),w)
    k=npr.uniform(.12,.5); im=np.minimum(im,1.2); p=np.pad(im,1)
    im=np.minimum(1,im+k*np.maximum.reduce([p[1:-1,:-2],p[1:-1,2:],p[:-2,1:-1],p[2:,1:-1]]))
    return (im[:H,:W]*255).astype(np.uint8),t,CX
def fonts(val): 
    F=[Font(p) for p in sorted(glob.glob('fonts/*.woff')) if (os.path.basename(p)[:-5] in VAL)==val]; return [f for f in F if f.ok]
def shard(seed,n,val=False):
    rnd=random.Random(seed); npr=np.random.default_rng(seed); F=fonts(val); WL,LA,P=words()
    X=np.zeros((n,H,W),np.uint8); Y=np.zeros((n,24),np.uint8); C=np.zeros((n,W//2),np.uint8); i=0
    while i<n:
        s=sample(F,rnd,npr,WL,LA,P)
        if s is None: continue
        im,t,cx=s; X[i]=im; Y[i,:len(t)]=[IDX[c] for c in t]
        for c in cx[1:-1]:
            q=int(c/2)
            for d,v in ((0,2),(-1,1),(1,1)):
                if 0<=q+d<W//2: C[i,q+d]=max(C[i,q+d],v)
        i+=1
    os.makedirs('sh',exist_ok=True); np.savez('sh/%s%05d.npz'%('v' if val else 't',seed),X=X,Y=Y,C=C)
if __name__=='__main__':
    shard(int(sys.argv[1]),int(sys.argv[2]),len(sys.argv)>3)
