# Prépare les sons de Samuel pour le jeu : découpe, silences, volume, boucles sans coupure.
import subprocess, numpy as np, glob, os, json
SRC='/tmp/sons/x/'; OUT='/home/claude/lupus-lupus/assets/sons/'
os.makedirs(OUT, exist_ok=True)
SR=44100
def load(pat, ch=1):
    f=glob.glob(SRC+pat)[0]
    raw=subprocess.run(['ffmpeg','-v','error','-i',f,'-ac',str(ch),'-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout
    a=np.frombuffer(raw,np.float32).copy()
    return a.reshape(-1,ch) if ch>1 else a
PACK={}
def save(x, name, br='80k', ch=1, pack=True):
    if pack:
        fam=name.rsplit('-',1)[0] if name.rsplit('-',1)[-1].isdigit() else name
        PACK.setdefault(fam,[]).append(np.asarray(x,np.float32)); return name
    return save_file(x,name,br,ch)
def save_file(x, name, br='80k', ch=1):
    x=np.asarray(x,np.float32)
    p=subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac',str(ch),'-i','-','-c:a','libmp3lame','-b:a',br,OUT+name+'.mp3'],input=x.tobytes())
    return name
def fade(x, a=0.005, b=0.04):
    x=x.copy(); na=int(SR*a); nb=int(SR*b)
    if na: x[:na]*=np.linspace(0,1,na)
    if nb: x[-nb:]*=np.linspace(1,0,nb)
    return x
def norm(x, peak=0.89):
    m=np.abs(x).max() or 1; return x*(peak/m)
def cut(x,t0,t1): return x[max(0,int(t0*SR)):int(t1*SR)]
def env(x, win=0.01):
    n=int(SR*win); return np.sqrt(np.convolve(x**2,np.ones(n)/n,'same'))[::n]
def onsets(x, rel=0.2, gap=0.18):
    # attaques : montées franches de l'enveloppe d'un signal passe-haut
    hp=np.diff(x,prepend=0); e=env(hp); thr=e.max()*rel; res=[]; last=-9
    for i in range(1,len(e)):
        if e[i]>thr and e[i-1]<=thr and i*0.01-last>gap: res.append(i*0.01); last=i*0.01
    return res
def trim(x, rel=0.02, pad=0.02):
    e=env(x); thr=e.max()*rel; idx=np.nonzero(e>thr)[0]
    return cut(x, idx[0]*0.01-pad, (idx[-1]+1)*0.01+pad*3)
man={}
def add(cat,name): man.setdefault(cat,[]).append(name)
# ---- pas : un pas par fichier
for pat,cat,ln in [('-_Footsteps_on_cobbl_*','pas-pave',0.24),('-_Footsteps_on_grass_#3*','pas-herbe',0.3),('-_Footsteps_on_grass_#4*','pas-herbe',0.3)]:
    for f in sorted(glob.glob(SRC+pat)):
        x=load(os.path.basename(f)); 
        for t in onsets(x, 0.18 if 'cobbl' in pat else 0.25):
            s=cut(x,t-0.02,t+ln)
            if len(s)<SR*0.1 or np.abs(s).max()<1e-3: continue
            k=len(man.get(cat,[]))+1
            add(cat, save(fade(norm(s,0.85),0.004,0.08), f'{cat}-{k}'))
# ---- coups de hache
for i,f in enumerate(sorted(glob.glob(SRC+'-_Axe*'))):
    x=load(os.path.basename(f)); t=onsets(x,0.3)[0]
    add('hache', save(fade(norm(cut(x,t-0.02,t+0.9)),0.003,0.3), f'hache-{i+1}'))
# ---- porte
x=load('-_Old_Wooden*')
add('porte-ouvre', save(fade(norm(cut(x,0,2.3),0.8),0.003,0.6),'porte-ouvre'))
add('porte-ferme', save(fade(norm(cut(x,4.85,6.6),0.9),0.003,0.5),'porte-ferme'))
# ---- divers
def simple(pat,cat,rel=0.03,peak=0.89,tail=0.15):
    for i,f in enumerate(sorted(glob.glob(SRC+pat))):
        x=trim(load(os.path.basename(f)),rel)
        add(cat, save(fade(norm(x,peak),0.004,tail), f'{cat}-{i+1}'))
simple('-_Person_shoved*','bouscule',0.05)
simple('-_Well_bucket*','seau',0.04,0.8,0.4)
simple('Big_church*','cloche',0.01,0.9,0.8)
simple('Paper_card_flip*','carte',0.08,0.8,0.08)
simple('Card_shuffle*','melange',0.05,0.8,0.1)
simple('Werewolf_howl*','hurlement',0.02,0.9,0.6)
simple('Fish_splashing*','poisson',0.04,0.85,0.3)
simple('Fishing_line*','peche',0.04,0.85,0.3)
x=load('Werewolf_transformat*')
add('transfo', save(fade(norm(cut(x,1.15,5.7)),0.01,0.5),'transfo'))
add('grogne', save(fade(norm(cut(x,5.55,9.6)),0.01,0.6),'grogne'))
# ---- ambiances : boucles sans coupure (fondu enchaîné de la fin sur le début)
for pat,name in [('Peaceful_medieval*','amb-jour'),('Night_countryside*','amb-nuit'),('Deep_dark_forest*','amb-foret'),('Gentle_river*','amb-riviere')]:
    x=load(pat); d=int(SR*3)
    x=x[:int(SR*29.9)]
    head, body, tail = x[:d], x[d:-d], x[-d:]
    k=np.linspace(0,1,d); xf=tail*np.sqrt(1-k)+head*np.sqrt(k)
    loop=np.concatenate([xf,body])
    add('ambiance', save(norm(loop,0.7), name, '64k', pack=False))
# ---- musiques : volume homogène (−18 LUFS), stéréo 112 kb/s
for pat,name in [('Market_Day_Morning*','musique-jour'),('Beneath_the_Pale*','musique-nuit'),('The_Unspoken*','musique-conseil'),('Crown_and*','musique-village'),('Fell_Before*','musique-loups')]:
    f=glob.glob(SRC+pat)[0]
    subprocess.run(['ffmpeg','-v','error','-y','-i',f,'-af','loudnorm=I=-18:TP=-1.5:LRA=11','-ar','44100','-c:a','libmp3lame','-b:a','112k',OUT+name+'.mp3'])
    add('musique',name)
LEAD=int(SR*0.06); GAP=int(SR*0.12)
idx={}
for fam,parts in PACK.items():
    if fam.startswith('pas-'):   # on garde les 14 pas les plus nets
        parts=sorted(parts,key=lambda p:-np.abs(p).max())[:14]
    buf=[]; pos=0; offs=[]
    for p in parts:
        seg=np.concatenate([np.zeros(LEAD,np.float32),p,np.zeros(GAP,np.float32)])
        offs.append([round(pos/SR,4), round((LEAD+len(p))/SR,4)]); buf.append(seg); pos+=len(seg)
    save_file(np.concatenate(buf), fam, '96k')
    idx[fam]=offs
json.dump({'effets':idx,'ambiances':man['ambiance'],'musiques':man['musique']}, open(OUT+'sons.json','w'), ensure_ascii=False)
print({k:len(v) for k,v in idx.items()})
