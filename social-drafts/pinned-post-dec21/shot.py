import os
from playwright.sync_api import sync_playwright
px=os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
from urllib.parse import urlparse
u=urlparse(px); pr=dict(server=f'{u.scheme}://{u.hostname}:{u.port}',bypass='localhost,127.0.0.1')
if u.username: pr.update(username=u.username,password=u.password or '')
def rt(r):
    q=r.request.url
    if 'umami' in q or 'site_events' in q or 'csp-report' in q or 'cloudflareinsights' in q: return r.abort()
    if 'supabase.min.js' in q: return r.fulfill(path='package/dist/umd/supabase.js',content_type='text/javascript')
    if 'fonts.googleapis' in q:
        return r.fulfill(content_type='text/css',body="@font-face{font-family:'Baloo 2';font-weight:400 800;src:url(http://localhost:8124/Baloo2.ttf)}@font-face{font-family:Inter;font-weight:100 900;src:url(http://localhost:8124/Inter.ttf)}")
    if 'localhost:8124' in q:
        return r.fulfill(path='js/pipeline/fonts/'+q.split('/')[-1],headers={'access-control-allow-origin':'*'},content_type='font/ttf')
    if q.startswith('https://jonin.cards/'):
        f='js/public/'+q.split('jonin.cards/')[1].split('?')[0]
        return r.fulfill(path=f) if os.path.isfile(f) else r.abort()
    r.continue_()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',proxy=pr)
    c=b.new_context(viewport=dict(width=390,height=844),device_scale_factor=3,is_mobile=True,has_touch=True)
    c.route('**/*',rt)
    for n,path in dict(home='/',card='/card/24-n-1395/',pack='/sealed/checklist/',alerts='/alerts/',char='/character/naruto/').items():
        g=c.new_page(); errs=[]
        g.on('requestfailed',lambda r:errs.append(r.url[:90]+' '+str(r.failure)))
        g.goto('http://localhost:8123'+path); g.wait_for_timeout(6000)
        g.screenshot(path=f's_{n}.png',full_page=True,clip=dict(x=0,y=0,width=390,height=2600)) if n!='x' else 0
        print(n,errs[:4]); g.close()
    b.close()
from PIL import Image
s=Image.new('RGB',(5*400,2600))
for i,n in enumerate(['home','card','pack','alerts','char']):
    im=Image.open(f's_{n}.png').convert('RGB'); s.paste(im.resize((390,im.height*390//im.width)),(i*400,0))
s.save('v.png')
