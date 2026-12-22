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
    c=b.new_context(viewport=dict(width=620,height=1100),device_scale_factor=3,is_mobile=True,has_touch=True)
    c.route('**/*',rt)
    hide="[class*=feedback],[id*=feedback],[class*=fb-],#jn-fb{display:none!important}"
    def fin(g,n,h=1500,y=0):
        g.evaluate("""()=>{document.querySelectorAll('body *').forEach(e=>{const s=getComputedStyle(e);if(s.position==='fixed')e.style.setProperty('display','none','important')})}""")
        g.wait_for_timeout(400); g.screenshot(path=f's_{n}.png',full_page=True,clip=dict(x=0,y=y,width=390,height=h))
    g=c.new_page(); g.set_viewport_size(dict(width=620,height=1100)); g.goto('http://localhost:8123/?binder=1#mine'); g.wait_for_timeout(7000)
    q=".ck-i[data-id^='1:'] > .ck-t"
    print(g.evaluate("""async(q)=>{const f=()=>[...document.querySelectorAll(q)].filter(e=>e.offsetParent);let last=0;for(let k=0;k<12;k++){const a=f();a[a.length-1].scrollIntoView();await new Promise(r=>setTimeout(r,400));if(a.length===last)break;last=a.length}
      const N=f().length;for(let i=0;i<N;i++){const e=f()[i];const id=e.parentElement.dataset.id;const m=/N-0(\\d\\d)/.exec(id);if(m?[21,24,26,30,34,37,41,46].includes(+m[1]):i%3==1)continue;if(e.getAttribute('aria-pressed')==='false')e.click();await new Promise(r=>setTimeout(r,25))}
      return N}""",q)); g.wait_for_timeout(3000)
    g.evaluate("""(q)=>{const t=[...document.querySelectorAll(q)].find(b=>/N-019/.test(b.parentElement.dataset.id));t.scrollIntoView({block:'start'})}""",q)
    g.wait_for_timeout(3500); g.screenshot(path='s_w2.png')
    g.evaluate("""()=>{document.querySelectorAll('*').forEach(e=>{if(e.scrollTop)e.scrollTop=0});scrollTo(0,0)}"""); g.wait_for_timeout(1000); g.screenshot(path='s_w1.png'); b.close()
