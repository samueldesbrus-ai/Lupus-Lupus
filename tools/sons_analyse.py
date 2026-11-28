import subprocess, numpy as np, glob, os, re, json
SR=22050
def load(f):
    raw=subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout
    return np.frombuffer(raw,np.float32)
def events(x, win=0.01, rel=0.12, gap=0.12, minlen=0.04):
    n=int(SR*win); e=np.sqrt(np.convolve(x**2,np.ones(n)/n,'same'))[::n]
    thr=max(e.max()*rel, 1e-4)
    on=e>thr; ev=[]; i=0
    while i<len(on):
        if on[i]:
            j=i
            while j<len(on) and (on[j] or (j+int(gap/win)<len(on) and on[j:j+int(gap/win)].any())): j+=1
            if (j-i)*win>=minlen: ev.append((round(i*win,2),round(j*win,2),round(float(e[i:j].max()),3)))
            i=j
        else: i+=1
    return ev, float(e.max())
for f in sorted(glob.glob('x/*.mp3')):
    x=load(f); ev,pk=events(x)
    name=os.path.basename(f)[:34]
    print(f"{name:36s} dur={len(x)/SR:5.1f} pk={pk:.3f} n={len(ev)} {ev[:12]}")
