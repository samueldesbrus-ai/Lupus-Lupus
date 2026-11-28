import numpy as np, json, sys
from PIL import Image
from scipy import ndimage
OUT='/home/claude/lupus-lupus/assets/monde/'
import os; os.makedirs(OUT,exist_ok=True)
def boxes(a,dil=6,minarea=1500):
    m=a[...,3]>20
    lab,k=ndimage.label(ndimage.binary_dilation(m,iterations=dil))
    bs=[]
    for i,s in enumerate(ndimage.find_objects(lab)):
        if (lab[s]==i+1).sum()<minarea: continue
        bs.append([s[0].start,s[1].start,s[0].stop,s[1].stop])
    return bs
def rows(bs,splits):
    out=[]
    for lo,hi in splits:
        r=[b for b in bs if lo<=b[0]<hi]; r.sort(key=lambda b:b[1]); out+=r
    return out
def crop(a,b,pad=2):
    y0,x0,y1,x1=b
    c=a[max(0,y0-pad):y1+pad, max(0,x0-pad):x1+pad].copy()
    # n'enlève que ce qui appartient au voisin : garde la plus grosse composante (dilatée)
    m=c[...,3]>20
    lab,k=ndimage.label(ndimage.binary_dilation(m,iterations=6))
    if k>1:
        sizes=ndimage.sum(m,lab,range(1,k+1)); keep=np.argmax(sizes)+1
        c[...,3]=np.where(lab==keep,c[...,3],0)
    return c
def save(arr,name,q=88):
    Image.fromarray(arr).save(OUT+name+'.webp',quality=q,method=6)
meta={}
# ---------- bâtiments ----------
BN=['chaumiere-a','chaumiere-b','chaumiere-c','halle','moulin','herboristerie','remise','puits','cloche','pont']
J=np.array(Image.open('/tmp/work/bat-jour.png').convert('RGBA')); N=np.array(Image.open('/tmp/work/bat-nuit.png').convert('RGBA'))
bj=rows(boxes(J),[(0,400),(400,800)]); bn=rows(boxes(N),[(0,400),(400,800)])
for name,b1,b2 in zip(BN,bj,bn):
    cj=crop(J,b1); cn=crop(N,b2)
    h=max(cj.shape[0],cn.shape[0]); w=max(cj.shape[1],cn.shape[1])
    def fit(c):  # aligne sur le bas, centré
        o=np.zeros((h,w,4),np.uint8); y=h-c.shape[0]; x=(w-c.shape[1])//2; o[y:y+c.shape[0],x:x+c.shape[1]]=c; return o
    cj=fit(cj); cn=fit(cn)
    # vitres allumées de la version nuit -> calque lumineux
    r,g,bb,al=[cn[...,i].astype(int) for i in range(4)]
    em=(r>200)&(g>140)&(bb<150)&(al>200)&(r-bb>90)
    em=ndimage.binary_opening(em,iterations=1)
    lab,k=ndimage.label(ndimage.binary_dilation(em,iterations=3))
    wins=[]
    for s in ndimage.find_objects(lab):
        if (s[0].stop-s[0].start)*(s[1].stop-s[1].start)<120: continue
        wins.append([s[1].start,s[0].start,s[1].stop-s[1].start,s[0].stop-s[0].start])
    glow=np.zeros_like(cn); mask=ndimage.binary_dilation(em,iterations=1)
    glow[mask]=cn[mask]; glow[...,3]=np.where(mask,255,0)
    save(cj,name+'-jour'); save(cn,name+'-nuit')
    if wins: save(glow,name+'-vitres')
    # pied : dernière ligne pleine du socle
    rowsum=(cj[...,3]>100).sum(1); foot=int(np.nonzero(rowsum>w*0.2)[0].max())
    meta[name]={'w':w,'h':h,'foot':foot,'wins':wins,'night':True}
    print(name,w,h,'foot',foot,'fenetres',len(wins))
# ---------- végétation et objets ----------
VN=['sapin-l','sapin-s','pin-l','pin-s','chene-l','chene-s','bouleau-l','bouleau-s',
    'buisson-baies','buisson-fleurs','fougere','cloture-rondins','palissade','cloture-tressee',
    'rocher-l','rocher-s','souche-l','souche-s','meules','panier-l','panier-s','fagot-l','fagot-s','tonneau-l','tonneau-s']
V=np.array(Image.open('/tmp/work/veg.png').convert('RGBA'))
bv=rows(boxes(V),[(0,320),(320,520),(520,800)])
assert len(bv)==len(VN),len(bv)
for name,b in zip(VN,bv):
    c=crop(V,b)
    if name=='meules':  # deux meules collées : on coupe au creux
        al=(c[...,3]>20).sum(0); mid=c.shape[1]//2; cut=mid-40+int(np.argmin(al[mid-40:mid+40]))
        for nm,part in (('meule-l',c[:,:cut]),('meule-s',c[:,cut:])):
            cols=np.nonzero((part[...,3]>20).sum(0))[0]; rs=np.nonzero((part[...,3]>20).sum(1))[0]
            p=part[rs.min():rs.max()+1,cols.min():cols.max()+1]; save(p,nm)
            meta[nm]={'w':p.shape[1],'h':p.shape[0],'foot':p.shape[0]-4}
            print(nm,p.shape)
        continue
    save(c,name); meta[name]={'w':c.shape[1],'h':c.shape[0],'foot':c.shape[0]-6}
    print(name,c.shape)
json.dump(meta,open('/tmp/work/meta.json','w'),indent=1)
