src=open('shot.py').read(); head=src.split("    for n,path in dict(")[0]
body='''
    hide="[class*=feedback],[id*=feedback],[class*=fb-],#jn-fb{display:none!important}"
    def fin(g,n,h=1500,y=0):
        g.evaluate("""()=>{document.querySelectorAll('body *').forEach(e=>{const s=getComputedStyle(e);if(s.position==='fixed')e.style.setProperty('display','none','important')})}""")
        g.wait_for_timeout(400); g.screenshot(path=f's_{n}.png',full_page=True,clip=dict(x=0,y=y,width=390,height=h))
    g=c.new_page(); g.goto('http://localhost:8123/'); g.wait_for_timeout(4000)
    g.fill('input[type=search],input[placeholder^="Search a card"]','itachi'); g.wait_for_timeout(4000); g.mouse.wheel(0,600); g.wait_for_timeout(3000); fin(g,'home'); g.close()
    for k in ('20-n-1067','19-n-1000'):
        g=c.new_page(); g.goto(f'http://localhost:8123/card/{k}/'); g.wait_for_timeout(5000); fin(g,k,1900); g.close()
    g=c.new_page(); g.goto('http://localhost:8123/sealed/checklist/'); g.wait_for_timeout(4000)
    print(g.evaluate("""()=>[...document.querySelectorAll('main button, main [role=button], main [aria-pressed]')].slice(0,8).map(e=>e.outerHTML.slice(0,160))"""))
    fin(g,'pack'); g.close(); b.close()
from PIL import Image
s=Image.new('RGB',(4*400,1900))
for i,n in enumerate(['home','20-n-1067','19-n-1000','pack']):
    im=Image.open(f's_{n}.png').convert('RGB'); s.paste(im.resize((390,im.height*390//im.width)),(i*400,0))
s.save('v.png')
'''

