import numpy as np, sys
from PIL import Image
from scipy import ndimage
def cutout(path, tol=38, out=None, box=None, maxside=None):
    im=Image.open(path).convert('RGB')
    if box: im=im.crop(box)
    a=np.array(im).astype(int)
    h,w,_=a.shape
    border=np.concatenate([a[0],a[-1],a[:,0],a[:,-1]])
    bg=np.median(border,0)
    d=np.sqrt(((a-bg)**2).sum(2))
    cand=d<tol
    lab,k=ndimage.label(cand)
    edge=set(np.unique(np.concatenate([lab[0],lab[-1],lab[:,0],lab[:,-1]])))-{0}
    bgm=np.isin(lab,list(edge))
    tight=d<20
    lab3,k3=ndimage.label(tight)
    if k3:
        sz3=ndimage.sum(tight,lab3,range(1,k3+1))
        bgm|=np.isin(lab3,[i+1 for i,s in enumerate(sz3) if s>250])
    fg=~bgm
    fg=ndimage.binary_opening(fg,iterations=1)
    # garde les grosses pièces
    lab2,k2=ndimage.label(fg)
    if k2>1:
        sz=ndimage.sum(fg,lab2,range(1,k2+1)); big=np.max(sz)
        fg=np.isin(lab2,[i+1 for i,s in enumerate(sz) if s>big*0.15])
    alpha=ndimage.gaussian_filter(fg.astype(float),0.8)
    alpha=np.clip((alpha-0.15)/0.7,0,1)
    rgba=np.dstack([a,(alpha*255)]).astype(np.uint8)
    ys,xs=np.nonzero(alpha>0.05)
    rgba=rgba[ys.min():ys.max()+1, xs.min():xs.max()+1]
    img=Image.fromarray(rgba)
    if maxside and max(img.size)>maxside: img.thumbnail((maxside,maxside),Image.LANCZOS)
    if out: img.save(out,quality=90,method=6)
    return img
if __name__=='__main__':
    cutout(sys.argv[1],out=sys.argv[2])
