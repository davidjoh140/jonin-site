# Makes public/logo-mark.png and public/logo/<theme>.png from David's transparent logo file.
# Only the red (front card) and orange (back card) are swapped for each theme's --red / --acc; shapes untouched.
# Usage: python pipeline/recolor_logo.py  (edit the source path at the top to the logo file)
import numpy as np, matplotlib.colors as mc, re
from PIL import Image
src=Image.open('/mnt/user-data/uploads/72caad30-image.png').convert('RGBA')
src=src.crop(src.getbbox())
a=np.array(src).astype(float)/255; rgb=a[...,:3]
hsv=mc.rgb_to_hsv(rgb); H,S,V=hsv[...,0],hsv[...,1],hsv[...,2]
BASE={'red':(0.857/360+0.0, .827,.788),'org':(24.9/360,.984,.988)}
def ss(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
deg=H*360
red_w=np.where((deg>320)|(deg<12),1.0,0)*ss(S,.28,.5)
org_w=np.where((deg>=14)&(deg<=48),1.0,0)*ss(S,.38,.6)
def hx(c): c=c.lstrip('#'); return np.array([int(c[i:i+2],16) for i in (0,2,4)])/255
def remap(w,base,target):
    th,ts,tv=mc.rgb_to_hsv(hx(target))
    bh,bs,bv=base
    nh=np.full_like(H,th); ns=np.clip(S*ts/bs,0,1); nv=np.clip(V*tv/bv,0,1)
    out=mc.hsv_to_rgb(np.stack([nh,ns,nv],-1))
    return w[...,None]*out
themes=dict(re.findall(r'\[data-theme=([a-z]+)\]\{[^}]*?--acc:(#[0-9A-Fa-f]+)',open('public/themes.css').read()))
reds=dict(re.findall(r'\[data-theme=([a-z]+)\]\{[^}]*?--red:(#[0-9A-Fa-f]+)',open('public/themes.css').read()))
def save(img,path):
    h=160; w=round(img.width*h/img.height); img.resize((w,h),Image.LANCZOS).save(path,optimize=True)
save(src,'public/logo-mark.png')
for t in themes:
    keep=1-red_w-org_w
    out=rgb*keep[...,None]+remap(red_w,BASE['red'],reds[t])+remap(org_w,BASE['org'],themes[t])
    im=Image.fromarray((np.dstack([np.clip(out,0,1),a[...,3]])*255).round().astype('uint8'),'RGBA')
    save(im,f'public/logo/{t}.png'); im.save(f'/home/claude/work/full_{t}.png')
print(sorted(themes))
