css='''@font-face{font-family:B;font-weight:400 800;src:url(js/pipeline/fonts/Baloo2.ttf)}
*{box-sizing:border-box;margin:0}body{width:1080px;height:1350px;overflow:hidden;position:relative;background:url(paper.png);color:#fbeed8;font-family:B;font-kerning:normal;-webkit-font-smoothing:antialiased}
.lg{position:absolute;left:68px;top:60px;display:flex;align-items:center;gap:14px;font:800 62px/1 B}.lg img{height:84px}.lg span{padding-top:9px}
.url{position:absolute;right:72px;top:82px;font:600 34px/1.2 B;color:#cdbba2}
.tx{position:absolute;left:72px;right:72px;bottom:74px}
h1{font:800 88px/1.02 B;letter-spacing:-1.2px}
.br{display:inline-block;margin:4px 0 0 -32px;padding:9px 33px 0 32px;line-height:1.12;border-style:solid;border-width:0;position:relative;z-index:0;white-space:nowrap}
.br::before{content:"";position:absolute;inset:0;z-index:-1;border-style:solid;border-width:0 52px;border-image:url(brush.png) 0 250 fill stretch;border-image-width:0 60px}
p{font:500 39px/1.32 B;color:#dccbb2;margin-top:22px;text-wrap:balance}p b{font-weight:700;color:#fbeed8}
.cd{position:absolute;border-radius:4.4%/3.15%;box-shadow:0 3px 0 rgba(0,0,0,.55),0 16px 30px rgba(0,0,0,.45)}
.pn{position:absolute;border-radius:22px;border:3px solid #46372d;overflow:hidden;background:#171310;box-shadow:0 10px 0 #0e0a08}.pn img{display:block;width:100%}
.nm{position:absolute;text-align:center;font:700 40px/1.1 B}.nm small{display:block;font:500 31px/1.25 B;color:#cdbba2}'''
def page(n,body,txt,extra='',lg=True):
    open(f'q{n}.html','w').write(f'<meta charset=utf8><style>{css}{extra}</style>{body}<div class=lg><img src=js/public/logo-mark.png><span>JONIN</span></div>'+('<div class=url>jonin.cards</div>' if lg else '')+f'<div class=tx>{txt}</div>')
def cd(f,x,y,w,r=0,ex=''): return f'<img class=cd src=c/{f}.webp style="left:{x}px;top:{y}px;width:{w}px;transform:rotate({r}deg);{ex}">'
order=[3,12,25,9,14,0,32,16,6,20,13,10,24,34,35,33,26,15,21,2,11,17,27,23,29,7,18,28,31,22,8,19]
tiles=''.join(f'<img src=wall/{order[i%len(order)]}.webp>' for i in range(42))
page(1,f'<div class=wl>{tiles}</div><div class=sh></div>'+cd('26_N-1537',92,338,390,-7)+cd('20_N-1096',598,338,390,7)+cd('24_N-1395',318,262,444),
 '<h1>The home of the original<br><em>Naruto CCG</em></h1><div class=ln><p><b>4,350</b> cards, <b>41</b> sets</p><span class=br>Free</span><svg width="150" height="60" viewBox="0 0 150 60" fill="none" stroke="#fbeed8" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 34C40 25 86 24 138 31"/><path d="M116 11c7 9 14 15 23 20-9 4-17 10-24 20"/></svg></div>',
 '''.wl{position:absolute;left:-190px;top:-160px;width:1480px;display:grid;grid-template-columns:repeat(7,1fr);gap:16px;transform:rotate(-8deg);opacity:.26;filter:saturate(.75)}.wl img{width:100%;border-radius:9px}
.sh{position:absolute;inset:0;background:linear-gradient(#19120f 0,rgba(25,18,15,.72) 190px,rgba(25,18,15,0) 330px,rgba(25,18,15,0) 780px,#19120f 960px)}
.lg{font-size:126px;gap:22px;top:58px;left:64px}.lg img{height:170px}.lg span{padding-top:18px}
h1{font-size:77px;letter-spacing:-1px}h1 em{font:800 166px/.93 B;letter-spacing:-4px;color:#f5821f;margin-left:-6px}
.ln{display:flex;align-items:center;margin-top:16px}.ln p{margin:0;font-size:46px;line-height:1;padding-top:8px}.ln .br{font:800 46px/1.12 B;margin:0 0 0 22px;padding:9px 34px 1px}.ln svg{margin-left:auto}''',False)
fo='';W=296
for i,(f,t,s) in enumerate([('1_N-001','Normal','no foil'),('dia','Diamond','grid of diamonds'),('wavy','Wavy','flowing lines')]):
    x=72+i*320; fo+=cd(f,x,172,W)+f'<div class=pn style="left:{x}px;top:606px;width:{W}px;height:196px"><img src=c/{f}_z.png></div><div class=nm style="left:{x}px;width:{W}px;top:822px">{t}<small>{s}</small></div>'
page(2,fo,'<h1>Know exactly<br><span class=br>what you have</span></h1><p>Scans, foils and printings for every set. Search by character, number or card text.</p>')
page(3,cd('19_N-1000',72,248,350)+'<div class=nm style="left:72px;width:350px;top:760px">Pain (Deva Path)<small>N-1000, Path of Pain</small></div><div class=pn style="left:450px;top:248px;width:558px"><img src=s_price.png></div>',
 '<h1>Know what<br><span class=br>it’s worth</span></h1><p>Nearly <b>4,000 confirmed sales</b>, raw and graded kept separate, plus what’s on eBay now.</p>')
page(4,'<div class=pn style="left:72px;top:210px;width:936px;padding:14px 0 6px"><img src=s_set5.png></div>',
 '<h1>Finish <span class=br style="margin-left:0">your sets</span></h1><p>Tap what you own and see what’s missing. Track cards, slabs and all <b>43 booster packs</b>.</p>')
al=''
for i,(f,n,s,c) in enumerate([('w16','Madara Uchiha','N-1111','On the site'),('w12','Itachi Uchiha','N-478','Discord DM'),('w33','Kisame Hoshigaki','N-US-078','Email')]):
    y=204+i*236; al+=f'<div class=rw style="top:{y}px"><img src=c/{f}.webp><div><b>{n}</b><span>{s} just got listed</span></div><i>{c}</i></div>'
page(5,al,'<h1><span class=br>Never miss</span><br>a card</h1><p>Pick the ones you’re chasing. We’ll tell you when they’re listed, wherever you want.</p>',
 '''.rw{position:absolute;left:72px;right:72px;height:214px;display:flex;align-items:center;gap:34px;border-bottom:3px solid #46372d;padding-bottom:22px}.rw:nth-of-type(3){border:0}.rw img{height:192px;border-radius:8px;box-shadow:0 3px 0 rgba(0,0,0,.6)}.rw div{flex:1}.rw b{display:block;font:800 54px/1.05 B;letter-spacing:-.5px}.rw span{font:500 36px/1.2 B;color:#cdbba2}.rw i{font:700 36px/1 B;font-style:normal;color:#f5821f}''')
fan=''.join(f'<img class=cd src=c/{f}.webp style="left:357px;top:212px;width:366px;transform-origin:50% 215%;transform:rotate({r}deg)">' for f,r in [('w13',-17),('20_N-1067',-8.5),('w34',17),('fourth',8.5),('sasuke',0)])
page(6,fan,'<h1>Selling?<br><span class=br>We buy collections</span></h1><p>Any size. Sell to Jonin or a trusted buyer.</p><div class=go>jonin.cards/sell</div><p class=ns>Not selling? Start free, link in bio.</p>',
 '.go{font:800 70px/1.1 B;letter-spacing:-1px;color:#f5821f;margin-top:8px}p.ns{font-size:34px;margin-top:4px;color:#cdbba2}',False)
from playwright.sync_api import sync_playwright
names=['cover','foils','prices','collection','alerts','sell']
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); g=b.new_page(viewport=dict(width=1080,height=1350))
    for i,n in enumerate(names,1):
        g.goto(f'file:///home/claude/w/q{i}.html'); g.evaluate('document.fonts.ready'); g.wait_for_timeout(500); g.screenshot(path=f'out/jonin-pinned-{i}-{n}.jpg',type='jpeg',quality=95)
from PIL import Image
s=Image.new('RGB',(3*660,2*825),'white')
for i,n in enumerate(names): s.paste(Image.open(f'out/jonin-pinned-{i+1}-{n}.jpg').resize((650,812),Image.LANCZOS),((i%3)*660,(i//3)*825))
s.save('v.png')
