/* jonin.cards homepage app (audit fix 2026-11-27: moved out of index.html so browsers keep it between visits).
   Loaded with a plain <script> at the same spot in the page, so it runs in the same order as before.
   build_pages.py updates the ?v= in index.html whenever this file changes. */
{
// Old address jonin.cards/#sets (the homepage set list) now forwards to the new /sets/ page (2026-12-01).
// Supabase adds its sign-in details after the redirect's own hash, so a link back to /#reset or /#mine arrives as
// "#reset#access_token=…". The sign-in library can't read that (no session, no reset box), so keep only the part
// after the second # before the library looks at the address (Dec 2).
(()=>{const h=location.hash,i=h.indexOf('#',1);if(i>0&&/^#(access_token|error|error_code)=/.test(h.slice(i)))history.replaceState(null,'',location.pathname+location.search+h.slice(i))})();
// Reset-password link (Dec 2): note it before the sign-in library clears the address, so the new-password box still opens
// even if the PASSWORD_RECOVERY event is missed, and so no sign-in redirect (/welcome/, back-to-page) runs first.
if(/(^#|&)type=recovery(&|$)/.test(location.hash)){try{sessionStorage.setItem('jrecover',String(Date.now()))}catch(_){}}
function recoverPending(){try{const t=+sessionStorage.getItem('jrecover');return t&&Date.now()-t<9e5}catch(_){return false}}
function recoverOpen(msg){try{sessionStorage.removeItem('jrecover')}catch(_){}if(!$('#authov').hidden&&$('#authform').dataset.mode==='newpw')return;openAuth('newpw',msg)}
if(location.hash==='#sets')location.replace('/sets/');
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const RNAME={C:'Common',U:'Uncommon',R:'Rare',SR:'Super Rare',ALT:'Alt Art /20',UR:'Ultra Rare',P:'Promo',F:'Starter','':'Unknown'};
// PLACEHOLDER mapping from printing names in the data to David's five foil types; confirm with him
const FOILS={'Flat foil':['flat','Flat foil'],'Full foil':['flat','Flat foil'],'Diamond foil':['diamond','Diamond'],'Wavy foil':['wavy','Wavy'],'Prism foil':['prism','Prism'],'Spiral foil':['spiral','Spiral'],'Diamond-checkered foil':['prism','Prism'],'Diamond-spiral foil':['spiral','Spiral']};
const rsym=k=>{const n={U:1,R:2,SR:3}[k];const inner=n?'<i></i>'.repeat(n):({C:'C',ALT:'/20',UR:'UR',P:'PR',F:'ST','':'?'}[k]??esc(k));return `<span class="rs rs-${esc(k||'X')}" title="${esc(RNAME[k]||k)}">${inner}</span>`};
const foilsOf=c=>{const seen=new Set(),out=[];(c.v||[]).forEach(v=>{const f=FOILS[v];if(f&&!seen.has(f[0])){seen.add(f[0]);out.push(f)}});return out};
// PSA pop report pages per set (links from David). Promos are split by year on PSA, so promo cards get one link per year.
const PSA_POP='https://www.psacard.com/pop/tcg-cards/',PSA={"1": "2006/naruto-ccg-series-1-path-hokage/224462", "2": "2006/naruto-ccg-series-2-coils-snake/224780", "3": "2006/naruto-ccg-series-3-curse-sand/224465", "4": "2007/naruto-ccg-series-4-revenge-rebirth/224467", "5": "2007/naruto-ccg-series-5-dream-legacy/224234", "6": "2007/naruto-ccg-series-6-eternal-rivalry/224226", "7": "2007/naruto-ccg-series-7-quest-power/224852", "8": "2008/naruto-ccg-series-8-battle-destiny/224854", "9": "2008/naruto-ccg-series-9-chosen/224464", "10": "2008/naruto-ccg-series-10-lineage-legends/224460", "11": "2008/naruto-ccg-series-11-approaching-wind/224459", "12": "2009/naruto-ccg-series-12-new-chronicle/228769", "13": "2009/naruto-ccg-series-13-fateful-reunion/224856", "14": "2009/naruto-ccg-series-14-emerging-alliance/224858", "15": "2009/naruto-ccg-series-15-foretold-prophecy/224463", "16": "2010/naruto-ccg-series-16-broken-promise/224859", "17": "2010/naruto-ccg-series-17-will-fire/234830", "18": "2010/naruto-ccg-series-18-fangs-snake/224781", "19": "2010/naruto-ccg-series-19-path-pain/224405", "20": "2011/naruto-ccg-series-20-tales-gallant-sage/224328", "21": "2011/naruto-ccg-series-21-shattered-truth/224326", "22": "2011/naruto-ccg-series-22-weapons-war/224457", "23": "2011/naruto-ccg-series-23-invasion/230138", "24": "2012/naruto-ccg-series-24-sages-legacy/225147", "25": "2012/naruto-ccg-series-25-kage-summit/225149", "26": "2012/naruto-ccg-series-26-avengers-wrath/224862", "27": "2012/naruto-ccg-series-27-heros-ascension/224622", "28": "2013/naruto-ccg-series-28-ultimate-ninja-storm-3/224407", "TP1": "2010/naruto-ccg-tournament-pack-1/230139", "TP2": "2010/naruto-ccg-tournament-pack-2/232468", "TP3": "2011/naruto-ccg-tournament-pack-3/235895", "TP4": "2012/naruto-ccg-tournament-pack-4/230143", "T2": "2010/naruto-ccg-untouchable-tins/230974", "T3": "2011/naruto-ccg-ultimate-battle-tins/224461", "T4": "2011/naruto-ccg-rebirth-tins/224867"},PSA_PROMO=[["2007", "2007/naruto-ccg-promo/239407"], ["2008", "2008/naruto-ccg-promo/258492"], ["2009", "2009/naruto-ccg-promo/237155"], ["2010", "2010/naruto-ccg-promo/233876"], ["2011", "2011/naruto-ccg-promo/224868"], ["2012", "2012/naruto-ccg-promo/235909"], ["2013", "2013/naruto-ccg-promo/231188"]];
// Jump to the card on PSA's set page: a browser text fragment that highlights and scrolls to the card number
// (PSA style, e.g. N259 / NUS017) and the card name. Browsers without text fragments just open the set page.
const psaFrag=c=>{const num=c.n.replace(/-/g,''),nm=c.name.replace(/\s*[\[(].*?[\])]\s*/g,' ').trim();const f=t=>'text='+encodeURIComponent(t).replace(/-/g,'%2D');return '#:~:'+f(num)+'&'+f(nm)};
const TYPES=['','Ninja','Jutsu','Mission','Client'];
const RARS=[['','All rarities'],['C','Common'],['U','Uncommon'],['R','Rare'],['SR','Super Rare'],['ALT','Alt Art /20'],['P','Promo']];
// PLACEHOLDER character list (fan favorites that have cards); David to confirm. 'A|B' = either name, e.g. Minato also printed as The Fourth Hokage
const S0=()=>({q:'',set:'',type:'',chars:[],rars:[],sort:'',el:'',tc:'',hc:'',vil:'',mp:'',kw:[]});
// Card details read off the scans and approved by David (cards.json el/tc/hc/vil). Each dropdown only shows once some cards have that detail.
const DETAILS=[['el','Element'],['tc','Turn cost'],['hc','Hand cost'],['vil','Village'],['mp','Mental Power'],['kw','Keyword']];
// Keywords (David, Dec 4 2026): the trait line typed from each card's scan (cards.json tx[0], e.g. "Leaf | Akatsuki | Male").
// A card has several, so the Keyword filter matches any one of them. Card pages link each keyword to /#kw=<keyword>.
const trOf=c=>c._tr||(c._tr=((c.tx||[])[0]||'').split('|').map(x=>x.trim()).filter(Boolean));
// List clean-up (David, Dec 4 2026): "Mental Power: N" gets its own filter, and "Name: X" (the card also counts as
// that name) stays off the Keyword list. Both still show on card pages and still match in search.
const kwOf=c=>c._kw||(c._kw=trOf(c).filter(w=>!/^(Name|Mental Power):/.test(w)));
const mpOf=c=>{if(c._mp===undefined){const m=trOf(c).find(w=>w.startsWith('Mental Power:'));c._mp=m?m.slice(13).trim():null}return c._mp};
const MP_ORD=v=>v==='X'?99:+v;
const dOn=k=>Array.isArray(S[k])?S[k].length:(S[k]?1:0);   // how many picks a game filter has on
const dVals=(k,c)=>k==='kw'?kwOf(c):k==='mp'?(mpOf(c)!=null?[mpOf(c)]:[]):(c[k]!=null&&c[k]!==''?[c[k]]:[]);
const EL_ORDER=['Fire','Water','Wind','Lightning','Earth','Void'];
// Icons redrawn as vectors (pipeline/icons_build.py -> public/icons). Values without an icon get a plain number badge.
const VIL_ICON={'Leaf':'leaf','Sand':'sand','Sound':'sound','Mist':'mist','Rain':'rain','Rock':'rock','Cloud':'cloud','Rogue Ninja':'rogue'};
const ICON_HAVE={tc:[0,1,2,3,4,5,6,7,8,9],hc:[0,1,2,3]};
function dIcon(k,v,cls){cls=cls||'dic';if(v==null||v==='')return '';
  if(k==='el')return `<img class="${cls}" src="/icons/el-${esc(String(v).toLowerCase())}.png" alt="" width="22" height="22">`;
  if(k==='vil')return VIL_ICON[v]?`<img class="${cls}" src="/icons/vil-${VIL_ICON[v]}.png" alt="" width="22" height="22">`:'';
  if((k==='tc'||k==='hc')&&ICON_HAVE[k].includes(+v))return `<img class="${cls}" src="/icons/${k}-${+v}.png" alt="" width="22" height="22">`;
  if(k==='tc'||k==='hc')return `<span class="${cls} dnum ${k}">${esc(String(v))}</span>`;return ''}
const dLabel=(k,v)=>k==='tc'||k==='hc'?(v===''?'Any':String(v)):(v||'Any');
// Game filters (David, Dec 4 2026): Element, Turn cost, Hand cost, Village and Keyword sit in one section that folds away
// for collectors who don't play. Open/closed is remembered in this browser (localStorage jonin.gamefilters). PLACEHOLDER:
// starts closed for new visitors, and opens on its own when a link or search has a game filter on.
const GF_KEY='jonin.gamefilters';let GF_OPEN=false;try{GF_OPEN=localStorage.getItem(GF_KEY)==='1'}catch(_){}
// Dec 6 2026 (David OK'd, homepage review): card type moved in here too, so the panel is "More filters" and only the
// rarity row shows by default. #fbar.gfo shows the card type row and the game dropdowns.
function gfPaint(){const box=$('#details');if(!box)return;const n=DETAILS.reduce((a,[k])=>a+dOn(k),0)+(S.type?1:0),open=GF_OPEN;box.classList.toggle('gfopen',open);{const fb=$('#fbar');if(fb)fb.classList.toggle('gfo',open)}
  const t=$('#gftog');if(t){t.setAttribute('aria-expanded',open);t.classList.toggle('on',n>0);t.querySelector('.gfn').textContent=n?'· '+n:''}}
function buildDetails(){const box=$('#details');if(!box||document.documentElement.classList.contains('embed'))return;box.innerHTML='<button type="button" class="pill gftog" id="gftog" aria-expanded="false">More filters<span class="gfn"></span><span class="chev" aria-hidden="true">▾</span></button>'+DETAILS.map(([k,l])=>{const cnt=new Map();D.cards.forEach(c=>dVals(k,c).forEach(v=>cnt.set(v,(cnt.get(v)||0)+1)));if(!cnt.size)return '';
  const vals=[...cnt.keys()].sort((a,b)=>k==='kw'?cnt.get(b)-cnt.get(a)||String(a).localeCompare(String(b)):k==='mp'?MP_ORD(a)-MP_ORD(b):k==='el'?EL_ORDER.indexOf(a)-EL_ORDER.indexOf(b):typeof a==='number'?a-b:String(a).localeCompare(String(b)));
  return `<div class="dd" data-dk="${k}"><button type="button" class="pill ddb" aria-haspopup="listbox" aria-expanded="false"><span class="ddl">${l}</span><span class="ddv"></span><span class="chev" aria-hidden="true">▾</span></button>
  <ul class="ddp${k==='kw'?' ddmulti':''}" role="listbox" aria-label="${l}"${k==='kw'?' aria-multiselectable="true"':''} hidden>${k==='kw'?'<li class="ddsrch"><input type="search" placeholder="Find a keyword…" aria-label="Find a keyword" autocomplete="off" spellcheck="false"></li>':''}<li role="option" class="ddo" data-v=""><span class="dic dany">✕</span><span>Any ${l.toLowerCase()}</span></li>${vals.map(v=>`<li role="option" class="ddo" data-v="${esc(String(v))}">${k==='kw'?'<span class="ddck" aria-hidden="true"></span>':''}${dIcon(k,v)}<span>${k==='tc'?'Turn cost '+v:k==='hc'?'Hand cost '+v:k==='mp'?'Mental Power '+esc(String(v)):esc(String(v))}</span><span class="ddn">${cnt.get(v).toLocaleString()}</span></li>`).join('')}</ul></div>`}).join('');
  box.hidden=!box.querySelector('.dd');paintDetails()}
function paintDetails(){document.querySelectorAll('#details .dd').forEach(dd=>{const k=dd.dataset.dk;
  if(k==='kw'){const a=S.kw;dd.querySelector('.ddv').innerHTML=a.length?`<b>${esc(a.length===1?a[0]:a.length+' picked')}</b>`:'<span class="ddany">Any</span>';
    dd.querySelector('.ddb').classList.toggle('on',a.length>0);dd.querySelectorAll('.ddo').forEach(o=>o.setAttribute('aria-selected',o.dataset.v?a.includes(o.dataset.v):!a.length));return}
  const v=S[k]||'';dd.querySelector('.ddv').innerHTML=v?dIcon(k,k==='tc'||k==='hc'?+v:v,'dic sm')+`<b>${esc(dLabel(k,v))}</b>`:'<span class="ddany">Any</span>';
  dd.querySelector('.ddb').classList.toggle('on',!!v);dd.querySelectorAll('.ddo').forEach(o=>o.setAttribute('aria-selected',o.dataset.v===v))});gfPaint()}
function ddClose(){document.querySelectorAll('#details .ddp').forEach(p=>{p.hidden=true;p.previousElementSibling.setAttribute('aria-expanded','false')})}
document.addEventListener('click',e=>{const b=e.target.closest('#details .ddb'),o=e.target.closest('#details .ddo');
  if(e.target.closest('#gftog')){GF_OPEN=!GF_OPEN;try{localStorage.setItem(GF_KEY,GF_OPEN?'1':'0')}catch(_){}ddClose();gfPaint();return}
  if(e.target.closest('#details .ddsrch'))return;
  if(b){const p=b.nextElementSibling,open=p.hidden;ddClose();if(open){p.hidden=false;b.setAttribute('aria-expanded','true')}return}
  if(o){const k=o.closest('.dd').dataset.dk;
    // Keyword picks stack (David, Dec 4 2026). PLACEHOLDER: a card must have every keyword picked (Leaf + Genin = Leaf Genin).
    if(k==='kw'){const v=o.dataset.v;S.kw=v?(S.kw.includes(v)?S.kw.filter(x=>x!==v):[...S.kw,v]):[];writeHash();renderCards(true);jt('home-filter',{kind:'keyword'});return}
    S[k]=o.dataset.v;ddClose();writeHash();renderCards(true);return}
  if(!e.target.closest('#details'))ddClose()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')ddClose()});
document.addEventListener('input',e=>{const i=e.target.closest('#details .ddsrch input');if(!i)return;const q=i.value.trim().toLowerCase();
  i.closest('.ddp').querySelectorAll('.ddo[data-v]').forEach(o=>{if(o.dataset.v)o.hidden=!!q&&!o.dataset.v.toLowerCase().includes(q)})});
let VIEW='cards',D=null,S=S0(),list=[],shown=0,sel=-1;
const PAGE=48;   // tiles per batch; more load as you scroll (was 120, 2026-11-26 speed-up)
const setName=id=>D.byId[id]?.name||id;
const setLabel=s=>s.kind==='Main'?'Set '+s.id:s.kind==='Promo'?'Promo':s.id;
const SYMV='2';const symUrl=u=>u?u+(u.includes('?')?'&':'?')+'v='+SYMV:'';
const setTag=id=>{const s=D.byId[id]||{id,name:id};return `<span class="stag">${s.symbol?`<img class="ssym" src="${esc(symUrl(s.symbol))}" alt="" loading="lazy">`:''}<span>${esc(s.name||id)}</span></span>`};
const baseName=n=>n.replace(/\s*\(.*?\)\s*/g,'').trim();
function readHash(){const h=location.hash.slice(1);if(window.JONIN_PROFILE){if(!h||h.startsWith('u='))return 'user';location.replace('/#'+h);return 'cards'}if(h==='sets'){location.replace('/sets/');return 'cards'}if(h==='mine')return 'mine';if(h==='lists'){MTAB='lists';return 'mine'}if(h==='slabs'){MTAB='slab';return 'mine'}if(h.startsWith('u='))return 'user';S=S0();h.split('&').forEach(p=>{const i=p.indexOf('=');if(i<0)return;const k=p.slice(0,i),v=decodeURIComponent(p.slice(i+1));if(!v)return;
  if(k==='chars'||k==='rars'||k==='kw')S[k]=v.split(',').filter(Boolean);else if(k==='rar')S.rars=[v];else if(k==='quick'){const[a,b]=v.split(':');if(a==='char')S.chars=[b];if(a==='rar')S.rars=[b]}else if(k in S)S[k]=v});return 'cards'}
function writeHash(){const h=Object.entries(S).filter(([k,v])=>Array.isArray(v)?v.length:v).map(([k,v])=>k+'='+encodeURIComponent(Array.isArray(v)?v.join(','):v)).join('&');history.replaceState(null,'',h?'#'+h:location.pathname)}
const active=()=>Object.values(S).some(v=>Array.isArray(v)?v.length:v);
const tog=(a,v)=>a.includes(v)?a.filter(x=>x!==v):[...a,v];
// Card number search (2026-11-26): "N-001", "n001", "n1", "#12", "12", "jus3" all find the card by number.
// Dashes, spaces, # and leading zeros are ignored; a bare number matches that number in any prefix (N-012, J-012…).
const numKey=x=>x.toUpperCase().replace(/[#\s-]/g,'').replace(/(^|[A-Z])0+(?=\d)/g,'$1');
function numHit(w,n){if(!/\d/.test(w))return false;const k=numKey(w),cn=numKey(n);
  // Our own label after the printed number (019b = the Tournament Pack 019, 1053-ALT, PR005R) isn't typed by visitors,
  // so "019" finds every card with 019 printed on it (David, Jan 1 2027). Typing the letter still narrows to that card.
  const bare=/[A-Z]$/.test(k)?cn:cn.replace(/(\d)[A-Z]+$/,'$1');
  if(/^\d+[A-Z]*$/.test(k))return bare.replace(/^[A-Z]+/,'')===k;if(/^US\d/.test(k))return bare.replace(/^[A-Z]*(?=US\d)/,'')===k;return bare===k}
// Search aliases: squashed or alternate spellings for terms in card notes (add more as they come up).
const ALIAS={gencon:'gen con',e3expo:'e3',sdcc:'comic con',comiccon:'comic con'};
// Alt arts: "alt arts", "altart", "alt-art", "alternate/alternative art" all search as "alt art" (the rarity is "Alt Art /20").
const qNorm=q=>q.replace(/(^|[^a-z0-9])alt(?:ernate|ernative)?[\s-]*art(?:s|works?)?(?![a-z0-9])/g,'$1alt art');
// Short words (3 letters or less, like "e3") must start a word, so they don't hit inside "the 3rd".
const wordHit=(w,hay)=>w.length<=3?new RegExp('(^|[^a-z0-9])'+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).test(hay):hay.includes(w);
// Multi-word search: if any card holds the whole phrase ("gen con", "dream legacy"), only phrase matches show;
// otherwise each word matches on its own ("kakashi 12"). Checked once per query.
const flatOf=c=>(c.name+' '+c.n+' '+setName(c.s)+' '+(D.byId[c.s]?.code||'')+' '+(c.src==='ALT'?c.r:'')+' '+(c.note||'')+' '+(c.deck||'')+' '+(c.t||'')+' '+(c.el||'')+' '+(c.vil||'')).toLowerCase().replace(/[\s'’.-]/g,'');
// Speed (2026-11-26): each card's search text and character names are worked out once (prep), and the search words
// once per query (qPrep), instead of for every card on every click and keystroke.
const hayOf=c=>c._hay||(c._hay=(c.name+' '+c.n+' '+setName(c.s)+' '+(D.byId[c.s]?.code||'')+' '+(c.src==='ALT'?c.r:'')+' '+(c.note||'')+' '+(c.deck||'')+' '+(c.t||'')+' '+(c.el||'')+' '+(c.vil||'')).toLowerCase());
const flatC=c=>c._flat||(c._flat=flatOf(c));
// Card text in search (David, Dec 4 2026): keywords, ability name and rules text (tx[0..2]; not the flavor quote).
// Since Dec 19 2026 (David) a character name searches card text too: "Sasuke" also finds cards whose text names him
// (his own cards still rank first).
const CIC={'土':'earth','水':'water','火':'fire','風':'wind','雷':'lightning'};
const txOf=c=>c._tx!=null?c._tx:(c._tx=((c.tx||[]).slice(0,3).join(' ')).replace(/\[\[(.+?)\]\]/g,(m,k)=>CIC[k]||k).toLowerCase());
const hayT=c=>c._hayT||(c._hayT=hayOf(c)+' '+txOf(c));
const flatT=c=>c._flatT||(c._flatT=flatC(c)+txOf(c).replace(/[\s'’.-]/g,''));
const flatQ=c=>flatT(c);
const namesOf=c=>c._nm||(c._nm=c.name.split(/\s*&\s*/).map(baseName));
// Commas split a search (David, Dec 19 2026): "naruto, heal" = cards that match every piece. Each piece is prepared and
// matched on its own (QS = the piece being worked on); outside matching, qPrep() reads the last piece (suggestions).
let QNOF=false,SI=null,QS=null;const QPC=new Map(),PHC=new Map();
const qSegs=()=>S.q.split(',').map(x=>x.trim()).filter(Boolean);
const qCur=()=>QS!=null?QS:(qSegs().slice(-1)[0]||'');
function qEach(fn){const a=qSegs();if(a.length<2)return a.map(()=>fn());const r=[];try{for(const x of a){QS=x;r.push(fn())}}finally{QS=null}return r}
// Collector words in a search (2026-12-01): rarity, edition, foil and "set N" act as filters, so "itachi super rare",
// "1st edition kakashi" or "naruto prism" find what collectors mean. Longest phrases first. If a search with these
// words finds nothing, it is run again as plain text (QNOF), so a card whose name holds the word is never lost.
const FACETS=[[/\bsuper[\s-]*rares?\b|\bsrs?\b/,'rar','SR'],[/\bultra[\s-]*rares?\b/,'rar','UR'],[/\buncommons?\b/,'rar','U'],[/\bcommons?\b/,'rar','C'],[/\brares?\b/,'rar','R'],
  [/\b(?:1st|first)[\s-]*ed(?:ition|\.)?s?\b/,'ed','1st Edition'],[/\bunlimited(?:[\s-]*ed(?:ition)?)?\b/,'ed','Unlimited'],
  [/\bdiamond(?:[\s-]*foils?)?\b/,'foil','Diamond foil'],[/\bwavy(?:[\s-]*foils?)?\b/,'foil','Wavy foil'],[/\bprism(?:atic)?(?:[\s-]*foils?)?\b/,'foil','Prism foil'],[/\bspiral(?:[\s-]*foils?)?\b/,'foil','Spiral foil'],
  [/\bflat[\s-]*foils?\b/,'foil','Flat foil'],[/\bblack\s*(?:&|and)\s*gold\b/,'foil','Black & Gold'],[/\bfoils?\b/,'foil','*'],
  [/\bset\s*#?\s*(\d{1,2}|tp\s*\d|t\d)\b/,'set',null]];
const FLBL={rar:v=>RNAME[v]||v,ed:v=>v,foil:v=>v==='*'?'Any foil':v,set:v=>D&&D.byId[v]?D.byId[v].name:'Set '+v};
// Character names and aliases ("minato" also finds The Fourth Hokage cards): from the character list, and from
// search-index.json once it has loaded (it adds the extra names used on character pages).
const ckey=t=>t.toLowerCase().replace(/^the\s+/,'').replace(/[^a-z0-9]+/g,'');
let CHIX=null;function chIndex(){if(CHIX)return CHIX;CHIX=new Map();
  QUICK.forEach(([l,v])=>{if(!v.startsWith('char:'))return;const ns=v.slice(5).split('|');[l,...ns].forEach(k=>{k=ckey(k);if(k.length>2&&!CHIX.has(k))CHIX.set(k,{label:l,names:ns})})});
  if(SI)SI.chars.forEach(([sl,l,ns])=>{const e=[...CHIX.values()].find(x=>x.label===l);if(e)ns.forEach(n=>{if(!e.names.includes(n))e.names.push(n)});ns.concat(l).forEach(k=>{k=ckey(k);if(k.length>2&&!CHIX.has(k))CHIX.set(k,e||{label:l,names:ns})})});
  return CHIX}
function qPrep(){const Q=qCur(),key=Q+'\u0001'+QNOF,hit=QPC.get(key);if(hit)return hit;let q0=qNorm(Q.toLowerCase().trim().replace(/\s+/g,' '));const f={};
  if(!QNOF)for(const [re,k,v] of FACETS){const m=q0.match(re);if(!m)continue;let val=v;if(k==='set'){val=m[1].toUpperCase().replace(/\s/g,'');if(!D||!D.byId[val])continue}if(k==='rar'||k==='foil'){(f[k]=f[k]||[]).push(val)}else f[k]=val;q0=q0.replace(re,' ').replace(/\s+/g,' ').trim()}
  // Card numbers typed with a space or dash after the letters ("n 12", "pr-058", "N-US 101") search as one number.
  if(/^[a-z]{1,3}(?:[\s-]*us)?[\s-]+\d{1,4}[a-z]?$/.test(q0))q0=q0.replace(/[\s]+/g,'-');
  const ws=(ALIAS[q0.replace(/[\s'’.-]/g,'')]||q0).split(/\s+/).filter(Boolean),core=q0.trim();
  const ch=core.length>2?chIndex().get(ckey(core)):null;
  const QP={q:Q,nof:QNOF,f,fk:Object.keys(f).length,core,wre:core?new RegExp('(^|[^a-z0-9])'+core.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')):null,flat:core.replace(/[\s'’.-]/g,''),one:ws.length===1&&/\d/.test(ws[0])?numKey(ws[0]):'',ch:ch?ch.names:null,chl:ch?ch.label:'',
    ws:ws.map(w=>({w,num:/^#?\d+$/.test(w),cn:/^(?:n|j|m|c|pr|ex|ps|p)(?:-?us)?-?\d{1,4}[a-z]?$/.test(w),re:w.length<=3?new RegExp('(^|[^a-z0-9])'+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')):null}))};if(QPC.size>300)QPC.clear();QPC.set(key,QP);return QP}
function facetHit(c,f){if(f.set&&c.s!==f.set)return false;if(f.rar&&!f.rar.includes(c.src))return false;if(f.ed&&!(c.ed||[]).includes(f.ed))return false;
  if(f.foil&&!f.foil.some(x=>(c.v||[]).some(v=>x==='*'?/foil/i.test(v)&&!/no foil/i.test(v):v.startsWith(x))))return false;return true}
// Relevance for searches (default sort while searching): exact card number, exact name, name starting with the search,
// character name or alias, every word in the name, subtitle, set, anything else. Ties go to the more valuable card.
function relScore(c){return qEach(()=>relScore1(c)).reduce((a,b)=>a+b,0)}
function relScore1(c){const P=qPrep(),cn=numKey(c.n);if(P.one&&cn===P.one)return 1000;
  const t=P.core;if(!t)return 0;const nm=c.name.toLowerCase(),ns=namesOf(c).map(x=>x.toLowerCase());
  if(nm===t||ns.includes(t))return 900;if(P.one&&numHit(P.ws[0].w,c.n))return 800;
  if(nm.startsWith(t)||ns.some(x=>x.startsWith(t)))return 750;
  if(P.wre.test(nm))return 650;
  if(P.ch&&namesOf(c).some(n=>P.ch.includes(n)))return 600;
  if(P.ws.every(o=>nm.includes(o.w)))return 500;if((c.note||'').toLowerCase().includes(t))return 400;
  const st=(setName(c.s)+' '+(D.byId[c.s]?.code||'')).toLowerCase();if(st.includes(t)||P.ws.every(o=>st.includes(o.w)))return 300;
  if(kwOf(c).some(k=>k.toLowerCase()===t))return 250;if(((c.tx||[])[1]||'').toLowerCase().includes(t))return 200;return 100}
let PH={k:''};
const phraseOn=()=>{const P=qPrep(),id=P.q+'|'+QNOF;let h=PHC.get(id);if(!h){const k=P.flat;h={k,on:k.length>2&&D.cards.some(c=>flatQ(c).includes(k))};PHC.set(id,h)}PH=h;return h.on};
// Typo help (audit fix 2026-11-27): when a search finds nothing, each word of 4+ letters that appears in no card is swapped
// for the closest word from card, character and set names (1 letter off, or 2 for longer words), e.g. "kakshi" → "kakashi".
let SUGG=null,VOCAB=null;const tcase=t=>t.replace(/\b[a-z]/g,m=>m.toUpperCase());
function editDist(a,b,max){if(Math.abs(a.length-b.length)>max)return max+1;let p=Array.from({length:b.length+1},(_,j)=>j);
  for(let i=1;i<=a.length;i++){const c=[i];let lo=i;for(let j=1;j<=b.length;j++){c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));if(c[j]<lo)lo=c[j]}if(lo>max)return max+1;p=c}return p[b.length]}
function typoFixAll(q){const a=q.split(','),f=a.map(x=>x.trim()?typoFix(x):null);return f.some(Boolean)?a.map((x,i)=>f[i]||x.trim()).filter(Boolean).join(', '):null}
function typoFix(q){if(!VOCAB){const v=new Set();D.cards.forEach(c=>(c.name+' '+setName(c.s)).toLowerCase().split(/[^a-z0-9']+/).forEach(w=>{w=w.replace(/'/g,'');if(w.length>=4)v.add(w)}));VOCAB=[...v]}
  let changed=false;const out=q.toLowerCase().trim().split(/\s+/).map(w=>{if(w.length<4||/\d/.test(w)||VOCAB.some(x=>x.includes(w)))return w;
    const max=w.length>=6?2:1;let best=null,bd=max+1;for(const x of VOCAB){const d=editDist(w,x,max);if(d<bd||(d===bd&&best&&x.length<best.length)){bd=d;best=x}}if(best&&bd<=max){changed=true;return best}return w});
  return changed?out.join(' '):null}
function match(c){
  if(S.set&&c.s!==S.set)return false;
  if(S.rars.length&&!S.rars.includes(c.src)&&!(c.pv&&S.rars.includes('P')))return false;   // promo printings of set cards count as promos (David, Dec 13 2026)
  if(S.type&&c.t!==S.type)return false;
  for(const [k] of DETAILS)if(k==='kw'?S.kw.length&&!S.kw.every(w=>kwOf(c).includes(w)):S[k]&&String((k==='mp'?mpOf(c):c[k])??'')!==S[k])return false;
  if(S.chars.length){const names=namesOf(c);if(!S.chars.some(v=>v.split('|').some(w=>names.includes(w))))return false}
  if(S.q&&!qEach(()=>qHit(c)).every(Boolean))return false;
  return true}
function qHit(c){{const P=qPrep(),ws=P.ws;if(P.fk&&!facetHit(c,P.f))return false;
    if(ws.length&&!(P.ch&&namesOf(c).some(n=>P.ch.includes(n)))){if(ws.length>1&&phraseOn()){if(!flatQ(c).includes(PH.k))return false}else{const hay=hayT(c);if(!ws.every(o=>numHit(o.w,c.n)||(!o.num&&!o.cn&&(o.re?o.re.test(hay):hay.includes(o.w)))))return false}}}
  return true}
// Price band on each grid tile (free). Exact prices are Jonin Club only.
const BANDS0=['Under $10','$10–50','$50–200','$200+'],money0=v=>'$'+(v>=100?Math.round(v).toLocaleString('en-US'):String(v)),one=c=>!!(c.pr&&c.prn===1),band=c=>{if(c.pr&&c.pr.length===2)return one(c)?'Last sold ~'+money0(c.pr[0]):c.pr[0]===c.pr[1]?'about '+money0(c.pr[0]):money0(c.pr[0])+'–'+money0(c.pr[1]);const b=(D&&D.bands)||BANDS0;return c.pb==null?null:b[c.pb]??null},
// Raw and graded never mix (David, Dec 6 2026): a card with no raw sales shows its graded headline (PSA 10, else its
// highest PSA grade), always labelled with the grade so it can't be read as a raw price.
gone=c=>!!(c.gh&&c.ghn===1),gband=c=>{const g=c.gh;if(!g)return null;return (c.ghg||'Graded')+' · '+(gone(c)?'Last sold ~'+money0(g[0]):g[0]===g[1]?'about '+money0(g[0]):money0(g[0])+'–'+money0(g[1]))};
// Week 1 trust stops (David, Dec 1): a value resting on one sale reads "Last sold", never "≈" or a range; sorting by
// "Highest verified sale" shows that sale's band and grade on the tile, so the order you see is the order you get.
// Dec 6 2026: "Highest raw sale" ranks by c.tr, "Highest graded sale" by c.tg (raw and graded ranked apart).
// Default sort (David, Dec 6 2026 homepage review): signed-in members keep "Raw value: high to low"; logged-out visitors
// start on "Recently sold" (newest verified sale first, raw or graded: cards.json prd / ghd) so the page feels alive
// before it feels expensive. S.sort '' always means "the default for you"; the hash only stores a sort you picked.
const SIGNED=()=>!!ME||hasSession();
const DEFK=()=>SIGNED()?'px-d':'rec-d';
const SK=()=>S.sort||(S.q?'best':DEFK());
const recOf=c=>{const a=c.prd||'',b=c.ghd||'';const m=a>b?a:b;return m||null};
const topArr=c=>SK()==='topg'?c.tg:c.tr;
const topCap=c=>{const t=topArr(c);if(!t)return null;const b=(D&&D.bands)||BANDS0,g=String(t[2]||'').split(' · ').pop();return '#'+t[0]+' · Top sale '+[b[t[1]],g].filter(Boolean).join(' · ')};
// Price evidence (David, Dec 6 2026 homepage review): every tile price says what it rests on. "≈" only when the
// estimate comes from 2+ sales, always with the sale count; a price resting on one sale reads "Last sold", quieter
// (class one), with the count. Hover shows the full basis. PLACEHOLDER: 2+ sales = estimate.
const plS=n=>n+' sale'+(+n===1?'':'s');
const GSORT=new Set(['gx','gx-d']),estTile=(e,lab)=>{if(!e)return '<div class="tpx none"></div>';const n=+e.sales_count,d=shortDate(e.last_sold_at);
  return +n===1?`<div class="tpx est one" title="One verified sale${d?', '+d:''}">${lab?esc(lab)+' · ':''}Last sold ${money(+e.last_price)}<small> · 1 sale</small></div>`
   :`<div class="tpx est" title="Estimate from ${plS(n)}${d?', newest '+d:''}">${lab?esc(lab)+' · ':''}≈ ${money(e.estimate)}<small> · ${plS(n)}</small></div>`};
// Free tiles: same rule, band + sale count always ("· 1 sale" included), one-sale prices quieter.
const freeTile=(txt,n,d)=>`<div class="tpx${+n===1?' one':''}"${n?` title="${+n===1?'One verified sale':'From '+plS(n)}${d?(+n===1?', ':', newest ')+shortDate(d):''}"`:''}>${esc(txt)}${n?`<small> · ${plS(n)}</small>`:''}</div>`;
// "Recently sold" sort shows the date it sorts by under the price (the order you see is the order you get).
const recNote=c=>{if(SK()!=='rec-d')return '';const r=recOf(c);return r?`<div class="tpx-d">Sold ${esc(shortDate(r))}</div>`:''};
const tpx=c=>tpx0(c)+recNote(c);
const tpx0=c=>{const k=SK();if(k==='top'||k==='topg'){const t=topCap(c);return t?`<div class="tpx">${esc(t)}</div>`:'<div class="tpx none"></div>'}
  const graded=GSORT.has(k);
  if(MEMBER&&EST){const e=graded?null:tileEst(c);if(e)return estTile(e);const g=gradedEst(c);return g&&(graded||!e)?estTile(g,gradeLab(g)):'<div class="tpx none"></div>'}
  if(graded){const gb=gband(c);return gb?freeTile(gb,c.ghn,c.ghd):'<div class="tpx none"></div>'}
  const bd=band(c);if(bd)return freeTile(bd,c.prn,c.prd);
  const gb=gband(c);return gb?freeTile(gb,c.ghn,c.ghd):'<div class="tpx none"></div>'};
// Jonin Club: price estimates per exact version (db/156, slabs db/160), loaded once for members.
// Tiles show the RAW estimate of the card's most-sold version (David's call); ties prefer Unlimited, then Normal.
let EST=null;
function tileEst(c){const rows=(EST&&EST.get(c.s+':'+c.n)||[]).filter(r=>(r.grader||'Raw')==='Raw');if(!rows.length)return null;
  return rows.slice().sort((a,b)=>b.sales_count-a.sales_count||(a.edition!=='Unlimited')-(b.edition!=='Unlimited')||(a.printing!=='Normal')-(b.printing!=='Normal'))[0]}
// Graded estimate (Dec 6 2026): the card's highest PSA grade with an estimate (PSA 10 when it has one), most-sold version.
// BGS/CGC never set it, same as the free graded headline.
const gradeLab=r=>r.grader+' '+(r.grade||'');
function gradedEst(c){const rows=(EST&&EST.get(c.s+':'+c.n)||[]).filter(r=>r.grader==='PSA'&&!isNaN(parseFloat(r.grade)));if(!rows.length)return null;
  const top=Math.max(...rows.map(r=>parseFloat(r.grade)));
  return rows.filter(r=>parseFloat(r.grade)===top).sort((a,b)=>b.sales_count-a.sales_count||(a.edition!=='Unlimited')-(b.edition!=='Unlimited')||(a.printing!=='Normal')-(b.printing!=='Normal'))[0]}
// Supabase returns at most 1,000 rows per request (found Dec 17 2026: Adsil_cs's 1,203 collection rows and the ~1,900
// price estimates were being cut off). allRows() asks again in pages of 1,000 until it has everything. mk() must build a
// fresh, ordered query each time.
async function allRows(mk){let out=[];for(let i=0;i<60000;i+=1000){const r=await mk().range(i,i+999);if(r.error)return i?{data:out,error:null}:r;const d=r.data||[];out=out.concat(d);if(d.length<1000)break}return {data:out,error:null}}
async function loadEstimates(){if(!MEMBER||!sbc()){EST=null;return}
  // Card-page collection frame: only this card's estimates (audit fix 2026-11-27), not every card's.
  const one=document.documentElement.classList.contains('embed')?new URLSearchParams(location.search).get('card'):null;
  const qe=()=>{let q=sb.from('price_estimates').select('card_id,printing,edition,grader,grade,estimate,sales_count,last_sold_at,last_price');if(one)q=q.eq('card_id',one);return q.order('card_id').order('printing').order('edition').order('grader').order('grade')};
  const qc=()=>{let q=sb.from('price_estimates_cond').select('card_id,printing,edition,condition,estimate,sales_count,last_sold_at,last_price');if(one)q=q.eq('card_id',one);return q.order('card_id').order('printing').order('edition').order('condition')};
  // Speed (Dec 18 2026): both lists load at the same time instead of one after the other.
  const [r,rc]=await Promise.all([allRows(qe),allRows(qc)]);
  if(r.error||!MEMBER){EST=null;return}EST=new Map();(r.data||[]).forEach(x=>{if(!EST.has(x.card_id))EST.set(x.card_id,[]);EST.get(x.card_id).push(x)});
  ESTC=new Map();if(!rc.error)(rc.data||[]).forEach(x=>{if(!ESTC.has(x.card_id))ESTC.set(x.card_id,[]);ESTC.get(x.card_id).push(x)})}
// Conditional pricing: the RAW estimate of this exact version in this condition, from price-check sales with that condition.
// David (2026-11-26): only condition-specific estimates. No sales in that condition = no price (the copy counts as unpriced).
let ESTC=new Map();const COMPS=new Map();
const edK=x=>x||'Unlimited';
function estCond(card,printing,edition,cond){const r=(ESTC.get(card)||[]).find(x=>x.printing===printing&&edK(x.edition)===edK(edition)&&x.condition===cond);
  return r?Object.assign({exact:true},r):null}
// Approved price-check sales (comps) for a card, with condition. Cached per card while the page is open.
function cardComps(id){if(!MEMBER||!sbc())return Promise.resolve([]);if(COMPS.has(id))return COMPS.get(id);
  const p=sb.rpc('member_card_comps',{p_card_id:id}).then(r=>r.error?sb.rpc('member_card_sales',{p_card_id:id}).then(r2=>r2.error?[]:(r2.data||[])):(r.data||[])).catch(()=>[]).then(v=>{p.v=v;return v});COMPS.set(id,p);return p}
const compsFor=(list,p,e,cond)=>list.filter(x=>(x.grader||'Raw')==='Raw'&&x.printing===p&&edK(x.edition)===edK(e)&&x.condition===cond);
const cardUrl=c=>'/card/'+encodeURIComponent((c.s+'-'+c.n).toLowerCase())+'/';
// Back from a card page puts the grid back where it was (2026-11-26): search/filters live in the hash, scroll + how many were shown here.
function saveGrid(){try{sessionStorage.setItem('jgrid',JSON.stringify({h:location.hash,y:scrollY,n:shown,v:VIEW}))}catch(_){}}
// In the Promo filter, a set card with a promo printing shows that printing's art (David, Dec 13 2026).
const promoArt=c=>c.pv&&c.pimg&&S.rars.includes('P')&&/^https:\/\//.test(c.pimg)?c.pimg:'';
function tile(c,i,extra,qa){const sr=c.src==='SR'||c.src==='UR';const fl=foilsOf(c);
  return `<a class="card in" href="${cardUrl(c)}" style="--k:${Math.min(i%PAGE,24)}" data-i="${i}" aria-label="${esc(c.name)}, ${esc(setName(c.s))} ${esc(c.n)}, ${esc(RNAME[c.src]||c.r)}${fl.length?', foils: '+esc(fl.map(f=>f[1]).join(', ')):''}"><div class="art${sr?' sr':''}">${/^https:\/\//.test(promoArt(c)||c.img||'')?`<img src="${esc(promoArt(c)||c.th||c.img)}" alt="${esc(c.name)} ${esc(c.n)} ${promoArt(c)?esc(c.pv)+' ':''}Naruto CCG card, ${esc(setName(c.s))}" loading="lazy" decoding="async">`:''}<span class="num">${esc(c.n)}</span><span class="ty">${esc(c.t)}</span>${marks(c)}${fl.length?`<span class="fchips">${fl.map(f=>`<span class="fx f-${f[0]}" title="${f[1]}"></span>`).join('')}</span>`:''}${qa?qaHtml(c):''}</div>${tpx(c)}<div class="nm">${esc(c.name)}</div><div class="mt">${setTag(c.s)}</div><div class="mt tmeta">${esc(c.n)} · ${rsym(c.src)}${c.el?dIcon('el',c.el,'tic'):''}${c.tc!=null?dIcon('tc',c.tc,'tic'):''}</div>${extra||''}</a>`}
// Sort options. PLACEHOLDER choices for David to confirm: rarity order (UR > SR > R > U > C, then Promo, Starter, unknown),
// "Newest sets first" = main sets 28 down to 1, then packs/tins/promos; "market value" = the price band (free data only); cards with no sales always go last.
// Default sort (David, 2026-11-26): market value high to low, so visitors see the big cards first. 'num' = set & number.
const SORTS=[['','Raw value: high to low'],['num','Set & number'],['name','Name A–Z'],['name-d','Name Z–A'],['rar-d','Rarity: high to low'],['rar','Rarity: low to high'],['px','Raw value: low to high'],['gx-d','Graded value: high to low'],['gx','Graded value: low to high'],['top','Highest raw sale'],['topg','Highest graded sale'],['rec-d','Recently sold'],['set-d','Newest sets first'],['tc','Turn cost: low to high'],['tc-d','Turn cost: high to low'],['hc','Hand cost: low to high'],['hc-d','Hand cost: high to low'],['el','Element'],['vil','Village'],['type','Card type']];
const TYPE_ORD=['Ninja','Jutsu','Mission','Client','Promo'];
const NULL_LAST=new Set(['px','gx','top','topg','tc','hc','el','vil','rec']);
const RORD={UR:6,SR:5,R:4,U:3,C:2,P:1,F:0,'':-1};
// Market value sorts by the number the tile shows (Week 1 trust stops, Dec 1): the top of the free typical range (or the
// one sale), then its low end. It used to sort by the price band of the highest sale in any version, graded included,
// which put "about $3" cards above $300 ones. Cards with only a band fall back to the band's floor.
const BAND_FLOOR=[0,10,50,200];
const pxOf=c=>{if(MEMBER&&EST){const e=tileEst(c);return e?+(+e.sales_count===1?e.last_price:e.estimate):null}
  if(c.pr)return c.pr[1]+c.pr[0]/1e6;return c.pb==null?null:BAND_FLOOR[c.pb]??null};
// Graded value sort (Dec 6 2026): the graded headline (PSA 10, else highest PSA grade); members use its estimate.
const gxOf=c=>{if(MEMBER&&EST){const e=gradedEst(c);return e?+(+e.sales_count===1?e.last_price:e.estimate):null}return c.gh?c.gh[1]+c.gh[0]/1e6:null};
function sorted(a){if(S.q&&!S.sort){const ix=new Map(D.cards.map((c,i)=>[c,i]));return a.map(c=>[c,relScore(c),pxOf(c)]).sort((x,y)=>y[1]-x[1]||((y[2]??-1)-(x[2]??-1))||ix.get(x[0])-ix.get(y[0])).map(p=>p[0])}
  const k=S.sort||DEFK();if(k==='num')return a;const ix=new Map(D.cards.map((c,i)=>[c,i])),so=new Map(D.sets.map((s,i)=>[s.id,i]));const d=k.endsWith('-d')?-1:1,b=k.replace(/-d$/,'');
  const key={name:c=>c.name.toLowerCase(),rar:c=>RORD[c.src]??-1,px:pxOf,gx:gxOf,tc:c=>c.tc??null,hc:c=>c.hc??null,el:c=>c.el?EL_ORDER.indexOf(c.el):null,vil:c=>c.vil?(c.vil==='Rogue Ninja'?'~':c.vil):null,top:c=>c.tr?c.tr[0]:null,topg:c=>c.tg?c.tg[0]:null,rec:recOf,type:c=>{const i=TYPE_ORD.indexOf(c.t);return i<0?9:i},set:c=>{const i=so.get(c.s)??0;return (D.byId[c.s]||{}).kind==='Main'?i:i-1000}}[b];
  return a.map(c=>[c,key(c)]).sort(([x,kx],[y,ky])=>{if(NULL_LAST.has(b)&&(kx==null||ky==null)){if(kx==null&&ky==null)return ix.get(x)-ix.get(y);return kx==null?1:-1}
    if(b==='rar'&&d===1){const lo=v=>v<2?99:v;kx=lo(kx);ky=lo(ky)}
    const r=kx<ky?-d:kx>ky?d:0;return r||ix.get(x)-ix.get(y)}).map(p=>p[0])}
// Custom Set dropdown with set symbols. Codes: S1–S28 main sets, TP/T as is, PR for promos.
const scode=s=>s.kind==='Main'?'S'+s.id:s.kind==='Promo'?'PR':s.id;
const sopt=s=>s?`${s.symbol?`<img src="${esc(symUrl(s.symbol))}" alt="" loading="lazy">`:'<span class="nosym" aria-hidden="true"></span>'}<b>${esc(scode(s))}</b><span class="nm2">${esc(s.name)}</span>`:'<span class="nosym all" aria-hidden="true">★</span><span class="nm2">All sets</span>';
const SGRP={'Main':'Main sets','Tournament pack':'Tournament packs','Tin':'Tins','Promo':'Promos'};
function buildSetList(){let last=null,h=`<li class="opt sddo" role="option" id="so-" data-sv="">${sopt(null)}</li>`;
  D.sets.forEach(s=>{if(s.kind!==last){last=s.kind;h+=`<li class="grp" role="presentation">${esc(SGRP[s.kind]||s.kind)}</li>`}h+=`<li class="opt sddo" role="option" id="so-${esc(s.id)}" data-sv="${esc(s.id)}">${sopt(s)}</li>`});$('#sddl').innerHTML=h}
function paintSet(){$('#setsel').innerHTML=`<span class="sddo">${sopt(D.byId[S.set])}</span>`;document.querySelectorAll('#sddl .opt').forEach(o=>o.setAttribute('aria-selected',o.dataset.sv===S.set))}
const sddOpts=()=>[...document.querySelectorAll('#sddl .opt')];
function sddCur(o){sddOpts().forEach(x=>x.classList.toggle('cur',x===o));if(o){$('#sddl').setAttribute('aria-activedescendant',o.id);o.scrollIntoView({block:'nearest'})}}
function sddOpen(){const l=$('#sddl');l.hidden=false;$('#setsel').setAttribute('aria-expanded','true');sddCur(sddOpts().find(o=>o.dataset.sv===S.set)||sddOpts()[0]);l.focus()}
function sddClose(focusBtn){$('#sddl').hidden=true;$('#setsel').setAttribute('aria-expanded','false');if(focusBtn)$('#setsel').focus()}
function sddPick(v){sddClose(true);if(v===S.set)return;S.set=v;writeHash();renderCards(true);jt('home-filter',{kind:'set'})}
// Character panel: count of cards per character under every current filter except the character picks
// Character list shows the top CTOP by card count (David, Dec 6 2026); favourites and picked characters always show.
// "View all" opens the rest (remembered in this browser, localStorage jonin.callchars). PLACEHOLDER: 12.
const CTOP=12;let CALL=false;try{CALL=localStorage.getItem('jonin.callchars')==='1'}catch(_){}
function charTrim(){const cl=$('#clist'),bt=$('#cmore');if(!cl)return;const rows=[...cl.children];let hid=0;
  rows.forEach((b,i)=>{const h=!CALL&&i>=CTOP&&!b.classList.contains('fav')&&b.getAttribute('aria-pressed')!=='true';b.classList.toggle('cmore-h',h);if(h)hid++});
  if(bt){bt.hidden=!CALL&&!hid;bt.textContent=CALL?'Show fewer':'View all '+rows.length+' characters';bt.setAttribute('aria-expanded',String(CALL))}}
document.addEventListener('click',e=>{if(!e.target.closest('#cmore'))return;CALL=!CALL;try{localStorage.setItem('jonin.callchars',CALL?'1':'0')}catch(_){}charTrim()});
function paintChars(){const rows=[...document.querySelectorAll('#clist .crow')];if(!rows.length||!D)return;const keep=S.chars;S.chars=[];const base=D.cards.filter(match);S.chars=keep;
  const idx=new Map();rows.forEach((b,i)=>b.dataset.q.split('|').forEach(w=>{if(!idx.has(w))idx.set(w,[]);idx.get(w).push(i)}));
  const n=rows.map(()=>0);for(const c of base){const hit=new Set();for(const nm of namesOf(c)){const r=idx.get(nm);if(r)r.forEach(i=>hit.add(i))}hit.forEach(i=>n[i]++)}const mx=Math.max(1,...n);
  {const q=$('#qn'),on=QUICK.filter(([l,v])=>S.chars.includes(v.replace(/^char:/,''))).map(([l])=>l);q.textContent=on.length?'· '+on.join(', '):'('+QUICK.length+')';q.classList.toggle('on',!!on.length)}
  {const cl=$('#clist'),ord=rows.map((b,i)=>[b,n[i],i]).sort((a,b)=>(+b[0].classList.contains('fav'))-(+a[0].classList.contains('fav'))||b[1]-a[1]||a[2]-b[2]);if(ord.some(([b],i)=>cl.children[i]!==b))ord.forEach(([b])=>cl.appendChild(b))}
  rows.forEach((b,i)=>{b.setAttribute('aria-pressed',S.chars.includes(b.dataset.q));b.classList.toggle('zero',!n[i]);b.querySelector('.cnum').textContent=n[i];b.querySelector('.cbar i').style.width=(n[i]/mx*100).toFixed(1)+'%';b.title=n[i]+' card'+(n[i]===1?'':'s')})
  charTrim()}
function renderCards(reset){
  {const k=S.rars.length+(S.type?1:0)+DETAILS.reduce((a,[d])=>a+dOn(d),0);$('#fn').textContent=k?'· '+k:''}
  if(reset){QNOF=false;list=sorted(D.cards.filter(match));if(!list.length&&S.q&&qEach(()=>qPrep().fk).some(Boolean)){QNOF=true;list=sorted(D.cards.filter(match))}SUGG=null;if(!list.length&&S.q){const t=typoFixAll(S.q);if(t){const q0=S.q;S.q=t;const alt=sorted(D.cards.filter(match));S.q=q0;if(alt.length){list=alt;SUGG=t}}}shown=0;const g=$('#grid');if(g.dataset.ssr!=null){delete g.dataset.ssr;g.classList.add('ssr')}else g.classList.remove('ssr');if(g.dataset.r)g.classList.add('quick');g.dataset.r='1';g.innerHTML=''}
  const next=list.slice(shown,shown+PAGE);$('#grid').insertAdjacentHTML('beforeend',next.map((c,j)=>tile(c,shown+j,'',true)).join(''));shown+=next.length;
  {const ct=$('#count'),txt=list.length.toLocaleString()+(list.length===1?' card':' cards');if(ct.textContent!==txt){ct.textContent=txt;if(reset){ct.classList.remove('bump');void ct.offsetWidth;ct.classList.add('bump')}}}$('#more').hidden=shown>=list.length;
  $('#clear').hidden=!active();
  if(reset&&SUGG)$('#grid').insertAdjacentHTML('afterbegin',`<p class="empty sugg" style="grid-column:1/-1;margin:0 0 4px">No cards for “${esc(S.q)}”. Showing <b>${esc(tcase(SUGG))}</b> instead. <button class="clear" data-usesugg="${esc(SUGG)}">Search “${esc(tcase(SUGG))}”</button></p>`);
  if(!list.length){const fk=S.rars.length+(S.type?1:0)+DETAILS.reduce((a,[d])=>a+dOn(d),0)+(S.set?1:0)+S.chars.length;
    $('#grid').innerHTML=`<p class="empty">No cards match${S.q?' “'+esc(S.q)+'”':''}${fk?' with the '+fk+' filter'+(fk===1?'':'s')+' you have on':''}. ${fk&&S.q?'<button class="clear" data-keepq>Clear filters, keep search</button> ':''}<button class="clear" data-clear>↺ Reset</button></p>`}
  if(reset)paintChars();
  document.querySelectorAll('#rars .pill').forEach(b=>b.setAttribute('aria-pressed',b.dataset.r?S.rars.includes(b.dataset.r):!S.rars.length));
  if(reset)afterRender();
  paintSet();paintSort();document.querySelectorAll('#types .pill').forEach(b=>b.setAttribute('aria-pressed',b.dataset.ty===S.type));if($('#details .dd'))paintDetails();if(document.activeElement!==$('#q'))$('#q').value=S.q}
// Set completion (rule confirmed by David): a card counts as owned if you have any printing/edition of it.
// Master set: every printing x edition of every card; by.p[set] = printings you have, PRINTS[set] = printings that exist.
let PRINTS=null;function setPrints(){if(PRINTS)return PRINTS;PRINTS={};D.cards.forEach(c=>{const eds=(c.ed||[]).filter(Boolean);PRINTS[c.s]=(PRINTS[c.s]||0)+((c.v&&c.v.length)?c.v:['']).reduce((t,p)=>t+(p==='Black & Gold foil'&&eds.includes('1st Edition')?1:Math.max(1,eds.length)),0)});return PRINTS}
function setOwned(){const by={p:{}},have=[...COLL.entries()].filter(([k,q])=>q>0&&k.split('|')[3]==='have').map(([k])=>k.split('|'));new Set(have.map(a=>a[0])).forEach(id=>{const s=id.split(':')[0];by[s]=(by[s]||0)+1});new Set(have.map(a=>a.slice(0,3).join('|'))).forEach(k=>{const s=k.split(':')[0];by.p[s]=(by.p[s]||0)+1});return by}
function renderSets(){const own=setOwned(),any=Object.keys(own).length>0;$('#sets').innerHTML=D.sets.map((s,k)=>{const h=own[s.id]||0,p=s.count?Math.round(h/s.count*100):0;return `<a class="set in" style="--k:${Math.min(k,24)}" href="/set/${encodeURIComponent(String(s.id).toLowerCase())}/"><div class="top"><span class="no">${esc(s.kind==='Main'?s.id:s.kind==='Promo'?'PR':s.id)}</span>${s.symbol?`<img src="${esc(symUrl(s.symbol))}" alt="${esc(s.name)} set symbol">`:''}</div><h3>${esc(s.name)}</h3><span class="mt">${s.count} cards${s.rel?' · '+esc(s.rel):''}</span>${any?`<span class="sprog"><span class="sbar"><i style="width:${p}%"></i></span><span class="snum">${h}/${s.count}${h&&h===s.count?' ✓':''}</span></span>${own.p[s.id]?`<span class="smaster">Master set ${Math.min(own.p[s.id],setPrints()[s.id]||0)}/${setPrints()[s.id]||0} printings</span>`:''}`:''}</a>`}).join('')}
function view(v){const was=VIEW;VIEW=v;if(v==='sets'&&D)renderSets();$('#v-cards').hidden=v!=='cards';$('#v-sets').hidden=v!=='sets';$('#v-mine').hidden=v!=='mine';$('#v-user').hidden=v!=='user';if(v==='cards'&&(was==='mine'||was==='user'))renderCards(true);if(v==='mine')renderMine();if(v==='user')renderUser(uSlug());document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',a.dataset.v===v))}
const money=v=>'$'+(v>=100?Math.round(v).toLocaleString():(+v).toFixed(2).replace(/\.00$/,''));
// Jonin Club members: exact price ranges by edition, foil and grade, read live from Supabase (members-only access).
const shortDate=d=>d?new Date(/^\d{4}-\d\d-\d\d$/.test(d)?d+'T12:00:00':d).toLocaleDateString('en-US',{month:'short',day:'numeric'}):'';   // a bare date is that day, not UTC midnight (showed a day early in the US; fixed Dec 6)
const vkey=r=>[r.printing||'',r.edition||'',r.grader||'Raw',r.grade||''].join('|');
// Free view: one price band per card. Exact prices by edition, foil and grade, and sold listings, are Jonin Club only.
// eBay Partner Network tracking (campaign 5339262225). customid = jonin_<spot>_<card slug> (plan v2 step 2, 2026-11-30;
// same format as pipeline/build_pages.py epn()). Already HTML-escaped (&amp;) for use inside templates.
const epnTag=(spot,cardId)=>'mkevt=1&amp;mkcid=1&amp;mkrid=711-53200-19255-0&amp;campid=5339262225&amp;toolid=10001&amp;customid='+('jonin_'+spot+(cardId?'_'+String(cardId).replace(/:/,'-'):'')).toLowerCase().replace(/[^a-z0-9_-]+/g,'-').slice(0,100);
const EPN=epnTag('site');
// Phone back-swipe (feedback #9, 2026-11-26): an open card gets its own history entry, so Back closes the card instead of leaving the page.
let CARDH=0,POPSKIP=null;
// One card view only (2026-11-26): opening a card goes to its card page (the old popup is gone).
function openCard(i){const c=list[i];if(!c)return;saveGrid();location.href=cardUrl(c)}
// Feedback widget (/feedback.js) asks which card is open, so card notes carry the card id.
window.joninFbCard=()=>sel>=0&&list[sel]?{id:list[sel].s+':'+list[sel].n,name:list[sel].name+' · '+list[sel].n}:null;
window.joninFbUser=()=>ME&&ME.email||null;
window.joninFbCardAt=i=>list[i]?{id:list[i].s+':'+list[i].n,name:list[i].name+' · '+list[i].n}:null;
function pop(el){el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop')}
function close(){$('#ov').hidden=true;sel=-1;if(CARDH){CARDH=0;POPSKIP=location.href;history.back()}}
addEventListener('popstate',()=>{if(POPSKIP!=null){const u=POPSKIP;POPSKIP=null;if(u!==location.href)history.replaceState(null,'',u);return}
  if(CARDH){CARDH=0;$('#ov').hidden=true;sel=-1;return}
  if(window.JoninBinder&&JoninBinder.popped())return;
  if(!D||location.hash==='#feedback')return;const v=readHash();view(v);if(v==='cards')renderCards(true);scrollTo(0,0)});
$('#q').addEventListener('input',e=>{S.q=e.target.value.trim();$('#qx').hidden=!e.target.value;loadSI();clearTimeout(trackT);if(S.q.length>=2){const t=S.q.slice(0,80);trackT=setTimeout(()=>track('search',{term:t}),1500)}clearTimeout(QT);QT=setTimeout(()=>{writeHash();renderCards(true);sugOpen()},90)});let QT=0;   // redraw once typing pauses (90ms)
$('#setsel').addEventListener('click',()=>$('#sddl').hidden?sddOpen():sddClose(false));
$('#setsel').addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp','Enter',' '].includes(e.key)){e.preventDefault();sddOpen()}});
$('#sddl').addEventListener('click',e=>{const o=e.target.closest('.opt');if(o)sddPick(o.dataset.sv)});
$('#sddl').addEventListener('mousemove',e=>{const o=e.target.closest('.opt');if(o&&!o.classList.contains('cur'))sddCur(o)});
$('#sddl').addEventListener('keydown',e=>{const os=sddOpts(),i=os.findIndex(o=>o.classList.contains('cur'));let n=null;
  if(e.key==='ArrowDown')n=os[Math.min(i+1,os.length-1)];else if(e.key==='ArrowUp')n=os[Math.max(i-1,0)];else if(e.key==='Home')n=os[0];else if(e.key==='End')n=os[os.length-1];
  else if(e.key==='PageDown')n=os[Math.min(i+8,os.length-1)];else if(e.key==='PageUp')n=os[Math.max(i-8,0)];
  else if(e.key==='Enter'||e.key===' '){e.preventDefault();if(os[i])sddPick(os[i].dataset.sv);return}else if(e.key==='Escape'){e.preventDefault();sddClose(true);return}else if(e.key==='Tab'){sddClose(false);return}
  else if(/^[a-z0-9]$/i.test(e.key)){const k=e.key.toLowerCase();n=os.find((o,j)=>j>i&&o.textContent.trim().toLowerCase().includes(k))||os.find(o=>o.textContent.toLowerCase().includes(k))}
  if(n){e.preventDefault();sddCur(n)}});
document.addEventListener('click',e=>{if(!$('#sddl').hidden&&!e.target.closest('#sdd'))sddClose(false)});
$('#sortsel').addEventListener('change',e=>{S.sort=e.target.value;writeHash();renderCards(true);jt('home-sort',{sort:S.sort||(S.q?'best':'value')})});
$('#more').addEventListener('click',()=>renderCards(false));
document.addEventListener('click',e=>{const t=e.target.closest('button,a');if(!t)return;
  if(t.dataset.q!=null){S.chars=tog(S.chars,t.dataset.q);writeHash();renderCards(true);pop(t);jt('home-filter',{kind:'character'})}
  else if(t.dataset.ty!=null){S.type=t.dataset.ty&&S.type!==t.dataset.ty?t.dataset.ty:'';writeHash();renderCards(true);pop(t);jt('home-filter',{kind:'type'})}
  else if(t.dataset.r!=null){S.rars=t.dataset.r?tog(S.rars,t.dataset.r):[];writeHash();renderCards(true);pop(t);jt('home-filter',{kind:'rarity'})}
  else if(t.id==='clear'||t.dataset.clear!=null){S=S0();writeHash();renderCards(true)}
  else if(t.dataset.keepq!=null){S=Object.assign(S0(),{q:S.q});writeHash();renderCards(true)}
  else if(t.dataset.usesugg!=null){S.q=t.dataset.usesugg;writeHash();renderCards(true)}
  else if(t.dataset.i!=null){if(S.q)jt('search-result',{pos:+t.dataset.i+1,sort:S.sort||'best'});if(t.tagName==="A"){saveGrid();return}openCard(+t.dataset.i)}
  else if(t.dataset.step){openCard((sel+ +t.dataset.step+list.length)%list.length)}
  else if(t.dataset.close!=null||t.id==='ovbg')close();
  else if(t.dataset.set){const ps=VIEW!=='cards';S=Object.assign(S0(),{set:t.dataset.set});view('cards');if(ps)history.pushState(null,'',location.href);writeHash();renderCards(true);scrollTo(0,0)}
  else if(t.dataset.v){e.preventDefault();if(t.dataset.v==='sets'){location.href='/sets/';return}else if(t.dataset.v==='mine'){if(!ME&&!gCount()){openAuth('up');return}history.replaceState(null,'','#mine');view('mine');scrollTo(0,0)}else{writeHash();view('cards')}}
  else collClick(t,e)});
document.addEventListener('change',e=>{const t=e.target;if(!t.matches||!t.matches('select[data-cond]'))return;const c=list[sel];if(!c)return;
  const [p,ed]=combos(c)[+t.dataset.cond],k=ck(cid(c),p,ed,'have'),a=condsOf(k);a[+t.dataset.ci]=t.value;setItem(c,p,ed,'have',COLL.get(k)||0,a)});
document.addEventListener('keydown',e=>{if($('#ov').hidden)return;if(e.key==='Escape')close();if(e.key==='ArrowRight')openCard((sel+1)%list.length);if(e.key==='ArrowLeft')openCard((sel-1+list.length)%list.length)});
// Endless scroll only once someone is searching, filtering or has asked for more (2026-12-01): the plain homepage shows
// one batch and a Show more button, so the notable listings and the Explore directory below the grid stay reachable.
new IntersectionObserver(es=>{if(es[0].isIntersecting&&!$('#more').hidden&&(active()||shown>PAGE))renderCards(false)},{rootMargin:'600px'}).observe($('#more'));

// Live scan images: read straight from the Jonin database (Supabase), so new scans show up without waiting
// for cards.json to be rebuilt. Public read-only view + publishable key (safe to ship in the page).
const SUPA='https://cfzpayanhvvqtkuqfgof.supabase.co',SUPA_KEY='sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
// Visitor counter: anonymous events (page view, search term, card opened) into Supabase site_events (insert-only).
// The visitor id is a random string kept in this browser, nothing personal.
const VID=(()=>{try{let v=localStorage.getItem('jv');if(!v){v=Math.random().toString(36).slice(2,12);localStorage.setItem('jv',v)}return v}catch(_){return ''}})();
function track(kind,o){try{fetch(SUPA+'/rest/v1/site_events',{method:'POST',keepalive:true,headers:{apikey:SUPA_KEY,'Content-Type':'application/json',Prefer:'return=minimal'},body:JSON.stringify(Object.assign({kind,visitor:VID},o))}).catch(()=>{})}catch(_){}}
let trackT;
// ---------- accounts: haves & wants (Supabase auth; each person's rows are private to them, RLS) ----------
let sb=null,ME=null,MYP=null,MEMBER=false,MYBADGE=null;const COLL=new Map();
// Condition per have copy (David, 2026-11-26): CONDS key = have key, value = one condition per copy. New copies start NM.
const CONDS=new Map(),CONDL=[['NM','Near Mint'],['LP','Lightly Played'],['MP','Moderately Played'],['HP','Heavily Played'],['DMG','Damaged']],CONDOK=new Set(CONDL.map(x=>x[0]));
function condsOf(k){const q=COLL.get(k)||0,a=(CONDS.get(k)||[]).filter(x=>CONDOK.has(x)).slice(0,q);while(a.length<q)a.push('NM');return a}
// Guest collection: signed-out visitors can mark haves, wants and slabs. It lives in this browser until they sign up, then moves into their account.
let SLABS=[],SLABFORM='',GSH=false;const GKEY='jonin_guest_v1';
function gLoad(){try{const g=JSON.parse(localStorage.getItem(GKEY)||'{}');(g.items||[]).forEach(([k,q])=>COLL.set(k,q));(g.conds||[]).forEach(([k,a])=>{if(Array.isArray(a))CONDS.set(k,a)});SLABS=Array.isArray(g.slabs)?g.slabs:[];GSH=!!g.slabsHave}catch(_){}}
function gSave(){try{if(!COLL.size&&!SLABS.length&&!GSH)localStorage.removeItem(GKEY);else localStorage.setItem(GKEY,JSON.stringify({items:[...COLL],conds:[...CONDS].filter(([k])=>COLL.has(k)),slabs:SLABS,slabsHave:GSH}))}catch(_){}}
// Profile setting: slabs count toward haves. Each slab remembers if it added a have, so removing it takes exactly that one back.
const slabsHave=()=>ME?!!(MYP&&MYP.slabs_count_as_haves):GSH;
function gCount(){return new Set([...COLL.keys()].map(k=>k.split('|')[0]).concat(SLABS.map(s=>s.card_id))).size}
const plural=(n,w)=>n+' '+w+(n===1?'':'s');
function nudge(){if(ME)return;let seen=null;try{seen=sessionStorage.getItem('jnudge')}catch(_){}if(seen)return;try{sessionStorage.setItem('jnudge','1')}catch(_){}
  const t=document.createElement('div');t.className='gtoast';t.setAttribute('role','status');
  t.innerHTML='<span>Saved on this device only. <b>Sign up free so you don’t lose your collection.</b></span><button class="pill" data-auth="up">Sign up</button><button class="x" aria-label="Dismiss">×</button>';
  t.addEventListener('click',e=>{if(e.target.closest('.x')||e.target.closest('[data-auth]'))setTimeout(()=>t.remove(),0)});document.body.appendChild(t);setTimeout(()=>t.remove(),12000)}
// Founding offer (first 20 members) is closed and Club is free for everyone (David, Dec 5 2026): only the Club line shows.
function loadFounding(){}
const foundingLine=()=>ME&&MYBADGE==='founding'?'':`<p class="fnd"><svg class="jstar" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.5l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg> <b>Jonin Club:</b> free alerts the moment a card you want is listed. <a href="/club/">See what's included →</a></p>`;
// Set progress for the card's set: cards you have any printing/edition of (same rule as the set pages).
function setProg(c){if(!D)return null;const ids=new Set();for(const [k,v] of COLL){const a=k.split('|');if(a[3]==='have'&&v>0)ids.add(a[0])}
  SLABS.forEach(x=>{if(slabsHave()&&x.counted)ids.add(x.card_id)});const cs=D.cards.filter(x=>x.s===c.s);return {name:(D.byId[c.s]||{}).name||'This set',have:cs.filter(x=>ids.has(cid(x))).length,total:cs.length}}
function progToast(c){const p=setProg(c);if(!p)return;const pct=p.total?Math.round(p.have/p.total*100):0;
  const t=document.createElement('div');t.className='gtoast ptoast';t.setAttribute('role','status');
  t.innerHTML=`<span class="pt"><span><b>${esc(p.name)}: ${p.have} / ${p.total}</b> cards</span><span class="pbar"><i style="width:${pct}%"></i></span>${ME?'':'<small>Saved on this device only.</small>'}</span>${ME?'':'<button class="pill" data-auth="up">Sign up to save</button>'}<button class="x" aria-label="Dismiss">×</button>`;
  t.addEventListener('click',e=>{if(e.target.closest('.x')||e.target.closest('[data-auth]'))setTimeout(()=>t.remove(),0)});
  document.querySelectorAll('.ptoast').forEach(x=>x.remove());document.body.appendChild(t);setTimeout(()=>t.remove(),7000)}
// Third card marked while signed out: ask them to sign up once (per device).
function askAtThird(c){if(ME||gCount()<3)return false;let done=null;try{done=localStorage.getItem('j3ask')}catch(_){}if(done)return false;try{localStorage.setItem('j3ask','1')}catch(_){}
  document.querySelectorAll('.ptoast').forEach(x=>x.remove());const p=setProg(c);openAuth('up','',p?`You’re at ${p.have} of ${p.total} cards in ${p.name}.`:'');return true}
// Sell prompts (2026-11-26, David's settings): a "Get an offer" box always on My collection, plus a one-time popup
// once someone has 25+ different cards or any slab. "Not now" (or ×) waits 30 days; tapping Get an offer stops it for good.
const SELL_URL='/sell/',SELL_MIN=25,SELL_WAIT=30*864e5,SKEY='jsell';
function sellCount(){const ids=new Set(SLABS.map(s=>s.card_id));for(const [k,v] of COLL){const a=k.split('|');if(a[3]==='have'&&v>0)ids.add(a[0])}return ids.size}
// Plain-text card list for the offer form: one line per card, haves by version plus slabs (counted slabs aren't listed twice).
function sellList(){if(!D)return'';const by={},rows={},sl={};D.cards.forEach(c=>by[cid(c)]=c);
  SLABS.forEach(s=>{if(s.counted){const k=s.card_id+'|'+s.printing+'|'+(s.edition||'');sl[k]=(sl[k]||0)+1}});
  for(const [k,v] of COLL){const a=k.split('|');if(a[3]!=='have'||!(v>0))continue;const q=v-(sl[a[0]+'|'+a[1]+'|'+a[2]]||0);if(q>0)(rows[a[0]]=rows[a[0]]||[]).push(a[1]+(a[2]?' '+a[2]:'')+' x'+q)}
  SLABS.forEach(s=>(rows[s.card_id]=rows[s.card_id]||[]).push(s.grader+' '+s.grade+' slab ('+s.printing+(s.edition?' '+s.edition:'')+')'+(s.cert?' cert '+s.cert:'')));
  return Object.keys(rows).map(id=>{const c=by[id],st=c&&D.byId[c.s];return (c?c.name:id)+' - '+(st?setLabel(st)+' ':'')+'#'+(c?c.n:id)+': '+rows[id].join(', ')}).join('\n')}
function sellState(){try{return localStorage.getItem(SKEY)}catch(_){return null}}
function sellSet(v){try{localStorage.setItem(SKEY,v)}catch(_){}}
const sellBox=()=>{const n=sellCount();return `<div class="sellbox"><span><b>Selling slabs?</b> ${n?'Get an offer from Jonin or a trusted buyer. Your card list gets copied so you can paste it in.':'Get an offer from Jonin or a trusted buyer.'}</span><a class="pill" href="${SELL_URL}" target="_blank" rel="noopener" data-sellgo>Get an offer</a></div>`};
function sellAsk(){if(sellCount()<SELL_MIN&&!SLABS.length)return;const st=sellState();if(st==='done'||(st&&Date.now()-(+st||0)<SELL_WAIT))return;
  let seen=null;try{seen=sessionStorage.getItem('jsellv')}catch(_){}if(seen||document.querySelector('.sellask,.mile,.slabask'))return;
  const ao=$('#authov');if(ao&&!ao.hidden)return;try{sessionStorage.setItem('jsellv','1')}catch(_){}
  document.querySelectorAll('.gtoast').forEach(x=>x.remove());
  const t=document.createElement('div');t.className='gtoast sellask';t.setAttribute('role','dialog');t.setAttribute('aria-label','Get an offer');
  t.innerHTML=`<span class="st"><b>${sellCount()<SELL_MIN?'Nice slab.':'That’s a real collection.'}</b> Want an offer from Jonin or a trusted buyer?</span><a class="pill" href="${SELL_URL}" target="_blank" rel="noopener" data-sellgo>Get an offer</a><button type="button" class="clear" data-sellno>Not now</button><button class="x" aria-label="Not now">×</button>`;
  t.addEventListener('click',e=>{if(e.target.closest('[data-sellno]')||e.target.closest('.x')){sellSet(String(Date.now()));t.remove()}else if(e.target.closest('[data-sellgo]'))setTimeout(()=>t.remove(),0)});
  document.body.appendChild(t)}
document.addEventListener('click',e=>{if(!e.target.closest('[data-sellgo]'))return;sellSet('done');const l=sellList();
  if(l&&navigator.clipboard)navigator.clipboard.writeText('My Jonin collection ('+plural(sellCount(),'card')+'):\n'+l).catch(()=>{})});
// First-slab privacy question (David, 2026-11-26): once a signed-in member has a slab, ask one time whether their slabs
// are public or private. profiles.slab_privacy_asked_at marks it answered (× counts too). "Make public" turns on
// show_slabs, and sharing too if it's off, since slabs can't show on an unshared profile. Members who already had slabs
// get it the next time they open My collection (placeholder). Guests get it after they sign in.
async function slabAsk(){if(!ME||!MYP||!SLABS.length||MYP.slab_privacy_asked_at||document.querySelector('.slabask'))return;
  if(MYP.show_slabs&&MYP.sharing){slabMark({});return}
  document.querySelectorAll('.gtoast').forEach(x=>x.remove());
  const t=document.createElement('div');t.className='gtoast slabask';t.setAttribute('role','dialog');t.setAttribute('aria-label','Slab privacy');
  t.innerHTML=`<button class="x" aria-label="Keep private">×</button><span class="st"><b>Show your slabs on your public profile?</b><span class="mt">Grade only, never cert numbers. You can change this anytime on My collection.</span></span><button type="button" class="pill" data-slabpub>Make public</button><button type="button" class="clear" data-slabpriv>Keep private</button>`;
  t.addEventListener('click',e=>{if(e.target.closest('[data-slabpub]')){t.remove();slabMark({show_slabs:true,sharing:true})}
    else if(e.target.closest('[data-slabpriv]')||e.target.closest('.x')){t.remove();slabMark({})}});
  document.body.appendChild(t)}
async function slabMark(extra){const r=await sb.from('profiles').update(Object.assign({slab_privacy_asked_at:new Date().toISOString()},extra)).eq('id',ME.id).select().maybeSingle();
  if(!r.error&&r.data){MYP=r.data;if(extra.show_slabs){toast('Your slabs now show on your public profile.');if(window.jtrack)jtrack('slabs-public',{})}if(VIEW==='mine')renderMine()}}
// 100-card thank-you (2026-11-26): the first time a signed-in member has 100+ different cards (haves + slabs, same count as
// the sell popup), Supabase gives a one-time scroll bonus (claim_card_milestone, amount in xp_rules().cards_100) and we say thanks.
const MILE_AT=100;let MILEDONE=false;
async function mileCheck(){if(!ME||MILEDONE||sellCount()<MILE_AT||!sbc())return;MILEDONE=true;
  const r=await sb.rpc('claim_card_milestone').catch(()=>null);if(!r||r.error||!r.data){MILEDONE=false;return}
  if(!r.data.ok){if(r.data.why==='not_yet')MILEDONE=false;return}if(!r.data.new)return;
  const n=r.data.scrolls||0;document.querySelectorAll('.gtoast').forEach(x=>x.remove());
  const t=document.createElement('div');t.className='gtoast mile';t.setAttribute('role','dialog');t.setAttribute('aria-label','Thank you');
  t.innerHTML=`<button class="x" aria-label="Close">×</button><span class="mi">📜</span><b>100 cards logged. Thank you!</b><p>Every card you log helps build the Naruto CCG database. Here’s a little thank-you: <b style="font-size:inherit">+${n} ${n===1?'scroll':'scrolls'}</b>.</p><div class="mbtns"><a class="pill" href="/missions/">See your rank</a><button type="button" class="clear" data-mok>Keep going</button></div>`;
  t.addEventListener('click',e=>{if(e.target.closest('.x')||e.target.closest('[data-mok]'))t.remove()});
  document.body.appendChild(t);if(window.jtrack)jtrack('cards-100',{});loadFbPts();if(window.JoninAcct&&JoninAcct.refresh)JoninAcct.refresh()}
function toast(msg){const t=document.createElement('div');t.className='gtoast';t.setAttribute('role','status');t.innerHTML='<span>'+esc(msg)+'</span><button class="x" aria-label="Dismiss">×</button>';t.querySelector('.x').onclick=()=>t.remove();document.body.appendChild(t);setTimeout(()=>t.remove(),6000)}
async function mergeGuest(g){const rows=[];
  g.items.forEach(([k,q])=>{const a=k.split('|');const cur=COLL.get(k)||0;const n=Math.max(cur,q);if(n!==cur){COLL.set(k,n);if(a[3]==='have'&&n>cur&&g.conds&&g.conds.get(k))CONDS.set(k,g.conds.get(k));const row={user_id:ME.id,card_id:a[0],printing:a[1],edition:a[2],kind:a[3],qty:n,updated_at:new Date().toISOString()};if(a[3]==='have')row.conds=condsOf(k);rows.push(row)}});
  let ok=true;if(rows.length){const r=await sb.from('collection_items').upsert(rows);if(r.error)ok=false}
  if(g.slabs.length){const r=await sb.from('collection_slabs').insert(g.slabs.map(s=>({card_id:s.card_id,printing:s.printing,edition:s.edition,grader:s.grader,grade:s.grade,cert:s.cert||null,counted:!!s.counted}))).select('id,card_id,printing,edition,grader,grade,cert,counted,psa_status,psa_front');if(r.error)ok=false;else SLABS=SLABS.concat(r.data||[])}
  if(g.slabsHave&&MYP&&!MYP.slabs_count_as_haves){const r=await sb.from('profiles').update({slabs_count_as_haves:true}).eq('id',ME.id).select().maybeSingle();if(!r.error&&r.data)MYP=r.data}
  if(ok){try{localStorage.removeItem(GKEY)}catch(_){}const n=new Set(g.items.map(([k])=>k.split('|')[0]).concat(g.slabs.map(s=>s.card_id))).size;if(n)toast('Saved '+plural(n,'card')+' from this device to your account.')}}
// ---------- First save survives sign-up (growth week 1, 2026-12-01) ----------
// 1. Where to come back to: the page the sign-up started on (on a card page that's the card, not the collection frame).
//    Kept in localStorage for an hour (OAuth and same-browser email links) and in the sign-up's user metadata (email
//    links opened in another browser, e.g. a phone mail app). Only same-site paths are ever followed.
// 2. Cards marked before an email sign-up ride along in user metadata (capped), so they still land in the account when
//    the confirmation link opens in a different browser. Cleared after the first sign-in.
// 3. Where the member came from (utm_* from tagged links, else referrer) is recorded once on the profile.
const NEXT_KEY='jnext',NEXT_TTL=36e5,PEND_MAX_ITEMS=150,PEND_MAX_SLABS=20;
// Ad/tracking tags (fbclid from Facebook/Instagram, gclid, utm_*...) are dropped from return pages: a saved "/?fbclid=..."
// sent new members into an endless reload on the homepage (Dec 12 2026).
const cleanQ=q=>{q=(q||'').replace(/([?&])(utm_[a-z]+|fbclid|gclid|gbraid|wbraid|msclkid|ttclid|twclid|igshid|mc_[a-z]+|code|error[a-z_]*)=[^&#]*/g,'$1').replace(/[?&]+$/,'').replace(/\?&+/,'?').replace(/&{2,}/g,'&');return q==='?'?'':q};
const cleanPath=p=>{const h=p.indexOf('#'),a=h<0?p:p.slice(0,h),hs=h<0?'':p.slice(h),i=a.indexOf('?');return i<0?p:a.slice(0,i)+cleanQ(a.slice(i))+hs};
const safePath=p=>typeof p==='string'&&/^\/(?!\/)[^\s]*$/.test(p)&&!/^\/welcome/.test(p)?cleanPath(p).slice(0,300):'';
function topPath(){try{const w=window.top;return w.location.pathname+cleanQ(w.location.search)+w.location.hash}catch(_){return location.pathname+location.hash}}
function nextSet(){const p=safePath(topPath());if(!p||p==='/')return;try{localStorage.setItem(NEXT_KEY,JSON.stringify({p,t:Date.now()}))}catch(_){}}
function nextTake(u){if(document.documentElement.classList.contains('embed'))return '';let p='';try{const v=JSON.parse(localStorage.getItem(NEXT_KEY)||'null');localStorage.removeItem(NEXT_KEY);if(v&&Date.now()-v.t<NEXT_TTL)p=safePath(v.p)}catch(_){}
  const m=pendingMeta(u);if(!p&&m&&isNew(u))p=safePath(m.next);return p}
const isNew=u=>!!(u&&u.created_at&&Date.now()-new Date(u.created_at).getTime()<7*864e5);
const pendingMeta=u=>{const m=u&&u.user_metadata&&u.user_metadata.jonin_pending;return m&&typeof m==='object'?m:null};
function pendingFromMeta(u){const m=pendingMeta(u);if(!m||!isNew(u))return null;
  const items=(Array.isArray(m.items)?m.items:[]).filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&x[0].split('|').length===4&&+x[1]>0).slice(0,PEND_MAX_ITEMS).map(x=>[x[0],Math.min(99,+x[1])]);
  const slabs=(Array.isArray(m.slabs)?m.slabs:[]).filter(s=>s&&typeof s.card_id==='string').slice(0,PEND_MAX_SLABS);
  return items.length||slabs.length?{items,conds:new Map(),slabs,slabsHave:false}:null}
// Last tagged visit wins (this visit, else the last tagged one in 30 days), else the first-visit referrer.
function attribution(){let f=null,s=null,l=null;try{f=JSON.parse(localStorage.getItem('jt_first')||'null')}catch(_){}try{s=JSON.parse(sessionStorage.getItem('jt_utm')||'null')}catch(_){}
  try{l=JSON.parse(localStorage.getItem('jt_last')||'null');if(l&&Date.now()-l.t>30*864e5)l=null}catch(_){}
  const u=s||(l&&l.u)||(f&&f.u)||{};return {source:u.source||(f&&f.s)||'',medium:u.medium||'',campaign:u.campaign||'',landing:(s||!l?(f&&f.p):l.p)||'',content:u.content||''}}
function pendingPayload(){const g=gCount()?{items:[...COLL].slice(0,PEND_MAX_ITEMS),slabs:SLABS.slice(0,PEND_MAX_SLABS).map(s=>({card_id:s.card_id,printing:s.printing,edition:s.edition,grader:s.grader,grade:s.grade,counted:!!s.counted}))}:{};
  return Object.assign(g,{next:clubNext()||safePath(topPath()),src:attribution()})}
// Jonin Club checkout started while signed out (club page sets jnext to /club/?buy=…): carry it in the sign-up so the
// email link brings them back to checkout even when opened in another browser.
function clubNext(){try{const v=JSON.parse(localStorage.getItem(NEXT_KEY)||'null');return v&&Date.now()-v.t<NEXT_TTL&&/^\/club\/\?buy=(month|year)$/.test(v.p||'')?v.p:''}catch(_){return ''}}
let SRCDONE=false;
function recordSignupSource(u){if(SRCDONE||!u||!isNew(u)||!sbc())return;SRCDONE=true;const m=pendingMeta(u),a=(m&&m.src)||attribution();
  sb.rpc('record_signup_source',{p_source:String(a.source||'').slice(0,60),p_medium:String(a.medium||'').slice(0,60),p_campaign:String(a.campaign||'').slice(0,80),p_landing:String(a.landing||'').slice(0,200),p_content:String(a.content||'').slice(0,80)}).then(()=>{},()=>{})}
const cid=c=>c.s+':'+c.n;
const ck=(id,p,e,k)=>id+'|'+p+'|'+e+'|'+k;
function qtyOf(c,kind){let n=0;for(const [k,v] of COLL)if(k.startsWith(cid(c)+'|')&&k.endsWith('|'+kind))n+=v;return n}
function marks(c){if(!ME&&!COLL.size&&!SLABS.length)return '<span class="mk"></span>';const h=qtyOf(c,'have'),w=qtyOf(c,'want');const sl=SLABS.filter(x=>x.card_id===cid(c));return `<span class="mk">${h?`<span class="h" title="You have ${h}">✓ ${h}</span>`:''}${w?'<span class="w" title="On your wants">♡</span>':''}${sl.length?`<span class="sl" title="${esc(sl.map(x=>x.grader+' '+x.grade).join(', '))}">▣ ${esc(sl[0].grader+' '+sl[0].grade)}${sl.length>1?' +'+(sl.length-1):''}</span>`:''}</span>`}
function refreshMarks(){if(VIEW==='sets'&&D)renderSets();document.querySelectorAll('.card[data-i]').forEach(b=>{const c=list[+b.dataset.i];const m=b.querySelector('.mk');if(c&&m)m.outerHTML=marks(c);const q=b.querySelector('.qa3');if(c&&q)q.outerHTML=qaHtml(c)})}
/* Quick actions on each card in the main grid (David, Dec 1): ＋ collection, ♡ want, 🔔 alert. Hidden until you hover the
   card on a computer, always shown on phones/touch. Signed out: the sign-up box. ＋ and ♡ save in one tap when the card has
   one version; with more (1st Edition / Unlimited, foils) a small menu asks which. 🔔 opens the quick alert popup
   (quick-alert.js), whose version/edition/raw-or-graded choices each start on Either. */
const QAI={have:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  want:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="var(--qf,none)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  alert:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" fill="var(--qf,none)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'};
function qaHtml(c){const h=qtyOf(c,'have'),w=qtyOf(c,'want'),a=!!(window.JoninQA&&JoninQA.has(cid(c)));
  const b=(k,on,l)=>`<button type="button" class="qab" data-qa="${k}" aria-pressed="${on}" aria-label="${esc(l)}" title="${esc(l)}">${QAI[k]}</button>`;
  return `<span class="qa3">${b('have',!!h,h?`In your collection (${h}). Add another`:'Add to collection')}${b('want',!!w,w?'On your wants':'Add to wants')}${b('alert',a,a?'Alerting. Edit alert':'Alert me when one is listed')}</span>`}
function qaMenu(btn,c,kind){qaMenuClose();const cs=combos(c),r=btn.getBoundingClientRect();
  const m=document.createElement('div');m.className='qamenu';m.setAttribute('role','menu');
  m.innerHTML=`<p>${kind==='have'?'Which one do you have?':'Which one do you want?'}</p>`+cs.map(([p,e],j)=>{const on=kind==='want'&&COLL.has(ck(cid(c),p,e,'want')),n=kind==='have'?COLL.get(ck(cid(c),p,e,'have'))||0:0;
    return `<button type="button" role="menuitem" data-qm="${j}">${esc(p)}${e?' · '+esc(e):''}${on?' <b>♥</b>':''}${n?` <b>✓ ${n}</b>`:''}</button>`}).join('')+(cs.length>1?`<a href="${cardUrl(c)}">More on the card page →</a>`:'');
  document.body.appendChild(m);const mw=m.offsetWidth,mh=m.offsetHeight;
  m.style.left=Math.max(8,Math.min(innerWidth-mw-8,r.left+r.width/2-mw/2))+'px';m.style.top=(r.bottom+6+mh>innerHeight?Math.max(8,r.top-mh-6):r.bottom+6)+'px';
  m.addEventListener('click',e=>{const x=e.target.closest('[data-qm]');if(!x)return;const [p,ed]=cs[+x.dataset.qm];qaMenuClose();qaDo(c,kind,p,ed)});
  setTimeout(()=>{const f=m.querySelector('[data-qm]');if(f)f.focus()},0)}
function qaMenuClose(){document.querySelectorAll('.qamenu').forEach(x=>x.remove())}
function qaDo(c,kind,p,ed){const k=ck(cid(c),p,ed,kind),before=COLL.get(k)||0,label=esc(p)+(ed?' · '+esc(ed):'');
  if(kind==='have'){setItem(c,p,ed,'have',before+1);qaToast(`Added to your collection: ${label}${before?` (now ${before+1})`:''}`,()=>setItem(c,p,ed,'have',before))}
  else{const on=!before;setItem(c,p,ed,'want',on?1:0);qaToast(on?`Added to your wants: ${label}`:`Removed from your wants: ${label}`,()=>setItem(c,p,ed,'want',on?0:1))}
  jt('home-quick',{kind,card:cid(c)})}
function qaToast(msg,undo){document.querySelectorAll('.gtoast.qat').forEach(x=>x.remove());const t=document.createElement('div');t.className='gtoast qat';t.setAttribute('role','status');
  t.innerHTML='<span>'+msg+'</span>'+(undo?'<button class="clear" data-qundo>Undo</button>':'')+'<button class="x" aria-label="Dismiss">×</button>';
  if(undo)t.querySelector('[data-qundo]').onclick=()=>{t.remove();undo()};t.querySelector('.x').onclick=()=>t.remove();document.body.appendChild(t);setTimeout(()=>t.remove(),6000)}
document.addEventListener('click',e=>{const b=e.target.closest('[data-qa]');if(!b){if(!e.target.closest('.qamenu'))qaMenuClose();return}
  const card=b.closest('.card[data-i]');if(!card)return;e.preventDefault();e.stopPropagation();const c=list[+card.dataset.i];if(!c)return;const kind=b.dataset.qa;
  if(!ME){qaMenuClose();openAuth('up','',kind==='alert'?'Make a free account to set alerts and save cards as you browse.':'Make a free account to save cards as you browse.');jt('home-quick-signup',{kind});return}
  if(kind==='alert'){qaMenuClose();if(window.JoninQA)JoninQA.open(cid(c),{name:c.name,n:c.n,v:c.v||[],ed:c.ed||[],th:c.th||c.img||''});return}
  const cs=combos(c);if(cs.length===1){qaMenuClose();qaDo(c,kind,cs[0][0],cs[0][1]);return}
  if(document.querySelector('.qamenu'))return qaMenuClose();qaMenu(b,c,kind)},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')qaMenuClose()});
addEventListener('scroll',()=>{if(document.querySelector('.qamenu'))qaMenuClose()},{passive:true});
// Bell state follows the member's alerts (loaded by quick-alert.js); the homepage's own sign-up box handles its sign-up.
document.addEventListener('jonin:alerts',()=>refreshMarks());
if(window.JoninQA)JoninQA.signup=m=>openAuth(m==='in'?'in':'up');else document.addEventListener('DOMContentLoaded',()=>{if(window.JoninQA)JoninQA.signup=m=>openAuth(m==='in'?'in':'up')});
function sbc(){if(!sb&&window.supabase)sb=window.supabase.createClient(SUPA,SUPA_KEY);return sb}
async function setUser(u){if((u&&u.id)===(ME&&ME.id))return;if(u)sentClear();const guest=!ME?{items:[...COLL],conds:new Map(CONDS),slabs:SLABS.slice(),slabsHave:GSH}:null;ME=u;COLL.clear();CONDS.clear();COMPS.clear();SLABS=[];SLABFORM='';VENDOR=null;VSELL='';MYP=null;MEMBER=false;MYBADGE=null;NMNEXT=undefined;NMEDIT=false;LISTS=[];LITEMS=new Map();OPENL='';
  if(u){const [p,it,mb,sl]=await Promise.all([sb.from('profiles').select('*').eq('id',u.id).maybeSingle(),allRows(()=>sb.from('collection_items').select('card_id,printing,edition,kind,qty,conds').order('card_id').order('printing').order('edition').order('kind')),sb.from('memberships').select('active,until,founding').eq('user_id',u.id).maybeSingle(),sb.from('collection_slabs').select('id,card_id,printing,edition,grader,grade,cert,counted,psa_status,psa_front,psa_back').order('created_at').limit(5000)]);MYP=p.data;(it.data||[]).forEach(i=>{const k=ck(i.card_id,i.printing,i.edition,i.kind);COLL.set(k,i.qty);if(Array.isArray(i.conds))CONDS.set(k,i.conds)});SLABS=sl.data||[];const m=mb.data,act=!!(m&&m.active&&(!m.until||new Date(m.until)>new Date()));MEMBER=true;MYBADGE=act?(m.founding?'founding':'premium'):null;/* Club tools free for every signed-in member (David, Dec 4 2026; db/083) */loadFbPts();loadLists();loadVendor();
    if(guest&&(guest.items.length||guest.slabs.length||guest.slabsHave))await mergeGuest(guest);
    else{const pg=pendingFromMeta(u);if(pg)await mergeGuest(pg)}   // cards marked in another browser before an email sign-up
    await mergeGuestSealed().catch(()=>{});
    const clr=pendingMeta(u)?sb.auth.updateUser({data:{jonin_pending:null}}).catch(()=>{}):null;
    recordSignupSource(u);setTimeout(mileCheck,1500);
    // Back to the page they signed up from (the card they were saving), set when the sign-up started.
    const nx=nextTake(u);
    // Theme follows the account across devices.
    if(MYP&&MYP.theme&&window.joninSetTheme){let cur='';try{cur=localStorage.getItem('jtheme')||''}catch(_){}if(cur!==MYP.theme)joninSetTheme(MYP.theme)}
    // One-time setup page after sign-up (favorite characters, a few questions, theme). Finishing or skipping sets setup_done_at.
    const inFrame=document.documentElement.classList.contains('embed');
    if(MYP&&!MYP.setup_done_at&&!recoverPending()){try{sessionStorage.setItem('jret',nx||safePath(topPath())||'/')}catch(_){}(inFrame?window.top:window).location.href='/welcome/';return}
    // Back to the saved page once per tab, compared on the full address (search included), after the saved page is cleared
    // from the account so a reload can't send them again. Before Dec 12 2026 "/?fbclid=..." never matched "/" and looped.
    const here=location.pathname+location.search+location.hash;let gone='';try{gone=sessionStorage.getItem('jnxgo')||''}catch(_){}
    if(nx&&!inFrame&&!recoverPending()&&nx!==here&&nx!==cleanPath(here)&&gone!==nx){try{sessionStorage.setItem('jnxgo',nx)}catch(_){}if(clr)await Promise.race([clr,new Promise(r=>setTimeout(r,2500))]);location.replace(nx);return}}else gLoad();
  EST=null;if(MEMBER)await loadEstimates();if(VIEW==='cards'&&D&&D.byId)renderCards(true);
  paintAcct();favFirst();refreshMarks();if(sel>=0&&list[sel])renderMyColl(list[sel]);if(VIEW==='mine'){if(ME||gCount())renderMine();else{history.replaceState(null,'',location.pathname);view('cards')}}}
let AUTHREADY=false;
function hasSession(){if(ME)return true;try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(/^sb-.*-auth-token$/.test(k)&&(!AUTHREADY||!sb))return true}}catch(_){}return false}
function paintAcct(){const n=ME?0:gCount(),el=$('#acct');if(el&&window.JoninAcct){const st={home:1,user:!!ME,uid:ME&&ME.id,handle:(MYP&&MYP.handle)||'',fav:MYP&&MYP.fav_character&&favName(MYP.fav_character)?MYP.fav_character:null,avatar:MYP&&MYP.avatar,badge:MYBADGE,pts:FBPTS,guest:n,seller:!!(MYP&&MYP.can_scan)};const cc=JoninAcct.cached();const c=cc&&(ME?(!MYP&&cc.uid===ME.id):(!AUTHREADY&&hasSession()))?cc:null;if(c)Object.assign(st,c,{user:true,pts:FBPTS||c.pts,badge:MYBADGE||c.badge,seller:MYP?st.seller:!!c.seller});el.innerHTML=JoninAcct.html(st);if(AUTHREADY&&(!ME||MYP))JoninAcct.cache(ME?st:null);}
  const b=$('#ctaband');if(!b)return;let off=false;try{off=Date.now()-(+localStorage.getItem('jcta')||0)<864e5}catch(_){} // closed banner comes back after a day
  // wait until we know whether they're signed in, so signed-in people never see a sign-up banner flash
  b.hidden=!!ME||off||hasSession();if(b.hidden)return;
  b.innerHTML=ctaHTML(n)}
function openAuth(mode,msg,prog){const up=mode==='up',reset=mode==='reset';if(typeof getOauth==='function')getOauth();
  // Password reset (Dec 2): the email link signs the member in, then this panel sets the new password (was a browser prompt() that some in-app browsers block).
  if(mode==='newpw'){$('#authform').innerHTML=`<h2>Choose a new password</h2>
  <p class="mt" style="margin:0">You’re signed in from your reset link. Pick a new password to finish.</p>
  <label>New password<input name="password" type="password" autocomplete="new-password" minlength="8" required></label>
  <label>Type it again<input name="password2" type="password" autocomplete="new-password" minlength="8" required></label>
  <button class="go" type="submit">Save new password</button>
  <div class="msg" id="amsg">${esc(msg||'')}</div>`;$('#authform').dataset.mode=mode;$('#authov').hidden=false;const f=$('#authform').querySelector('input');if(f)f.focus();return}
  if(up&&!msg){const p=sentGet();if(p){showSent(p.email);$('#authov').hidden=false;return}}
  $('#authform').innerHTML=`<h2>${reset?'Reset password':up?'Create your Jonin account':'Sign in'}</h2>
  <p class="mt" style="margin:0">${reset?'We will email you a link to set a new password.':up&&gCount()?`Save the ${plural(gCount(),'card')} you’ve marked so you don’t lose ${gCount()===1?'it':'them'}. It’s free.`:'Track your haves, wants and slabs, vote for the coolest cards, and share your list. It’s free.'}</p>
  ${up&&prog?`<p class="fprog">${esc(prog)}</p>`:''}${up?foundingLine():''}
  ${reset?'':`<div class="oauth"><button type="button" class="oa" data-oauth="google"><svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Continue with Google</button><button type="button" class="oa" data-oauth="discord"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#5865F2" d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.4 18.4 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.4C.6 9.1-.3 13.6.1 18.1a19.9 19.9 0 0 0 6 3l1.3-2.1a12.9 12.9 0 0 1-2-1l.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4a12.9 12.9 0 0 1-2 1l1.3 2.1a19.8 19.8 0 0 0 6-3c.5-5.2-.8-9.7-3.6-13.7zM8 15.4c-1.2 0-2.2-1.1-2.2-2.4S6.8 10.6 8 10.6s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4z"/></svg>Continue with Discord</button></div><div class="orline"><span>or use email</span></div>`}
  ${up?'<label>Username<input name="handle" autocomplete="username" placeholder="letters, numbers, _" maxlength="24"></label>':''}
  <label>Email<input name="email" type="email" autocomplete="email" required></label>
  ${reset?'':`<label>Password<input name="password" type="password" autocomplete="${up?'new-password':'current-password'}" minlength="8" required></label>`}
  <button class="go" type="submit">${reset?'Send reset link':up?'Sign up':'Sign in'}</button>
  <div class="msg" id="amsg">${esc(msg||'')}</div>
  <div class="tabs">${up?'<button type="button" class="clear" data-auth="in">I already have an account</button>':'<button type="button" class="clear" data-auth="up">Create an account</button>'}${up||reset?'':'<button type="button" class="clear" data-auth="reset">Forgot password?</button>'}</div>`;
  $('#authform').dataset.mode=mode;$('#authov').hidden=false;const f=$('#authform').querySelector('input');if(f)f.focus()}
// Show only the one-click buttons whose provider is switched on in Supabase (checked once, then every sign-in box uses it).
let OAUTH_ON=null,OAUTH_ASKED=false;function getOauth(){if(OAUTH_ASKED)return;OAUTH_ASKED=true;fetch(SUPA+'/auth/v1/settings',{headers:{apikey:SUPA_KEY}}).then(r=>r.json()).then(j=>{OAUTH_ON=j.external||{};paintOauth()}).catch(()=>{OAUTH_ON={}})}
// The card-page collection frame asks only when its sign-in box opens.
if(!document.documentElement.classList.contains('embed'))getOauth();
function paintOauth(){if(!OAUTH_ON)return;document.querySelectorAll('[data-oauth]').forEach(b=>{b.hidden=!OAUTH_ON[b.dataset.oauth]});document.querySelectorAll('.oauth').forEach(o=>{const any=[...o.querySelectorAll('[data-oauth]')].some(b=>!b.hidden);o.hidden=!any;const l=o.nextElementSibling;if(l&&l.classList.contains('orline'))l.hidden=!any})}
new MutationObserver(paintOauth).observe(document.getElementById('authform'),{childList:true});
// One-click sign-in with Google or Discord (Supabase OAuth). Comes back to the same page; a guest collection merges in as usual.
document.addEventListener('click',async e=>{const b=e.target.closest('[data-oauth]');if(!b||!sbc())return;e.preventDefault();b.disabled=true;
  // Google and Discord refuse to open inside a frame, so from the card page's collection panel the whole tab goes to the
  // provider (growth week 1 fix: it used to load inside the panel and dead-end). Comes back to the homepage, which
  // finishes sign-in, saves the marked cards and returns to the card (nextSet).
  nextSet();const framed=window.top!==window;
  const r=await sb.auth.signInWithOAuth({provider:b.dataset.oauth,options:{redirectTo:location.origin+(framed?'/':location.pathname),skipBrowserRedirect:framed}});
  if(!r.error&&framed&&r.data&&/^https:\/\//.test(r.data.url||'')){window.top.location.href=r.data.url;return}
  if(r.error){b.disabled=false;const m=$('#amsg');if(m)m.textContent=r.error.message||'Could not start sign-in.'}});
// "Check your inbox" screen after email sign-up (David, 2026-11-27). Replaces the form so it can't be re-submitted;
// Resend unlocks after 60s (Supabase allows one email per person per 60s, and each new email cancels the last link).
// Remembered in this tab for 30 min so reopening Sign up shows this screen, not a fresh form.
const RESEND_WAIT=60,SENT_KEEP=30*60e3;let SENTT=0;
function sentGet(){try{const p=JSON.parse(sessionStorage.getItem('jsent')||'null');return p&&p.email&&Date.now()-p.at<SENT_KEEP?p:null}catch(_){return null}}
function sentSet(email,at){try{sessionStorage.setItem('jsent',JSON.stringify({email,at:at||Date.now(),last:Date.now()}))}catch(_){}}
function sentClear(){try{sessionStorage.removeItem('jsent')}catch(_){}}
function showSent(email){const f=$('#authform');f.dataset.mode='sent';clearInterval(SENTT);
  f.innerHTML=`<h2>Check your inbox</h2>
  <p style="margin:0">We sent a link to <b>${esc(email)}</b>. Tap it to finish signing up.</p>
  <ul class="mt" style="margin:0;padding-left:18px;display:grid;gap:4px;font-size:13px">
    <li>It can take a minute to arrive. Check spam and Promotions too.</li>
    <li>Use the <b>newest</b> email. Sending a new one cancels the link in the old one.</li>
    ${gCount()?'<li>Your marked cards stay on this device and move into your account when you come back.</li>':''}
  </ul>
  <button class="go" type="button" id="aresend" disabled>Resend email</button>
  <div class="msg" id="amsg"></div>
  <div class="tabs"><button type="button" class="clear" id="adiff">Use a different email</button><button type="button" class="clear" data-auth="in">I already confirmed, sign in</button></div>`;
  const b=$('#aresend'),m=$('#amsg');
  const tick=()=>{let last=0;try{last=(JSON.parse(sessionStorage.getItem('jsent')||'{}').last)||0}catch(_){}
    const left=Math.ceil(RESEND_WAIT-(Date.now()-last)/1e3);if(left>0){b.disabled=true;b.textContent='Resend email in '+left+'s'}else{b.disabled=false;b.textContent='Resend email';clearInterval(SENTT)}};
  tick();SENTT=setInterval(tick,1000);
  b.onclick=async()=>{if(!sbc())return;b.disabled=true;m.className='msg';m.textContent='Sending…';
    const r=await sb.auth.resend({type:'signup',email,options:{emailRedirectTo:location.origin+'/#mine'}});
    if(r.error){const wait=/second|rate|429/i.test(r.error.message||'');if(wait){const p=sentGet();sentSet(email,p&&p.at)}m.className='msg err';m.textContent=wait?'Almost: wait a few more seconds, then try again.':(r.error.message||'Could not resend. Try again in a minute.');tick();clearInterval(SENTT);SENTT=setInterval(tick,1000);return}
    const p=sentGet();sentSet(email,p&&p.at);m.textContent='Sent a new email. Use that one: the earlier link no longer works.';tick();clearInterval(SENTT);SENTT=setInterval(tick,1000);if(window.jtrack)jtrack('signup-email-resend',{})};
  $('#adiff').onclick=()=>{clearInterval(SENTT);sentClear();openAuth('up')}}
// Clicking an old or expired email link lands here with an error in the address: explain and offer the next step.
(()=>{const h=location.hash||'';if(!/error_code=|error=access_denied/.test(h))return;const q=new URLSearchParams(h.slice(1)),code=q.get('error_code')||'';
  history.replaceState(null,'',location.pathname+location.search);
  // A used or expired reset link (Dec 2): signed in on this browser -> set the password now; otherwise send a fresh link.
  let rs=null;try{rs=JSON.parse(localStorage.getItem('jreset')||'null')}catch(_){}
  if(rs&&rs.email&&Date.now()-rs.at<864e5&&!(sentGet()&&sentGet().at>rs.at)){let n=0;const go=()=>{if(!AUTHREADY&&n++<25)return setTimeout(go,200);
      if(ME){recoverOpen('That link was already used, but you’re signed in here, so you can set your new password now.');return}
      openAuth('reset','That reset link was already used or expired. Send a new one below and open only the newest email.');const ie=$('#authform').querySelector('[name=email]');if(ie)ie.value=rs.email;const m=$('#amsg');if(m)m.className='msg err'};
    setTimeout(go,400);return}
  setTimeout(()=>{if(ME)return;const p=sentGet();
    if(p&&/otp_expired|access_denied/.test(code+q.get('error'))){showSent(p.email);$('#authov').hidden=false;const m=$('#amsg');if(m){m.className='msg err';m.textContent='That link expired or was replaced by a newer email. Open the newest email, or resend below.'}}
    else openAuth('in',code==='otp_expired'?'That email link expired or was replaced by a newer one. If you already confirmed, sign in. Otherwise sign up again to get a fresh link.':'That link didn’t work. Try signing in, or sign up again for a fresh link.')},400)})();
$('#authform').addEventListener('submit',async e=>{e.preventDefault();const f=e.target,mode=f.dataset.mode,m=$('#amsg'),btn=f.querySelector('.go');
  const email=f.email?f.email.value.trim():'',pw=f.password?f.password.value:'',handle=f.handle?f.handle.value.trim():'';
  const err=t=>{m.className='msg err';m.textContent=t};m.className='msg';
  if(!sbc())return err('Could not reach the account service. Try again in a moment.');
  if(mode==='newpw'){const pw=f.password.value,pw2=f.password2.value;
    if(pw.length<8)return err('Password needs at least 8 characters.');if(pw!==pw2)return err('The two passwords don’t match.');
    btn.disabled=true;m.textContent='Saving…';const r=await sb.auth.updateUser({password:pw});
    if(r.error){btn.disabled=false;return err(/session|jwt|expired/i.test(r.error.message||'')?'Your reset session ran out. Use Forgot password to get a new link.':(r.error.message||'Could not save. Try again.'))}
    try{localStorage.removeItem('jreset')}catch(_){}if(window.jtrack)jtrack('password-reset-done',{});
    m.className='msg';m.textContent='Password updated. You’re signed in.';f.querySelectorAll('input').forEach(i=>i.disabled=true);setTimeout(()=>{$('#authov').hidden=true},1800);return}
  if(!/^\S+@\S+\.\S+$/.test(email))return err('Enter a valid email.');
  if(mode!=='reset'&&pw.length<8)return err('Password needs at least 8 characters.');
  if(mode==='up'&&handle&&!/^[A-Za-z0-9_]{3,24}$/.test(handle))return err('Username: 3–24 letters, numbers or _.');
  btn.disabled=true;m.textContent='One moment…';
  try{let r;
    if(mode==='up'){nextSet();r=await sb.auth.signUp({email,password:pw,options:{data:{handle,jonin_pending:pendingPayload()},emailRedirectTo:location.origin+'/#mine'}});if(r.error)throw r.error;
      if(!r.data.session){const u=r.data.user;
        // Supabase answers "success" for an email that already has a confirmed account (no identities): send them to sign in.
        if(u&&Array.isArray(u.identities)&&!u.identities.length){btn.disabled=false;openAuth('in','That email already has an account. Sign in below, or use Forgot password.');const ie=$('#authform').querySelector('[name=email]');if(ie)ie.value=email;return}
        sentSet(email);showSent(email);if(window.jtrack)jtrack('signup-email-sent',{});return}}
    else if(mode==='in'){try{const v=JSON.parse(localStorage.getItem(NEXT_KEY)||'null');if(!(v&&/^\/club\/\?buy=/.test(v.p||'')))localStorage.removeItem(NEXT_KEY)}catch(_){}r=await sb.auth.signInWithPassword({email,password:pw});if(r.error)throw r.error}
    else{r=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+'/#reset'});if(r.error)throw r.error;try{localStorage.setItem('jreset',JSON.stringify({email,at:Date.now()}))}catch(_){}m.textContent='If that email has an account, a reset link is on its way.';btn.disabled=false;return}
    $('#authov').hidden=true}
  catch(x){err(x.message||'Something went wrong.')}btn.disabled=false});
const SAVEQ=new Map();
async function setItem(c,p,ed,kind,qty,conds,quiet){const id=cid(c),k=ck(id,p,ed,kind),before=COLL.get(k),cbefore=CONDS.get(k);
  if(kind==='have'){const a=conds||condsOf(k);while(a.length<qty)a.push('NM');a.length=Math.max(0,qty);if(qty>0)CONDS.set(k,a);else CONDS.delete(k)}
  if(qty>0)COLL.set(k,qty);else COLL.delete(k);renderMyColl(c);refreshMarks();
  if(qty>0&&kind==='have'&&!quiet){if(!askAtThird(c))progToast(c);setTimeout(sellAsk,2500)}
  if(qty>0&&!before&&window.jtrack)jtrack('collection-add',{kind,signed_in:!!ME});
  if(!ME){gSave();paintAcct();return true}
  // Saves of the same version go one after another (Dec 21 2026), so quick on/off taps in the set binder land in order.
  const send=qty>0?(row=>()=>sb.from('collection_items').upsert(row))(Object.assign({user_id:ME.id,card_id:id,printing:p,edition:ed,kind,qty,updated_at:new Date().toISOString()},kind==='have'?{conds:condsOf(k)}:{})):(m=>()=>sb.from('collection_items').delete().match(m))({user_id:ME.id,card_id:id,printing:p,edition:ed,kind});
  const run=(SAVEQ.get(k)||Promise.resolve()).then(send).then(x=>x,()=>({error:true}));SAVEQ.set(k,run);const r=await run;if(SAVEQ.get(k)===run)SAVEQ.delete(k);
  if(r.error){if(before)COLL.set(k,before);else COLL.delete(k);if(cbefore)CONDS.set(k,cbefore);else CONDS.delete(k);renderMyColl(c);refreshMarks();const b=$('#mycoll');if(b)b.insertAdjacentHTML('beforeend','<p class="mt" style="color:#ff8b8b;margin:0">Could not save. Check your connection and try again.</p>')}else if(qty>0&&kind==='have')mileCheck();else if(qty>0&&kind==='want'&&!before&&!quiet)wantAsk();return !r.error}
const combos=c=>{const eds=(c.ed||[]).filter(Boolean);const ps=(c.v&&c.v.length?c.v:['Normal']);return (eds.length?eds:['']).flatMap(e=>ps.map(p=>[p,e]))};
const GRADERS=['PSA','BGS','CGC','SGC','TAG','Other'];
// PSA cert lookup (2026-11-26): typing a PSA cert calls the psa-lookup Edge Function, which fills in the grade, checks the
// cert is this card and brings PSA's slab photo. Verification itself happens in Supabase (slab_apply_psa), not here.
const psaTag=s=>s.psa_status==='verified'?'<span class="psv" title="PSA cert matches this card">✓ PSA verified</span>':s.psa_status==='mismatch'?'<span class="psx" title="The PSA cert is for a different card">⚠ Cert is a different card</span>':s.psa_status==='pending'?'<span class="mt" title="PSA lookups are limited per day; this one runs automatically">PSA check pending</span>':s.psa_status==='not_found'?'<span class="psx">PSA has no record of this cert</span>':'';
let PSAT=0,PSAQ='';
// CGC/BGS/other slabs (feedback, Dec 4): the PSA check only runs when the grader is PSA, so another grader's cert is never
// sent to PSA or switched to PSA. Other graders' certs are saved as typed.
const slabHint=g=>g==='PSA'?'PSA cert? We’ll fill in the grade and check it matches this card.':g==='Other'?'Type the grader and grade as they read on the label.':'Type the grade from the '+g+' label. The cert number is optional and saved as typed.';
function psaInput(inp){const f=$('#slabf'),out=$('#psaprev');if(!f||!out||!ME)return;const cert=inp.value.replace(/\D/g,'');clearTimeout(PSAT);
  const gr=(f.querySelector('[name=g]')||{}).value||'PSA';
  if(gr!=='PSA'){out.innerHTML='<span class="mt">'+slabHint(gr)+'</span>';PSAQ='';return}
  if(cert.length<7){out.innerHTML='<span class="mt">'+slabHint('PSA')+'</span>';PSAQ='';return}
  if(cert===PSAQ)return;PSAT=setTimeout(()=>psaLook(cert),600)}
async function psaLook(cert){const c=sel>=0?list[sel]:null,out=$('#psaprev'),f=$('#slabf');if(!c||!out||!f)return;PSAQ=cert;out.innerHTML='<span class="mt">Checking PSA…</span>';
  let r;try{r=await sb.functions.invoke('psa-lookup',{body:{cert,card_id:cid(c)}})}catch(_){r={error:1}}
  if(PSAQ!==cert||!$('#psaprev')||(f.querySelector('[name=g]')||{}).value!=='PSA')return;const d=r&&r.data;
  if(r.error||!d){out.innerHTML='<span class="mt">Couldn’t reach PSA right now. Save it and we’ll check it automatically.</span>';return}
  if(d.status==='ok'){const g=f.querySelector('[name=g]'),gr=f.querySelector('[name=gr]');if(g)g.value='PSA';if(gr&&d.grade)gr.value=d.grade;
    out.innerHTML=`${/^https:\/\//.test(d.front||'')?`<img class="psth" src="${esc(d.front)}" alt="PSA slab photo">`:''}<span>${d.match?'<span class="psv">✓ Matches this card</span>':'<span class="psx">⚠ This cert looks like a different card</span>'} <b>${esc(d.grade_label||'')}</b><br><span class="mt">${esc([d.year,d.brand,d.subject,d.card_number?'#'+d.card_number:'',d.variety].filter(Boolean).join(' · '))}</span></span>`}
  else if(d.status==='not_found')out.innerHTML='<span class="psx">PSA has no record of this cert. Check the number.</span>';
  else if(d.status==='queued')out.innerHTML='<span class="mt">PSA lookups are maxed out for today. Save it and we’ll check it automatically within a day.</span>';
  else out.innerHTML='<span class="mt">That doesn’t look like a PSA cert number.</span>'}
document.addEventListener('input',e=>{if(e.target&&e.target.name==='ce'&&e.target.closest('#slabf'))psaInput(e.target)});
document.addEventListener('change',e=>{if(e.target&&e.target.name==='g'&&e.target.closest('#slabf')){const ce=$('#slabf [name=ce]');if(ce)psaInput(ce)}});
function slabBlock(c){const id=cid(c),mine=SLABS.filter(s=>s.card_id===id),cs=combos(c);
  const form=SLABFORM===id?`<div class="slabf" id="slabf">${cs.length>1?`<label class="wide">Version<select name="v">${cs.map(([p,e],j)=>`<option value="${j}">${esc(p)}${e?' · '+esc(e):''}</option>`).join('')}</select></label>`:''}
    <label>Grader<select name="g">${GRADERS.map(g=>`<option>${g}</option>`).join('')}</select></label>
    <label>Grade<input name="gr" maxlength="12" placeholder="10, 9.5, Pristine…"></label>
    <label class="wide">Cert number (optional)<input name="ce" maxlength="30" inputmode="numeric" placeholder="From the slab label"></label><div class="wide psap" id="psaprev">${ME?'<span class="mt">'+slabHint('PSA')+'</span>':''}</div>
    <div class="row"><button type="button" class="pill" data-slabsave>Save slab</button><button type="button" class="clear" data-slabcancel>Cancel</button><span class="mt" id="slabmsg"></span></div></div>`:'';
  return `<div class="slabs"><div class="slh"><b>Slabs${mine.length?' · '+mine.length:''}</b>${SLABFORM===id?'':'<button type="button" class="clear" data-slabadd>+ Add a slab</button>'}</div>
  ${mine.map(s=>`<div class="slab">${/^https:\/\//.test(s.psa_front||'')?`<a href="https://www.psacard.com/cert/${encodeURIComponent(s.cert)}" target="_blank" rel="noopener"><img class="psth" src="${esc(s.psa_front)}" alt="PSA slab photo" loading="lazy"></a>`:''}<span class="sg">${esc(s.grader)} ${esc(s.grade)}</span>${psaTag(s)}<span class="mt">${esc(s.printing)}${s.edition?' · '+esc(s.edition):''}${s.cert?' · cert '+esc(s.cert):''}</span>${vSellBit(s)}<button type="button" class="clear" data-slabdel="${esc(s.id)}" aria-label="Remove this slab">×</button>${vSellForm(s)}</div>`).join('')}${form}</div>`}
function renderMyColl(c){const box=$('#mycoll');if(!box)return;const n=gCount();
  const note=ME?'':`<div class="gsave"><span>${n?'Saved on this device only.':'Mark what you have. No account needed to start.'}</span><button type="button" class="pill" data-auth="up">${n?'Sign up so you don’t lose it':'Make a free account'}</button></div>`;
  box.innerHTML='<h4>Your collection</h4>'+note+combos(c).map(([p,e],j)=>{const h=COLL.get(ck(cid(c),p,e,'have'))||0,w=COLL.has(ck(cid(c),p,e,'want'));const f=FOILS[p];
    return `<div class="mrow"><span>${f?`<span class="fx f-${f[0]}" style="font-size:5px;vertical-align:middle;margin-right:6px" aria-hidden="true"></span>`:''}${esc(p)}${e?` · <span class="mt">${esc(e)}</span>`:''}</span>
    <span class="step${h?' on':''}" aria-label="How many you have"><button data-have="${j}" data-d="-1" aria-label="One less">−</button><b>${h}</b><button data-have="${j}" data-d="1" aria-label="One more">+</button></span>
    <button class="wt" data-want="${j}" aria-pressed="${w}">♡ Want</button></div>${h?condBlock(c,p,e,j):''}`}).join('')+slabBlock(c)+listBlock(c);
  if(MEMBER&&combos(c).some(([p,e])=>COLL.get(ck(cid(c),p,e,'have')))&&!COMPS.has(cid(c)))cardComps(cid(c)).then(()=>{if(sel>=0&&list[sel]===c)renderMyColl(c)})}
// Condition of each copy (new copies start NM), and for Jonin Club: the price for that condition plus the matching sold comps.
const CMAX=12;
function condBlock(c,p,e,j){const k=ck(cid(c),p,e,'have'),cs=condsOf(k),id=cid(c);
  const pick=(cd,i)=>`<select class="cnd" data-cond="${j}" data-ci="${i}" aria-label="Condition of copy ${i+1}">${CONDL.map(([v,l])=>`<option value="${v}"${v===cd?' selected':''} title="${l}">${v}</option>`).join('')}</select>`;
  const sel=`<div class="cnds"><span class="mt">${cs.length>1?'Condition of each copy':'Condition'}</span>${cs.slice(0,CMAX).map(pick).join('')}${cs.length>CMAX?`<span class="mt">+${cs.length-CMAX} more (NM)</span>`:''}</div>`;
  if(!MEMBER)return sel+`<a class="cpx lock" href="/#signup" data-jt="signup-click" data-jt-from="coll-comps"><svg class="jstar" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.5l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg> Price for this condition and matching sold comps · Sign up free</a>`;
  if(!EST)return sel;
  const done=COMPS.get(id),all=done&&done.v||null,uniq=[...new Set(cs)];
  return sel+uniq.map(cd=>{const est=estCond(id,p,e,cd),n=cs.filter(x=>x===cd).length;
    const cm=all?compsFor(all,p,e,cd).slice(0,3):[];
    const val=est?`<b>≈ ${money(+est.estimate)}</b>${n>1?` <span class="mt">each · ${money(est.estimate*n)} for ${n}</span>`:''}<span class="mt"> · ${est.exact?plural(est.sales_count,cd+' sale'):'no '+cd+' sales yet, estimate from all conditions'}</span>`:`<span class="mt">No ${cd} sales yet</span>`;
    return `<div class="cpx"><span class="cb">${cd}</span>${val}${cm.length?`<span class="cmps">${cm.map(x=>{const t=`${money(+x.price)} · ${esc(shortDate(x.sold_at))}`;return /^https:\/\//.test(x.url||'')?`<a href="${esc(x.url)}${x.url.includes('?')?'&amp;':'?'}${epnTag('collection-comp',id)}" target="_blank" rel="sponsored noopener" title="Open this ${cd} comp on eBay">${t} ↗</a>`:`<a>${t}</a>`}).join('')}<small class="mt" title="As an eBay Partner, Jonin may be compensated if you make a purchase."> #ad</small></span>`:''}</div>`}).join('')}
async function saveSlab(c){const f=$('#slabf');if(!f)return;const msg=$('#slabmsg');const cs=combos(c),j=f.querySelector('[name=v]')?+f.querySelector('[name=v]').value:0;const [p,e]=cs[j]||['Normal',''];
  const grade=f.querySelector('[name=gr]').value.trim(),cert=f.querySelector('[name=ce]').value.trim(),grader=f.querySelector('[name=g]').value;
  if(!grade){msg.textContent='Add the grade.';return}
  const row={card_id:cid(c),printing:p,edition:e||'',grader,grade:grade.slice(0,12),cert:cert.slice(0,30)||null,counted:slabsHave()};
  if(ME){msg.textContent='Saving…';const r=await sb.from('collection_slabs').insert(row).select('id,card_id,printing,edition,grader,grade,cert,counted,psa_status,psa_front').single();if(r.error){msg.textContent='Could not save. Try again.';return}SLABS.push(r.data);mileCheck();slabAsk()}
  else{SLABS.push(Object.assign({id:'g'+Date.now()},row));gSave();paintAcct();nudge()}
  SLABFORM='';setTimeout(sellAsk,2500);if(row.counted){const k=ck(row.card_id,row.printing,row.edition,'have');await setItem(c,row.printing,row.edition,'have',(COLL.get(k)||0)+1)}renderMyColl(c);refreshMarks()}
async function delSlab(c,id){const i=SLABS.findIndex(s=>String(s.id)===id);if(i<0)return;const [old]=SLABS.splice(i,1);renderMyColl(c);refreshMarks();
  const unhave=()=>{if(!old.counted)return;const k=ck(old.card_id,old.printing,old.edition,'have');return setItem(c,old.printing,old.edition,'have',Math.max(0,(COLL.get(k)||0)-1))};
  if(!ME){gSave();await unhave();paintAcct();return}const r=await sb.from('collection_slabs').delete().eq('id',old.id);if(r.error){SLABS.splice(i,0,old);renderMyColl(c);refreshMarks();return}await unhave();if(VENDOR&&vMatch(old)){toast('That slab’s listing was taken down too.');loadVendor()}}
async function toggleSlabsHave(){const v=!slabsHave();if(!ME){GSH=v;gSave();renderMine();return}if(!MYP)return;const r=await sb.from('profiles').update({slabs_count_as_haves:v}).eq('id',ME.id).select().maybeSingle();if(!r.error&&r.data)MYP=r.data;renderMine()}
function collClick(t,e){
  if(t.dataset.auth){e.preventDefault();openAuth(t.dataset.auth)}
  else if(t.dataset.authclose!=null)$('#authov').hidden=true;
  else if(t.dataset.signout!=null)sb&&sb.auth.signOut();
  else if(t.dataset.ctax!=null){try{localStorage.setItem('jcta',String(Date.now()))}catch(_){}$('#ctaband').hidden=true}
  else if(t.dataset.slabadd!=null){const c=list[sel];if(!c)return;SLABFORM=cid(c);renderMyColl(c);const g=$('#slabf [name=gr]');if(g)g.focus()}
  else if(t.dataset.slabcancel!=null){const c=list[sel];SLABFORM='';if(c)renderMyColl(c)}
  else if(t.dataset.slabsave!=null){const c=list[sel];if(c)saveSlab(c)}
  else if(t.dataset.slabdel!=null){const c=list[sel];if(c)delSlab(c,t.dataset.slabdel)}
  else if(t.dataset.have!=null||t.dataset.want!=null){const c=list[sel];if(!c)return;const [p,ed]=combos(c)[+(t.dataset.have??t.dataset.want)];
    if(t.dataset.have!=null){const k=ck(cid(c),p,ed,'have');setItem(c,p,ed,'have',Math.max(0,(COLL.get(k)||0)+ +t.dataset.d))}
    else{const k=ck(cid(c),p,ed,'want');setItem(c,p,ed,'want',COLL.has(k)?0:1)}}
  else if(t.dataset.mtab){MTAB=t.dataset.mtab;MISS='';/* My collection's header holds the Slabs-only sell box, so redraw it whole (Dec 17 2026) */VIEW==='mine'||!LAST?renderMine():listView(...LAST)}
  else if(t.dataset.miss!=null){MISS=MISS===t.dataset.miss?'':t.dataset.miss;listView(...LAST)}
  else if(t.dataset.redosetup!=null)redoSetup();
  else if(t.dataset.share!=null)toggleShare();
  else if(t.dataset.showslabs!=null)toggleShowSlabs();
  else if(t.dataset.nmsave!=null){const i=$('#nmin');saveName(i?i.value:'')}
  else if(t.dataset.nmedit!=null){NMEDIT=true;renderMine();const i=$('#nmin');if(i){i.focus();i.select()}}
  else if(t.dataset.nmcancel!=null){NMEDIT=false;renderMine()}
  else if(t.dataset.igsave!=null){const i=$('#igin');saveIg(i?i.value:'')}
  else if(t.dataset.igedit!=null){IGEDIT=true;renderMine();const i=$('#igin');if(i)i.focus()}
  else if(t.dataset.igcancel!=null){IGEDIT=false;renderMine()}
  else if(t.dataset.igdel!=null)saveIg(null);
  else if(t.dataset.favedit!=null){FAVEDIT=true;renderMine()}
  else if(t.dataset.favcancel!=null){FAVEDIT=false;renderMine()}
  else if(t.dataset.avpick!=null){e.preventDefault();saveAv(t.dataset.avpick)}
  else if(t.dataset.favpick!=null){e.preventDefault();saveFav(t.dataset.favpick)}
  else if(t.dataset.slabhave!=null)toggleSlabsHave();
  else if(t.dataset.export!=null)exportColl();
  else if(t.dataset.copy!=null){navigator.clipboard&&navigator.clipboard.writeText(t.dataset.copy).then(()=>{t.textContent='Copied'})}}
let MTAB='have';
function cardsWith(kind,src){const ids=new Set();for(const k of src.keys()){const a=k.split('|');if(a[3]===kind)ids.add(a[0])}return D.cards.filter(c=>ids.has(cid(c)))}
function progress(src){const have=new Set();for(const k of src.keys()){const a=k.split('|');if(a[3]==='have')have.add(a[0])}
  return D.sets.map(s=>{const n=D.cards.filter(c=>c.s===s.id&&have.has(cid(c))).length;return {s,n}}).filter(x=>x.n)}
let MISS='',LAST=null;
// My collection sort & filter (2026-11-27). PLACEHOLDER choices for David: default sort is Set & number (binder order);
// filters are search, set, rarity, card type, plus version (foil / 1st Edition) on Haves & Wants and grader on Slabs.
// Set and rarity menus only list what's in the tab. Choices stay put while you move around the site, until a reload.
let CF={q:'',set:'',rar:'',type:'',ver:'',sort:'',tab:''},MCTX=null;
// Foil test for a saved printing, shared by the overview count and the Foil/Non-foil filter (David, Dec 2): every Super Rare is foil.
// Promos are left as non-foil for now (printing "Promo" says nothing about foil; David to review).
const isFoilP=p=>/foil|Super Rare|Gold|Full art/i.test(p||'');
const CVER=[['fo','Foil'],['nf','Non-foil'],['st','1st Edition'],['un','Unlimited']];
function cfSorts(){const a=[['','Set & number'],['px-d','Market value: high to low'],['px','Market value: low to high'],['name','Name A–Z'],['name-d','Name Z–A'],['rar-d','Rarity: high to low'],['rar','Rarity: low to high'],['set-d','Newest sets first']];
  if(MTAB==='have')a.push(['qty-d','Most copies']);if(MTAB==='slab')a.push(['grade-d','Highest grade']);return a}
function cfInfo(src){const kind=MTAB==='want'?'want':'have',m=new Map();for(const [k,q] of src){const a=k.split('|');if(a[3]!==kind||(kind==='have'&&!q))continue;
  const o=m.get(a[0])||{fo:0,nf:0,st:0,un:0,q:0},n=kind==='have'?q:1;if(isFoilP(a[1]))o.fo+=n;else o.nf+=n;if(/1st/.test(a[2]))o.st+=n;else o.un+=n;o.q+=n;m.set(a[0],o)}return m}
const gradeNum=g=>{const v=parseFloat(String(g||'').replace(/[^\d.]/g,''));return isNaN(v)?-1:v};
function cfApply(items,src,SL){const f=CF,info=MTAB==='slab'?null:cfInfo(src);const ws=f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let out=items.filter(c=>{if(f.set&&c.s!==f.set)return false;if(f.rar&&c.src!==f.rar)return false;if(f.type&&c.t!==f.type)return false;
    if(f.ver){if(MTAB==='slab'){if(!SL.some(x=>x.card_id===cid(c)&&x.grader===f.ver))return false}else{const o=info.get(cid(c));if(!o||!o[f.ver])return false}}
    if(ws.length){const h=hayOf(c);if(!ws.every(w=>numHit(w,c.n)||h.includes(w)))return false}return true});
  const k=f.sort;if(!k)return out;
  if(k==='qty-d'){const ix=new Map(out.map((c,i)=>[c,i]));return out.slice().sort((x,y)=>((info.get(cid(y))||{}).q||0)-((info.get(cid(x))||{}).q||0)||ix.get(x)-ix.get(y))}
  if(k==='grade-d'){const best=new Map();SL.forEach(x=>best.set(x.card_id,Math.max(best.get(x.card_id)??-1,gradeNum(x.grade))));const ix=new Map(out.map((c,i)=>[c,i]));return out.slice().sort((x,y)=>(best.get(cid(y))??-1)-(best.get(cid(x))??-1)||ix.get(x)-ix.get(y))}
  const keep=S.sort;S.sort=k;try{out=sorted(out)}finally{S.sort=keep}return out}
function cfBar(base,SL){if(MTAB==='lists'||base.length<2&&!cfOn())return '';
  const cnt=(f)=>{const m=new Map();base.forEach(c=>{const v=f(c);if(v)m.set(v,(m.get(v)||0)+1)});return m};
  const sets=cnt(c=>c.s),rars=cnt(c=>c.src),types=cnt(c=>c.t);
  const opt=(v,l,on)=>`<option value="${esc(v)}"${on===v?' selected':''}>${esc(l)}</option>`;
  const sel=(k,lbl,all,opts)=>`<label class="cfsel${CF[k]?' on':''}"><span>${lbl}</span><select data-cf="${k}">${opt('',all,CF[k])}${opts.join('')}</select></label>`;
  const setOpts=D.sets.filter(s=>sets.has(s.id)).map(s=>opt(s.id,setLabel(s)+' · '+s.name+' ('+sets.get(s.id)+')',CF.set));
  const rarOpts=Object.keys(RORD).sort((a,b)=>RORD[b]-RORD[a]).filter(r=>rars.has(r)).map(r=>opt(r,(RNAME[r]||r)+' ('+rars.get(r)+')',CF.rar));
  const typeOpts=TYPE_ORD.filter(t=>types.has(t)).map(t=>opt(t,t+' ('+types.get(t)+')',CF.type));
  const verOpts=MTAB==='slab'?GRADERS.filter(g=>SL.some(x=>x.grader===g)).map(g=>opt(g,g,CF.ver)):CVER.map(([v,l])=>opt(v,l,CF.ver));
  return `<div class="cfbar"><input id="cfq" type="search" placeholder="Search your ${MTAB==='slab'?'slabs':MTAB==='want'?'wants':'cards'}" value="${esc(CF.q)}" autocomplete="off" aria-label="Search this tab">
  ${sel('set','Set','All sets',setOpts)}${sel('rar','Rarity','All rarities',rarOpts)}${types.size>1||CF.type?sel('type','Type','All types',typeOpts):''}${sel('ver',MTAB==='slab'?'Grader':'Version',MTAB==='slab'?'All graders':'All versions',verOpts)}
  <label class="cfsel cfsort"><span>Sort</span><select data-cf="sort">${cfSorts().map(([v,l])=>opt(v,l,CF.sort)).join('')}</select></label>
  <span class="cfn mt" id="cfn">${cfCount()}</span>${cfOn()?'<button type="button" class="clear" data-cfreset>Clear</button>':''}</div>`}
const cfOn=()=>!!(CF.q.trim()||CF.set||CF.rar||CF.type||CF.ver);
const cfCount=()=>cfOn()&&MCTX?`Showing ${list.length.toLocaleString()} of ${MCTX.n.toLocaleString()}`:'';
// Edit right in My collection (feedback Dec 5: removing a card and setting its condition meant opening each card page).
// Haves: each version you own gets − / + , × to remove it, and a condition picker per copy. Wants: × to remove.
// Remove has Undo. Changes save the same way as the card page editor (setItem), without the progress/sell prompts.
function mEdit(c,i){const id=cid(c),cs=combos(c),lab=(p,e)=>esc(p)+(e?' · '+esc(e.replace(/^1st Edition$/,'1st').replace(/^Unlimited$/,'Unl')):'');
  if(MTAB==='want')return cs.map(([p,e],j)=>COLL.has(ck(id,p,e,'want'))?`<div class="mer"><span class="mel" title="${lab(p,e)}">♡ ${lab(p,e)}</span><button type="button" class="mx" data-mw="${i}" data-mj="${j}" aria-label="Remove ${esc(c.name)} ${lab(p,e)} from your wants" title="Remove from wants">×</button></div>`:'').join('').replace(/^(.+)$/s,'<div class="medit">$1</div>');
  if(MTAB!=='have')return '';
  return cs.map(([p,e],j)=>{const k=ck(id,p,e,'have'),h=COLL.get(k)||0;if(!h)return '';const cd=condsOf(k);
    return `<div class="mver"><div class="mer"><span class="mel" title="${lab(p,e)}">${lab(p,e)}</span><span class="step on sm" aria-label="How many you have"><button type="button" data-mh="${i}" data-mj="${j}" data-d="-1" aria-label="One less">−</button><b>${h}</b><button type="button" data-mh="${i}" data-mj="${j}" data-d="1" aria-label="One more">+</button></span><button type="button" class="mx" data-mx="${i}" data-mj="${j}" aria-label="Remove ${esc(c.name)} ${lab(p,e)} from your collection" title="Remove from collection">×</button></div>
    <div class="cnds">${cd.slice(0,CMAX).map((v,x)=>`<select class="cnd" data-mc="${i}" data-mj="${j}" data-ci="${x}" aria-label="Condition of copy ${x+1}">${CONDL.map(([o,l])=>`<option value="${o}"${o===v?' selected':''} title="${l}">${o}</option>`).join('')}</select>`).join('')}${cd.length>CMAX?`<span class="mt">+${cd.length-CMAX} more</span>`:''}</div></div>`}).join('').replace(/^(.+)$/s,'<div class="medit">$1</div>')}
let MITEMS=[];
function mRefresh(){if(VIEW==='mine'&&LAST)listView(...LAST)}
document.addEventListener('click',e=>{const t=e.target.closest('[data-mh],[data-mx],[data-mw]');if(!t)return;e.preventDefault();
  const c=MITEMS[+(t.dataset.mh??t.dataset.mx??t.dataset.mw)];if(!c)return;const [p,ed]=combos(c)[+t.dataset.mj]||[];if(p==null)return;
  const lab=esc(c.name)+' · '+esc(p)+(ed?' · '+esc(ed):'');
  if(t.dataset.mw!=null){setItem(c,p,ed,'want',0,null,true);mRefresh();qaToast('Removed from your wants: '+lab,()=>{setItem(c,p,ed,'want',1,null,true);mRefresh()});return}
  const k=ck(cid(c),p,ed,'have'),q=COLL.get(k)||0,was=condsOf(k);
  const nq=t.dataset.mx!=null?0:Math.max(0,q+ +t.dataset.d);if(nq===q)return;
  setItem(c,p,ed,'have',nq,null,true);mRefresh();
  if(!nq)qaToast('Removed from your collection: '+lab,()=>{setItem(c,p,ed,'have',q,was,true);mRefresh()})});
document.addEventListener('change',e=>{const t=e.target;if(!t.matches||!t.matches('select[data-mc]'))return;const c=MITEMS[+t.dataset.mc];if(!c)return;
  const [p,ed]=combos(c)[+t.dataset.mj]||[];if(p==null)return;const k=ck(cid(c),p,ed,'have'),a=condsOf(k);a[+t.dataset.ci]=t.value;setItem(c,p,ed,'have',COLL.get(k)||0,a,true)});
// Slab cut-outs (David, Dec 12 2026): every slab is drawn by Jonin (card scan in a clear case, grader-styled label) for PSA,
// BGS, CGC, TAG (SGC and Other get a plain label). Grader names are plain text, not their logos. Value comes from exact sales
// only (same card, printing, edition, grader, grade; average of the last 3, db/115); no exact sale = "No sales yet" plus the
// closest other grade as a hint, never counted in the total. Cert numbers never show on the label.
let SLV=new Map(),SLVK='';
async function loadSlabVals(force){if(!ME||!sbc()){SLV=new Map();SLVK='';return}const k=SLABS.map(x=>x.id).join();if(!force&&k===SLVK)return;SLVK=k;
  const r=await sb.rpc('my_slab_values');if(r.error)return;SLV=new Map((r.data||[]).map(x=>[x.id,x]));if(VIEW==='mine'&&MTAB==='slab')cfGridOnly(),slabStatPaint()}
const slabVal=(s,ro)=>ro?s:(s.id!=null&&SLV.get(s.id))||null;
const GWORD={'10':'Gem Mint','9.5':'Gem Mint','9':'Mint','8.5':'NM-MT+','8':'NM-MT','7.5':'NM+','7':'NM','6.5':'EX-MT+','6':'EX-MT','5.5':'EX+','5':'EX','4':'VG-EX','3':'VG','2':'Good','1.5':'Fair','1':'Poor'};
function gradeParts(g,grader){const m=String(g||'').trim().match(/^(\d+(?:\.\d+)?)\s*(.*)$/);if(!m)return [String(g||'').trim(),''];let w=m[2]||GWORD[m[1]]||'';
  if(!m[2]&&m[1]==='10'&&grader==='PSA')w='Gem MT';if(!m[2]&&m[1]==='10'&&grader==='BGS')w='Pristine';return [m[1],w]}
const PSHORT={'Super Rare':'SR','Promo':'Promo','Normal':'','Flat foil':'Foil','Diamond foil':'Diamond','Wavy foil':'Wavy','Spiral foil':'Spiral','Prism foil':'Prism'};
function slabArt(c,s){const g=['PSA','BGS','CGC','TAG'].includes(s.grader)?s.grader.toLowerCase():'oth';const set=D.byId[c.s]||{},yr=((set.rel||'').match(/(19|20)\d\d/)||[''])[0];
  const pr=PSHORT[s.printing]!=null?PSHORT[s.printing]:(s.printing||''),ed=/1st/.test(s.edition||'')?'1st Ed':/unl/i.test(s.edition||'')?'Unl':'';
  const [gn,gw]=gradeParts(s.grade,s.grader),pa=pArt(c,s.printing),img=pa?(pa.t||pa.i):(c.th||c.img);
  return `<div class="sbx sb-${g}"><div class="sbay"><div class="slab-l"><div class="sl-l"><span class="sl-g">${esc(s.grader==='Other'?'Graded':s.grader)}</span><span class="sl-y">${esc([yr,set.name].filter(Boolean).join(' '))}</span><span class="sl-n">${esc(c.name)}</span><span class="sl-no">${esc(['#'+c.n,pr,ed].filter(Boolean).join(' · '))}</span></div><div class="sl-r">${gw?`<span class="sl-w">${esc(gw)}</span>`:''}<span class="sl-gr">${esc(gn)}</span></div><span class="sl-bc"></span></div></div><div class="swin">${/^https:\/\//.test(img||'')?`<img src="${esc(img)}" alt="${esc(c.name)} ${esc(c.n)} in a ${esc(s.grader)} ${esc(s.grade)} slab" loading="lazy" decoding="async">`:''}</div></div>`}
// Real PSA photo instead of the drawn slab (David, Dec 18 2026): once a PSA slab's cert is verified, My collection and shared
// profiles show PSA's own photo of it (saved with the lookup, so no extra PSA calls). The pop-up gets a Back flip when PSA
// has a back photo (own collection only; shared profiles don't get the back yet). Unverified, BGS/CGC/TAG keep the drawn slab.
const psaSz=(u,size)=>String(u||'').replace(/^(https:\/\/d1htnxwo4o0jhw\.cloudfront\.net\/cert\/[^/]+\/)(?!(?:thumbnail|small|medium|large)\/)([^/]+)$/,'$1'+size+'/$2');
function slabPhoto(s,ro){const ver=ro?s.verified:s.psa_status==='verified',f=ro?s.front:s.psa_front;return s.grader==='PSA'&&ver&&/^https:\/\//.test(f||'')?f:''}
function slabFace(c,s,ro,big){const f=slabPhoto(s,ro);if(!f)return slabArt(c,s);const b=!ro&&/^https:\/\//.test(s.psa_back||'')?s.psa_back:'',sz=big?'large':'medium';
  return `<div class="sph"><img src="${esc(psaSz(f,sz))}" alt="${esc(c.name)} ${esc(c.n)} ${esc(s.grader)} ${esc(s.grade)} slab, PSA photo" loading="lazy" decoding="async">${big&&b?`<button type="button" class="sph-bk" data-slflip data-f="${esc(psaSz(f,sz))}" data-b="${esc(psaSz(b,sz))}" aria-pressed="false" aria-label="Show the back of the slab">Back</button>`:''}</div>`}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-slflip]');if(!b)return;e.preventDefault();e.stopPropagation();
  const on=b.getAttribute('aria-pressed')!=='true',im=b.parentNode.querySelector('img');if(im)im.src=b.getAttribute(on?'data-b':'data-f');
  b.setAttribute('aria-pressed',String(on));b.textContent=on?'Front':'Back';b.setAttribute('aria-label',on?'Show the front of the slab':'Show the back of the slab')});
function slabInfo(c,s,ro){const v=slabVal(s,ro),ver=ro?s.verified:s.psa_status==='verified';
  const val=!ME&&!ro?`<div class="sv none"><b>Value</b><span>Sign up free to see what it’s worth</span></div>`:!v?`<div class="sv none"><b>…</b></div>`:v.value!=null?`<div class="sv"><b>${money(+v.value)}</b><span>value · from ${plural(Math.min(v.n,3),'sale')} at ${esc(s.grader+' '+s.grade)}</span></div>`:`<div class="sv none"><b>No sales yet at ${esc(s.grader+' '+s.grade)}</b><span>not counted in slab value</span></div>`;
  const last=v&&v.last_price!=null?`<div class="sls">Last sold <b>${money(+v.last_price)}</b> · ${esc(shortDate(v.last_at))}${v.last_url?` · <a href="${esc(v.last_url)}${/ebay\./.test(v.last_url)?(v.last_url.includes('?')?'&amp;':'?')+epnTag('slab',cid(c)):''}" target="_blank" rel="noopener sponsored">${/ebay\./.test(v.last_url)?'eBay':'View'} ↗</a>`:''}</div>`:v&&v.near_price!=null?`<div class="sls near">Closest: ${esc(v.near_grader+' '+v.near_grade)} sold <b>${money(+v.near_price)}</b> · ${esc(shortDate(v.near_at))}</div>`:'';
  return `<div class="scell">${slabPhoto(s,ro)?`<div class="sart">${slabFace(c,s,ro,true)}</div>`:`<a class="sart" href="${cardUrl(c)}">${slabArt(c,s)}</a>`}<div class="sinf"><span class="schip">${esc(s.grader+' '+s.grade)}${ver?' ✓':''}</span><a class="scn" href="${cardUrl(c)}">${esc(c.name)}</a><div class="mt">${esc(setName(c.s))} · ${esc(c.n)}<br>${esc(s.printing||'')}${s.edition?' · '+esc(s.edition):''}</div>${val}${last}<a class="sopen" href="${cardUrl(c)}">Open card page →</a></div></div>`}
// Slab grid (David, Dec 12 2026): the grid shows only the slab and its price (when we have one); tapping a slab opens
//   slabInfo() in a pop-up with the grade, card, printing, value and last sale.
function slabCell(c,s,ro,i){const v=slabVal(s,ro),pr=(ME||ro)&&v&&v.value!=null?`<span class="sprice">${money(+v.value)}</span>`:'';
  return `<div class="scell" role="button" tabindex="0" data-slabview="${i}" aria-label="${esc(c.name+' '+s.grader+' '+s.grade)}, show details"><div class="sart">${slabFace(c,s,ro,false)}</div>${pr}</div>`}
function slabModal(i){const s=MCTX&&MCTX.SL[+i];if(!s)return;const c=D.cards.find(x=>cid(x)===s.card_id);if(!c)return;slabModalClose();
  const m=document.createElement('div');m.className='slmod';m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');m.setAttribute('aria-label',c.name+' slab');
  m.innerHTML=`<div class="slmodb"><button type="button" class="x" data-slabx aria-label="Close">×</button>${slabInfo(c,s,MCTX.ro)}${MCTX.ro?'':slabSellRow(s)+`<button type="button" class="slrm" data-slabrm="${esc(s.id)}">Remove from collection</button>`}</div>`;
  m.addEventListener('click',e=>{if(e.target===m||e.target.closest('[data-slabx]'))slabModalClose()});document.body.appendChild(m);m.querySelector('[data-slabx]').focus()}
// Sell from the slab itself (David, Dec 17 2026): your own slab's pop-up has List for sale (opens the same listing step as
// Quick add) or, once listed, its status and Manage (the slab row form on My collection → Slabs).
function slabSellRow(s){if(!ME||String(s.id).startsWith('g'))return '';const f=VENDOR&&vMatch(s);
  if(f){const exp=f.status==='live'&&!f.live;return `<div class="slsell"><span class="vsst${exp?' vsx':''}" style="margin:0">${f.status==='pending'?'Listed · waiting for Jonin':exp?'Listing expired':'For sale · '+vMoney(f.price)}</span><button type="button" class="pill" data-slabmanage="${esc(s.id)}">Manage</button></div>`}
  return `<div class="slsell"><button type="button" class="slsb" data-slabsell="${esc(s.id)}">List for sale</button></div>`}
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-slabsell],[data-slabmanage]');if(!t)return;const id=t.dataset.slabsell||t.dataset.slabmanage;slabModalClose();
  if(t.dataset.slabsell!=null){const s=SLABS.find(x=>String(x.id)===id);if(s&&window.JoninBulkUI)window.JoninBulkUI.sell([s])}
  else{MTAB='slab';VSELL=id;VSMSG='';if(VIEW!=='mine')location.hash='mine';else renderMine();setTimeout(()=>{const b=document.querySelector('[data-vsf="'+id+'"]');if(b)b.scrollIntoView({block:'center'})},60)}});
// Remove a slab from its pop-up on My collection → Slabs (David, Dec 17 2026): no "are you sure", just Undo, like cards.
// Undo adds it back as a new slab (same card, version, grade, cert); a listing that was taken down stays down.
async function reAddSlab(c,o){const row={card_id:o.card_id,printing:o.printing,edition:o.edition||'',grader:o.grader,grade:o.grade,cert:o.cert||null,counted:!!o.counted};
  if(ME){const r=await sb.from('collection_slabs').insert(row).select('id,card_id,printing,edition,grader,grade,cert,counted,psa_status,psa_front').single();if(r.error){toast('Could not add it back. Try again.');return}SLABS.push(r.data)}
  else{SLABS.push(Object.assign({id:'g'+Date.now()},row));gSave();paintAcct()}
  if(row.counted){const k=ck(row.card_id,row.printing,row.edition,'have');await setItem(c,row.printing,row.edition,'have',(COLL.get(k)||0)+1,null,true)}refreshMarks();mRefresh()}
document.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-slabrm]');if(!t)return;const id=t.dataset.slabrm;slabModalClose();
  const o=SLABS.find(x=>String(x.id)===id);if(!o)return;const c=D.cards.find(x=>cid(x)===o.card_id);if(!c)return;const snap=Object.assign({},o);
  await delSlab(c,id);if(SLABS.some(x=>String(x.id)===id)){toast('Could not remove it. Check your connection and try again.');return}mRefresh();
  qaToast('Removed slab: '+esc(c.name)+' · '+esc(o.grader)+' '+esc(o.grade),()=>reAddSlab(c,snap))});
function slabModalClose(){const m=document.querySelector('.slmod');if(m)m.remove()}
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-slabview]');if(t)slabModal(t.dataset.slabview)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')slabModalClose();const t=e.target;if((e.key==='Enter'||e.key===' ')&&t&&t.dataset&&t.dataset.slabview!=null){e.preventDefault();slabModal(t.dataset.slabview)}});
function slabTotal(SL,ro){let t=0,n=0;SL.forEach(s=>{const v=slabVal(s,ro);if(v&&v.value!=null){t+=+v.value;n++}});return {t,n}}
function slabStat(SL,ro){if(!ro&&!ME)return signStat('Slab value');const {t,n}=slabTotal(SL,ro);return `<div class="vstat" id="slabv"><b>${n?'≈ '+money(t):'–'}</b><span>slab value · ${n} of ${SL.length} priced</span></div>`}
function slabStatPaint(){const el=$('#slabv');if(el&&MCTX)el.outerHTML=slabStat(MCTX.SL,MCTX.ro)}
function mGrid(items,SL,ro,total){if(!cfOn())total=0;MITEMS=items;const g=$('#mgrid');if(g)g.classList.toggle('slabgrid',MTAB==='slab'&&items.length>0);
  return items.length?items.map((c,i)=>{if(MTAB!=='slab'){const ed=ro?'':mEdit(c,i),oc=MCTX?ownCard(c,MCTX.src,MTAB==='want'?'want':'have'):c;return ed?`<div class="mcell">${tile(oc,i)}${ed}</div>`:tile(oc,i)}
    return SL.filter(x=>x.card_id===cid(c)).map(s=>slabCell(c,s,ro,SL.indexOf(s))).join('')}).join(''):total?`<p class="empty">No cards match these filters. <button type="button" class="clear" data-cfreset>Clear filters</button></p>`:`<p class="empty">${ro?'Nothing here yet.':MTAB==='slab'?'No slabs yet. Open any card and tap + Add a slab.':MTAB==='have'?'No cards yet. Open any card and use + to add the printings you have.':'No wants yet. Open any card and tap ♡ Want.'}</p>`}
function cfGridOnly(){if(!MCTX||!LAST)return;const el=$("#mgrid");if(!el)return listView(...LAST);
  const ids=new Set(MCTX.SL.map(x=>x.card_id));const base=MTAB==='slab'?D.cards.filter(c=>ids.has(cid(c))):cardsWith(MTAB,MCTX.src);
  list=cfApply(base,MCTX.src,MCTX.SL);el.innerHTML=mGrid(list,MCTX.SL,MCTX.ro,base.length);const n=$('#cfn');if(n)n.textContent=cfCount();
  const bar=document.querySelector('.cfbar');if(bar){const has=bar.querySelector('[data-cfreset]');if(cfOn()&&!has)bar.insertAdjacentHTML('beforeend','<button type="button" class="clear" data-cfreset>Clear</button>');else if(!cfOn()&&has)has.remove()}}
let CFT=0;
document.addEventListener('input',e=>{if(e.target&&e.target.id==='cfq'){CF.q=e.target.value;clearTimeout(CFT);CFT=setTimeout(cfGridOnly,120)}});
document.addEventListener('change',e=>{const k=e.target&&e.target.dataset&&e.target.dataset.cf;if(!k||!LAST)return;CF[k]=e.target.value;listView(...LAST)});
document.addEventListener('click',e=>{if(e.target.closest('[data-cfreset]')){CF=Object.assign(CF,{q:'',set:'',rar:'',type:'',ver:''});if(LAST)listView(...LAST)}});

// Jonin Club collection tools (David, 2026-11-26): collection value, spreadsheet export, profile badge.
// Value: each have is priced by the Raw estimate of its exact version (printing + edition); if that version has no
//   estimate, the same printing in any edition is used (PLACEHOLDER fallback). Slabs use the same grader + grade, exact
//   version first, then any edition (PLACEHOLDER). Copies with no matching estimate are left out and counted as unpriced.
function estFor(card,printing,edition,grader,grade){const rows=(EST&&EST.get(card))||[];const g=grader||'Raw';
  const ok=r=>(r.grader||'Raw')===g&&(g==='Raw'||String(r.grade||'')===String(grade||''))&&r.printing===printing;
  const ed=x=>x||'Unlimited';return rows.find(r=>ok(r)&&ed(r.edition)===ed(edition))||rows.filter(ok).sort((a,b)=>b.sales_count-a.sales_count)[0]||null}
function collValue(src){let raw=0,rawN=0,rawAll=0,sl=0,slN=0;const per=new Map();
  for(const [k,q] of src){const a=k.split('|');if(a[3]!=='have'||!q)continue;rawAll+=q;const cs=src===COLL?condsOf(k):Array(q).fill('NM');for(const cd of cs){const e=estCond(a[0],a[1],a[2],cd);if(e){raw+=+e.estimate;rawN++;per.set(a[0],(per.get(a[0])||0)+(+e.estimate))}}}
  for(const x of SLABS){const e=estFor(x.card_id,x.printing,x.edition,x.grader,x.grade);if(e){sl+=+e.estimate;slN++;per.set(x.card_id,(per.get(x.card_id)||0)+(+e.estimate))}}
  return {raw,rawN,rawAll,sl,slN,slAll:SLABS.length,per}}
// Free collection value (David, 2026-11-27): signed-in members who aren't in Jonin Club get the totals from
// my_collection_value() (db/037) — same pricing rules as collValue, but the per-card estimates stay Club.
// Signed-out visitors see a sign-up prompt in its place. Refetched ~1.5s after the collection changes so saves land first.
let FCV=null,FCVK='',FCVT=0;
function freeCV(){if(!ME||MEMBER||!sbc())return null;const k=[...COLL].map(([a,q])=>a+q).join()+'|'+[...CONDS].map(([a,c])=>a+c).join()+'|'+SLABS.map(x=>x.id||x.card_id).join();
  if(k===FCVK)return FCV;FCVK=k;clearTimeout(FCVT);FCVT=setTimeout(()=>sb.rpc('my_collection_value').then(r=>{if(r.error||!ME||MEMBER)return;FCV=(r.data||[])[0]||null;if(LAST)listView(...LAST)}).catch(()=>{}),1500);return FCV}
const freeStat=(l,v,n,all)=>v!=null?`<div class="vstat" title="Estimated from recent sales. ${n} of ${all} priced."><b>≈ ${money(v)}</b><span>${l} · ${n} of ${all} priced</span></div>`:`<div class="vstat"><b>…</b><span>${l}</span></div>`;
const signStat=l=>`<button type="button" class="lstat" onclick="openAuth('up')"><b>+</b><span>${l} · Sign up free</span></button>`;
const lockStat=l=>`<a class="lstat" href="/club/"><b><svg class="jstar" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.5l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg></b><span>${l} · Jonin Club</span></a>`;
// #1 Shinobi (David, Dec 12 2026; db/118): automatic title for #1 on the scroll leaderboard, shown beside any custom title
const topHtml=on=>on?'<span class="ptitle ptop" title="#1 on the scroll leaderboard"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18.5h18l1-11-5.5 4.5L12 4.5 7.5 12 2 7.5z"/></svg> #1 Shinobi</span>':'';
const titleHtml=t=>t?'<span class="ptitle" title="Special Jonin title"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h11l4 5.2L12 20.8 2.5 8.7z M2.5 8.7h19 M9 3.5 7.6 8.7 12 20.8l4.4-12.1L15 3.5"/></svg> '+esc(t)+'</span>':'';
const badgeHtml=b=>b==='founding'?'<span class="pbadge fnd2" title="Here before Jonin went free"><svg class="jstar" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.5l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg> Founding member</span>':b==='premium'?'<span class="pbadge" title="Jonin Club member"><svg class="jstar" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.5l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg> Club member</span>':'';
function csvCell(v){v=v==null?'':String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}
function exportColl(){if(!MEMBER)return;const byId=new Map(D.cards.map(c=>[cid(c),c])),rows=[['Type','Set','Set name','Number','Name','Rarity','Printing','Edition','Condition','Qty','Grader','Grade','Cert','Estimate each','Estimated value']];
  const info=id=>{const c=byId.get(id)||{};return [c.s?setLabel(D.byId[c.s]||{id:c.s,kind:''}):'',c.s?setName(c.s):'',c.n||id,c.name||'',RNAME[c.src]||c.r||'']};
  const num=v=>v==null?'':(+v).toFixed(2);
  for(const [k,q] of COLL){const a=k.split('|');if(!q&&a[3]==='have')continue;if(a[3]!=='have'){rows.push(['Want',...info(a[0]),a[1],a[2],'','','','','','',''].slice(0,15));continue}
    const by={};condsOf(k).forEach(cd=>by[cd]=(by[cd]||0)+1);for(const [cd,n] of Object.entries(by)){const e=estCond(a[0],a[1],a[2],cd);rows.push(['Have',...info(a[0]),a[1],a[2],cd,n,'','','',e?num(e.estimate):'',e?num(e.estimate*n):''])}}
  for(const x of SLABS){const e=estFor(x.card_id,x.printing,x.edition,x.grader,x.grade);rows.push(['Slab',...info(x.card_id),x.printing,x.edition,'',1,x.grader,x.grade,x.cert||'',e?num(e.estimate):'',e?num(e.estimate):''])}
  const blob=new Blob(['﻿'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='jonin-collection-'+new Date().toISOString().slice(0,10)+'.csv';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}
function collStats(src){let copies=0,first=0,foil=0;const have=new Set(),want=new Set();
  for(const [k,q] of src){const a=k.split('|');if(a[3]==='have'){have.add(a[0]);copies+=q;if(/1st/.test(a[2]))first+=q;if(isFoilP(a[1]))foil+=q}else if(a[3]==='want')want.add(a[0])}
  const per=D.sets.map(s=>{const all=D.cards.filter(c=>c.s===s.id);const n=all.filter(c=>have.has(cid(c))).length;return {s,n,t:all.length,miss:all.filter(c=>!have.has(cid(c)))}}).filter(x=>x.n);
  return {have,want,copies,first,foil,per,done:per.filter(x=>x.n>=x.t).length}}
// Pack progress line (Dec 21 2026): booster and blister counts from /sealed/checklist/, linking to it. Guests: this device's packs.
let PACKS=null,PACKQ=false,PACKH=null,PACKU='';const GSKEY='jonin_guest_sealed_v1';
const gSealed=()=>{try{const g=JSON.parse(localStorage.getItem(GSKEY)||'{}');return g&&typeof g==='object'?g:{}}catch(_){return {}}};
function packLoad(){const u=ME?ME.id:'guest';if(PACKQ||(PACKS&&PACKH&&PACKU===u))return;PACKQ=true;
  Promise.all([PACKS||fetch('/sealed/checklist/packs.json').then(r=>{if(!r.ok)throw 0;return r.json()}),ME?sb.from('collection_sealed').select('product_id,qty').eq('kind','have').then(r=>{if(r.error)throw r.error;return r.data||[]}):Object.entries(gSealed()).map(([product_id,qty])=>({product_id,qty}))])
  .then(([p,h])=>{PACKS=p;PACKH=new Set(h.filter(x=>x.qty>0).map(x=>x.product_id));PACKU=u;PACKQ=false;if(VIEW==='mine'&&LAST)listView(...LAST)}).catch(()=>{setTimeout(()=>{PACKQ=false},20000)})}
function packLine(){packLoad();if(!PACKS||!PACKH||PACKU!==(ME?ME.id:'guest'))return '';const n=k=>(PACKS[k]||[]).filter(x=>PACKH.has(x)).length;
  return `<a class="ckrow" href="/sealed/checklist/"><span>Booster packs <b>${n('booster_pack')} / ${PACKS.booster_pack.length}</b></span><span>Blisters <b>${n('blister_pack')} / ${PACKS.blister_pack.length}</b></span><span class="go">Pack checklist →</span></a>`}
// Packs tapped on the pack checklist before signing in move into the account (the larger count wins).
async function mergeGuestSealed(){const g=gSealed(),ids=Object.keys(g).filter(k=>g[k]>0);if(!ids.length||!ME)return;const u=ME.id;
  const h=await sb.from('collection_sealed').select('product_id,qty').eq('kind','have');if(h.error)return;const cur=new Map((h.data||[]).map(x=>[x.product_id,x.qty]));
  const rows=ids.filter(k=>g[k]>(cur.get(k)||0)).map(k=>({user_id:u,product_id:k,kind:'have',qty:Math.min(999,g[k]),edition:'',updated_at:new Date().toISOString()}));
  if(rows.length){const r=await sb.from('collection_sealed').upsert(rows);if(r.error)return}
  try{localStorage.removeItem(GSKEY)}catch(_){}PACKH=null;if(rows.length)toast('Saved '+plural(rows.length,'pack')+' from this device to your account.')}
function listView(el,title,src,ro){LAST=[el,title,src,ro];const st=collStats(src);const ms=MISS&&MTAB==='have'?st.per.find(x=>x.s.id===MISS):null;if(!ms)MISS='';
  const SL=ro?VSLABS:SLABS;if(ro&&(MTAB==='lists'||(MTAB==='slab'&&!SL.length)))MTAB='have';const slabIds=new Set(SL.map(x=>x.card_id));
  if(CF.tab!==MTAB){CF.tab=MTAB;CF.ver='';if(/qty|grade/.test(CF.sort))CF.sort=''}const base=ms?ms.miss:MTAB==='slab'?D.cards.filter(c=>slabIds.has(cid(c))):cardsWith(MTAB,src);const items=ms||MTAB==='lists'?base:cfApply(base,src,SL);list=items;MCTX={src,SL,ro,n:base.length};
  const stat=(n,l)=>`<div><b>${n.toLocaleString()}</b><span>${l}</span></div>`;const cv=!ro&&MEMBER&&EST?collValue(src):null;let fcv=null;
  el.innerHTML=`${title}
  <div class="row"><button class="pill" data-mtab="have" aria-pressed="${MTAB==='have'}">Haves · ${st.have.size}</button><button class="pill" data-mtab="want" aria-pressed="${MTAB==='want'}">Wants · ${st.want.size}</button>${ro?(SL.length?`<button class="pill" data-mtab="slab" aria-pressed="${MTAB==='slab'}">Slabs · ${SL.length}</button>`:''):`<button class="pill" data-mtab="slab" aria-pressed="${MTAB==='slab'}">Slabs · ${SLABS.length}</button><button class="pill" data-mtab="lists" aria-pressed="${MTAB==='lists'}">Lists${ME?' · '+LISTS.length:''}</button>${ME?(MEMBER?'<button type="button" class="clear mexp" data-export title="Haves, wants and slabs with versions, grades and estimated values. Opens in Excel or Google Sheets.">⤓ Download CSV</button>':'<a class="clear mexp" href="/club/"><svg class="jstar" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.5l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg> Export CSV with Jonin Club</a>'):''}`}</div>${MTAB==='lists'&&!ro?listsPane():''}
  ${MTAB==='want'&&!ro?wantAlertBar():''}
  ${MTAB==='slab'&&!ro?`<button type="button" class="shv" data-slabhave aria-pressed="${slabsHave()}"><span class="bx" aria-hidden="true">${slabsHave()?'✓':''}</span><span title="Adding a slab adds 1 to that version’s haves; removing it takes 1 away.">Count my slabs as haves and toward set completion</span></button>`:''}
  ${MTAB==='slab'&&SL.length?`<div class="cstats">${stat(SL.length,'slabs')}${stat(slabIds.size,'different cards')}${GRADERS.filter(g=>SL.some(x=>x.grader===g)).map(g=>stat(SL.filter(x=>x.grader===g).length,g)).join('')}${slabStat(SL,ro)}</div>`:''}
  ${MTAB==='have'&&st.have.size?`<div class="cstats">${stat(st.have.size,'different cards')}${stat(st.copies,'total copies')}${stat(st.first,'1st Edition copies')}${stat(st.foil,'foil copies')}${stat(st.per.length,'sets started')}${stat(st.done,'sets complete')}${ro?'':MEMBER&&EST?`<div class="vstat" title="Estimated from recent sales. ${cv.rawN} of ${cv.rawAll} copies have a price."><b>≈ ${money(cv.raw)}</b><span>estimated value · ${cv.rawN} of ${cv.rawAll} copies priced</span></div>`:ME&&!MEMBER?(fcv=freeCV(),freeStat('estimated value',fcv&&fcv.raw,fcv&&fcv.raw_n,fcv?fcv.raw_all:st.copies)):signStat('Collection value')}</div>`:''}
  ${MTAB==='have'&&st.per.length?`<div class="sp">${st.per.map(({s,n,t,miss})=>`<div class="spc${MISS===s.id?' on':''}"><button data-set="${esc(s.id)}" title="Browse this set"><span><b>${esc(setLabel(s))}</b> · ${esc(s.name)}</span><span class="mt">${n} / ${t} cards · ${Math.floor(n/t*100)}%</span><span class="bar2"><i style="width:${Math.min(100,n/t*100)}%"></i></span></button>${ro?'':`<button class="msb bdb" data-binder="${esc(s.id)}">▦ Check completion</button>`}${miss.length?`<button class="msb" data-miss="${esc(s.id)}" aria-pressed="${MISS===s.id}">${MISS===s.id?'Hide missing':'Missing · '+miss.length}</button>`:'<span class="msb done">Complete ✓</span>'}</div>`).join('')}</div>`:''}
  ${MTAB==='have'&&!ro?packLine():''}
  ${ms?`<div class="row misshead"><b>Missing from ${esc(setLabel(ms.s))} · ${esc(ms.s.name)}: ${plural(ms.miss.length,'card')}</b><button class="clear" data-copy="${esc(ms.miss.map(c=>c.n+'  '+c.name).join('\n'))}">Copy list</button>${ro?'':'<span class="mt">Open a card and tap ♡ Want to add it to your wants.</span>'}<button class="clear" data-miss="${esc(ms.s.id)}">Back to my haves</button></div>`:''}
  ${MTAB==='lists'&&!ro?'':`${ms?'':cfBar(base,SL)}${!ro&&!ms&&CF.set&&MTAB!=='want'?`<div class="row bdrow"><button type="button" class="pill" data-binder="${esc(CF.set)}">▦ Check ${esc(setName(CF.set))} completion</button><span class="mt">See every card in the set, with the ones you need greyed out.</span></div>`:''}<div class="grid${MTAB==='slab'&&items.length?' slabgrid':''}" id="mgrid">${mGrid(items,SL,ro,base.length)}</div>`}`}
// Want-list alerts (David, 2026-12-02): Club members see a one-click "Alert me on my Wants" bar on the Wants tab while any
// Prompt after adding a Want (David, Dec 5 2026): "Get pinged when it's listed?" for signed-in members whose Wants have
// no alert yet. Set them up = my_alerts_from_wants (same as the My collection bar). Not now = ask again in WANT_WAIT.
// Don't remind me = never again in this browser. Waits for the "Added to your wants" toast (Undo) to go first, and never
// stacks on another prompt. PLACEHOLDER wording and WANT_WAIT.
const WANT_WAIT=30*864e5,WKEY='jwantask';
function wantState(){try{return localStorage.getItem(WKEY)||''}catch(_){return ''}}
function wantSet(v){try{localStorage.setItem(WKEY,v)}catch(_){}}
function wantAsk(){if(!ME||!sbc())return;const st=wantState();if(st==='never'||(st&&Date.now()-(+st||0)<WANT_WAIT))return;
  try{if(sessionStorage.getItem('jwantv'))return}catch(_){}
  sb.rpc('my_xp').then(r=>{const n=r&&!r.error&&r.data?r.data.wants_open||0:0;if(!n)return;
    const topd=(EMBED&&window.frameElement)?window.frameElement.ownerDocument:document;let tries=0;
    (function wait(){const busy=document.querySelector('.gtoast.qat,.sellask,.mile,.slabask,.wantask')||topd.querySelector('.wtoast,.gtoast.qat,.sellask,.mile,.slabask,.wantask');
      if(busy&&++tries<20)return setTimeout(wait,500);if(busy)return;
      try{sessionStorage.setItem('jwantv','1')}catch(_){}
      const t=document.createElement('div');t.className='gtoast wantask';t.setAttribute('role','dialog');t.setAttribute('aria-label','Turn on alerts');
      t.innerHTML=`<span class="st"><b>🔔 Get pinged when it’s listed?</b> ${n===1?'Your Want has':'Your '+n+' Wants have'} no alert yet. Free, on the site, Discord or email.</span><button type="button" class="pill" data-wyes>Set ${n===1?'it':'them'} up</button><button type="button" class="clear" data-wlater>Not now</button><button type="button" class="clear" data-wnever>Don’t remind me</button>`;
      t.addEventListener('click',e=>{
        if(e.target.closest('[data-wlater]')){wantSet(String(Date.now()));jt('want-ask',{a:'later'});t.remove()}
        else if(e.target.closest('[data-wnever]')){wantSet('never');jt('want-ask',{a:'never'});t.remove()}
        else if(e.target.closest('[data-wyes]')){const b=e.target.closest('[data-wyes]');b.disabled=true;b.textContent='Turning on…';
          sb.rpc('my_alerts_from_wants').then(r=>{if(r.error)throw r.error;const d=r.data||{},k=d.added||0;wantSet(String(Date.now()));jt('want-ask',{a:'yes',n:k});
            t.innerHTML=`<span class="st"><b>🔔 Alerts on for ${k} ${k===1?'Want':'Wants'}.</b>${d.scrolls?` +${d.scrolls} scrolls.`:''} <a href="/alerts/#alerts">Edit filters →</a></span><button class="x" aria-label="Close">×</button>`;
            t.querySelector('.x').onclick=()=>t.remove();setTimeout(()=>t.remove(),8000);
            if(window.JoninQA&&JoninQA.load)JoninQA.load(true);try{if(EMBED&&parent.JoninQA&&parent.JoninQA.load)parent.JoninQA.load(true)}catch(_){}loadFbPts()})
          .catch(er=>{b.disabled=false;b.textContent='Try again'})}});
      document.body.appendChild(t)})()}).catch(()=>{})}
// Want has no alert. Count comes from my_xp.wants_open (Supabase wants_without_alert). Nothing turns on until they click.
function wantAlertBar(){const n=MEMBER&&FBPTS?FBPTS.wants_open||0:0;if(!n)return '';const R=FBPTS.rules||{},sc=!FBPTS.first_alert&&R.first_alert;
  return `<div class="sellslim wab"><span><b>🔔 Get alerted the minute one is listed.</b> ${n===1?'1 Want has':n+' Wants have'} no alert yet.${sc?` First alert earns <b>+${sc} 📜</b>.`:''}</span><button type="button" class="pill" data-wantalerts>Alert me on ${n===1?'it':'all '+n}</button></div>`}
document.addEventListener('click',e=>{const b=e.target.closest('[data-wantalerts]');if(!b||!sbc())return;b.disabled=true;b.textContent='Turning on…';
  sb.rpc('my_alerts_from_wants').then(r=>{if(r.error)throw r.error;const d=r.data||{},n=d.added||0;
    qaToast(`🔔 Alerts on for ${n} ${n===1?'Want':'Wants'}${d.scrolls?` · +${d.scrolls} scrolls`:''}. <a href="/alerts/#alerts">Edit filters →</a>`);
    if(window.jtrack)jtrack('alert-all-wants',{n,from:'mine'});if(window.JoninQA&&JoninQA.load)JoninQA.load(true);loadFbPts()})
  .catch(er=>{b.disabled=false;b.textContent='Try again';qaToast(esc(er&&er.message||'Something went wrong. Try again.'))})});
// Scrolls (stored as xp, 2026-11-26): from accepted feedback notes and first votes per character; amounts and ranks are placeholders set in Supabase xp_rules()/xp_rank().
let FBPTS=null;
window.addEventListener('jonin:xp',()=>loadFbPts());   // daily battle vote etc. (rank-up popup, header scrolls)
function loadFbPts(){if(!ME||!sbc())return;sb.rpc('my_xp').then(r=>{if(!r.error&&r.data){FBPTS=r.data;if(window.JoninAcct&&JoninAcct.rankCheck)JoninAcct.rankCheck(ME.id,r.data);paintAcct();const el=$('#v-mine');if(el&&el.innerHTML)renderMine()}}).catch(()=>{})}
function rankRow(){if(!FBPTS)return '';const p=FBPTS.xp!=null?FBPTS.xp:(FBPTS.points||0),lo=FBPTS.prev_at||0;const pct=FBPTS.next_at?Math.min(100,Math.round((p-lo)/(FBPTS.next_at-lo)*100)):100;
  return `<div class="share fbrank"><span>Rank:</span><b>${esc(FBPTS.rank)}</b><span class="mt">📜 ${p} ${p===1?'scroll':'scrolls'}${FBPTS.next?` · ${FBPTS.next_at-p} ${FBPTS.next_at-p===1?'scroll':'scrolls'} to ${esc(FBPTS.next)}`:''}</span><span class="fbbar" aria-hidden="true"><i style="width:${pct}%"></i></span><a class="clear" href="/missions/" style="text-decoration:none">Missions: earn scrolls</a></div>`}
function renderMine(){const el=$('#v-mine');if(!PART)loadPArt().then(()=>{if(VIEW==='mine')renderMine()});if(ME){setTimeout(slabAsk,800);loadSlabVals()}if(!ME){const n=gCount();if(!n){el.innerHTML='<h1>My collection</h1><p class="mt">Sign up or sign in to track your haves, wants and slabs.</p><div class="row"><button class="pill" data-auth="up">Sign up</button><button class="clear" data-auth="in">Sign in</button></div><p class="mt">Or start right away: add cards on this device.</p><div class="row">'+bulkBtns()+'</div>'+sellBox();return}
    listView(el,`<div class="mhead"><h1>My collection</h1><div class="macts">${bulkBtns()}</div></div><div class="gsave"><span><b>Saved on this device only.</b> If you clear your browser or switch phones, it’s gone. Make a free account to keep it and share it.</span><button type="button" class="pill" data-auth="up">Sign up so you don’t lose it</button><button type="button" class="clear" data-auth="in">I have an account</button></div>${sellSlim()}`,COLL,false);return}
  const link=MYP?atLink():'';
  // Cleanup (2026-11-26): profile/sharing rows live in one collapsible "Profile settings" panel; rank, share link and Get an offer sit in the header.
  const open=SETOPEN||NMEDIT||IGEDIT||FAVEDIT,todo=MYP&&!MYP.fav_character;
    const head=`<div class="mhead"><h1 class="ph">${MYP?avImg(MYP.fav_character,MYP.avatar,48):''}<span>${esc(MYP&&MYP.handle?MYP.handle+"'s collection":'My collection')}</span>${badgeHtml(MYBADGE)}${titleHtml(MYP&&MYP.title)}</h1>
  <div class="macts">${MYP?`<button type="button" class="pill" data-settoggle aria-expanded="${!!open}">⚙ Profile settings${todo&&!open?'<i class="mdot" aria-label="Unfinished"></i>':''}</button>`:''}</div></div>
  <div class="msub">${rankChip()}${MYP?(MYP.sharing?`<button type="button" class="mchip shbtn" data-sharepanel>📣 Share your collection</button><a class="mchip" href="/@${esc(encodeURIComponent(MYP.handle))}">View my profile</a>`:`<button type="button" class="mchip off" data-sharepanel>🔒 Profile is private · Share your collection</button>`):''}${todo&&!open?'<button type="button" class="mchip nudge" data-settoggle>Pick your favorite character</button>':''}</div>`;
  const panel=MYP&&open?`<div class="mset">${nameRow()}${favRow()}${avRow()}${igRow()}<div class="share"><span>Share link${MYP.sharing?'':' (off)'}:</span>${MYP.sharing?`<code>${esc(link)}</code><button class="clear" data-copy="${esc(link)}">Copy</button>`:''}<button class="clear" data-share>${MYP.sharing?'Turn off sharing':'Turn on sharing'}</button></div>${MYP.sharing?`<div class="share"><span>Slabs on profile:</span><button class="clear" data-showslabs>${MYP.show_slabs?'Hide my slabs':'Show my slabs'}</button><span class="mt">${MYP.show_slabs?'On. Grader and grade only, never cert numbers.':'Off. Your slabs stay private.'}</span></div>`:''}${setupRow()}<div class="share mdel"><span>Account:</span><button type="button" class="clear" data-jdel>Delete account</button><span class="mt">Deletes your profile, collection and scrolls for good.</span></div></div>`:'';
  // Cleanup (David, Dec 17 2026): Quick add + Whole set live in the profile menu now (one window, two tabs), so no buttons here;
  // "Selling slabs?" only shows on the Slabs tab when you have slabs. Signed-out views keep their buttons (no menu there).
  listView(el,head+panel+vendorBox()+(MTAB==='slab'&&SLABS.length?sellSlim():''),COLL,false)}
// Slabs for sale (David, Dec 6 2026; db/102): any signed-in member can list a slab from their collection, on the card
// page's slab row or in "Sell your cards" on My collection → Slabs. Every listing waits for David's approval in Jonin Hub
// (verified sellers in his main queue, unverified ones grouped by person). Approved listings show on /slabs/, the
// homepage strip and the card's page; buyers contact the seller directly. Sellers need a contact (Instagram, Whatnot or
// website) first. "Sold" and "Take down" just end the listing; David marks sales that went through Jonin himself.
// VENDOR holds my_listings(): {verified, contact_kind, contact, contact_url, listings:[…]}.
let VENDOR=null,VSELL='',VSMSG='';
function vRefresh(){if(VIEW==='mine'&&$('#v-mine'))renderMine();const c=sel>=0?list[sel]:null;if(c&&$('#mycoll'))renderMyColl(c)}
async function loadVendor(){if(!ME||!sb)return;try{const r=await sb.rpc('my_listings');VENDOR=r.error?null:(r.data||null)}catch(_){VENDOR=null}if(VENDOR){vCss();vRefresh()}}
const vInt=(box,n)=>{const v=(box.querySelector('[name='+n+']')||{}).value;return v===undefined||String(v).trim()===''?null:Math.max(0,Math.round(+v))||0};
const vMoney=p=>p==null?'Make offer':'$'+Number(p).toLocaleString();
const vOpen=f=>f.active&&!f.sold&&(f.status==='pending'||f.status==='live');
function vMatch(s){return ((VENDOR&&VENDOR.listings)||[]).find(f=>f.slab_id===s.id&&vOpen(f))}
function vLast(s){return ((VENDOR&&VENDOR.listings)||[]).find(f=>f.slab_id===s.id)}
function vSellBit(s){if(!ME||!VENDOR||VSELL===String(s.id))return '';const f=vMatch(s);
  if(f){const exp=f.status==='live'&&!f.live;return `<span class="vsst${exp?' vsx':''}">${f.status==='pending'?'Listed · waiting for Jonin':exp?'Listing expired':'For sale · '+vMoney(f.price)}</span><button type="button" class="clear vsm" data-vsell="${esc(s.id)}">Manage</button>`}
  const l=vLast(s);return `${l&&l.status==='rejected'?`<span class="vsst vsx" title="${esc(l.review_note||'')}">Not approved${l.review_note?': '+esc(l.review_note):''}</span>`:''}<button type="button" class="pill vsb" data-vsell="${esc(s.id)}">List for sale</button>`}
const vContactRow=()=>VENDOR&&VENDOR.contact?'':`<label>Buyers reach me on<select name="vck"><option value="instagram">Instagram</option><option value="whatnot">Whatnot</option><option value="website">My website</option></select></label><label>Handle or https:// link<input name="vc" maxlength="120" placeholder="yourhandle" value="${esc((MYP&&MYP.instagram)||'')}"></label>`;
function vSellForm(s){if(!ME||!VENDOR||VSELL!==String(s.id))return '';const f=vMatch(s),msg=`<span class="mt" data-vsmsg>${esc(VSMSG)}</span>`;
  if(f){const exp=f.status==='live'&&!f.live;return `<div class="vsf" data-vsf="${esc(s.id)}" data-vlid="${esc(f.id)}"><label>Price ($)<input name="vp" type="number" min="1" step="1" inputmode="numeric" placeholder="Empty = Make offer" value="${f.price==null?'':esc(f.price)}"></label>
    <label class="wide">Short note (optional)<input name="vn" maxlength="90" value="${esc(f.note||'')}"></label>
    ${vBackRow(f)}
    <div class="row"><button type="button" class="pill" data-vact="edit">Save</button>${f.status==='live'?`<button type="button" class="clear" data-vact="renew">${exp?'Put it back up':'Renew 30 days'}</button>`:''}<button type="button" class="clear" data-vact="sold">Sold it</button><button type="button" class="clear" data-vact="remove">Take down</button><button type="button" class="clear" data-vcancel>Close</button>${msg}</div>
    <p class="mt" style="margin:0">${f.status==='pending'?'Jonin checks every listing before it goes up.':`Up until ${new Date(f.expires_at).toLocaleDateString()} · ${f.clicks} buyer click${f.clicks==1?'':'s'} so far. Changing the price restarts your 30 days.`}</p></div>`}
  const ph=/^https:\/\//.test(s.psa_front||'');
  return `<div class="vsf" data-vsf="${esc(s.id)}">${vContactRow()}<label>Price ($)<input name="vp" type="number" min="1" step="1" inputmode="numeric" placeholder="Empty = Make offer"></label>
  ${ph?'<span class="mt">Uses PSA’s photo of this slab'+(/^https:\/\//.test(s.psa_back||'')?', front and back':'')+'.</span>':'<label class="wide">Photo of the slab front<input name="vf" type="file" accept="image/*"></label>'}
  ${ph&&/^https:\/\//.test(s.psa_back||'')?'':'<label class="wide">Photo of the slab back (optional)<input name="vb" type="file" accept="image/*"></label>'}
  <label>Pop at this grade<input name="vpp" type="number" min="0" step="1" inputmode="numeric" placeholder="Optional"></label><label>Pop graded higher<input name="vph" type="number" min="0" step="1" inputmode="numeric" placeholder="Optional"></label>
  <label class="wide">Short note (optional)<input name="vn" maxlength="90" placeholder="Cleanest copy around"></label>
  <div class="row"><button type="button" class="pill" data-vsend="${esc(s.id)}">List for sale</button><button type="button" class="clear" data-vcancel>Cancel</button>${msg}</div>
  <p class="mt" style="margin:0">Jonin checks every listing${VENDOR.verified?'':' (and your account, the first time)'}, then it shows on <a href="/slabs/">Slabs for sale</a>, the front page and this card’s page. Buyers message you directly; Jonin isn’t part of the sale.</p></div>`}
function vendorBox(){if(!ME||!VENDOR||MTAB!=='slab'||!SLABS.length)return '';const byId=id=>D&&D.cards.find(x=>cid(x)===id);
  const rows=SLABS.map(s=>{const c=byId(s.card_id);return `<div class="slab"><span class="sg">${esc(s.grader)} ${esc(s.grade)}</span><a href="/card/${esc(String(s.card_id).toLowerCase().replace(':','-'))}/">${esc(c?c.name+' · '+c.n:s.card_id)}</a><span class="mt">${esc(s.printing||'')}${s.edition?' · '+esc(s.edition):''}</span>${vSellBit(s)}${vSellForm(s)}</div>`}).join('');
  const n=((VENDOR.listings)||[]).filter(vOpen).length;
  return `<div class="vbox"><div class="slh"><b>Sell your cards</b><a href="/slabs/">Slabs for sale →</a></div><p class="mt" style="margin:0 0 6px">${n?plural(n,'slab')+' listed. ':''}Tap <b>List for sale</b> on a slab. ${VENDOR.verified?'<span class="vsst" style="margin:0">✓ Verified seller</span>':''}${VENDOR.contact?` Buyers reach you at <a href="${esc(VENDOR.contact_url||'#')}" target="_blank" rel="noopener">${esc(VENDOR.contact_kind==='website'?VENDOR.contact.replace(/^https:\/\/(www\.)?/,''):'@'+VENDOR.contact)}</a> <button type="button" class="clear" data-vcedit>Change</button>`:''}</p>${VSELL==='contact'?`<div class="vsf" data-vsf="contact">${vContactEdit()}</div>`:''}${rows}</div>`}
function vContactEdit(){return `<label>Buyers reach me on<select name="vck">${[['instagram','Instagram'],['whatnot','Whatnot'],['website','My website']].map(([k,t])=>`<option value="${k}"${VENDOR.contact_kind===k?' selected':''}>${t}</option>`).join('')}</select></label><label>Handle or https:// link<input name="vc" maxlength="120" value="${esc(VENDOR.contact||'')}"></label><div class="row"><button type="button" class="pill" data-vcsave>Save</button><button type="button" class="clear" data-vcancel>Cancel</button><span class="mt" data-vsmsg>${esc(VSMSG)}</span></div>`}
async function vSaveContact(box){const k=box.querySelector('[name=vck]'),c=box.querySelector('[name=vc]');if(!k||!c)return;const r=await sb.rpc('set_sell_contact',{p_kind:k.value,p_contact:c.value});if(r.error)throw r.error;VENDOR.contact_kind=r.data.kind;VENDOR.contact=r.data.contact;VENDOR.contact_url=r.data.url}
async function vSend(id){const s=SLABS.find(x=>String(x.id)===id),box=document.querySelector('[data-vsf="'+id+'"]');if(!s||!box)return;
  const m=box.querySelector('[data-vsmsg]'),b=box.querySelector('[data-vsend]'),pv=box.querySelector('[name=vp]').value.trim(),price=pv===''?null:+pv;
  if(price!=null&&!(price>0)){m.textContent='Enter a price above 0, or leave it empty for Make offer.';return}
  b.disabled=true;m.textContent='Sending…';
  try{if(!VENDOR.contact)await vSaveContact(box);
    const fi=box.querySelector('[name=vf]');
    const bi=box.querySelector('[name=vb]');
    await vList(s,{price,file:fi&&fi.files[0],back:bi&&bi.files[0],note:box.querySelector('[name=vn]').value.trim()||null,pop:vInt(box,'vpp'),popHigher:vInt(box,'vph')});
    VSELL='';VSMSG='';toast('Listed. Jonin will check it, then it goes up for sale.');await loadVendor()}
  catch(er){m.textContent=er.message||String(er);b.disabled=false}}
// One slab listing (used by the slab row form and by Quick add's "List any for sale?" step): photo = PSA's slab photo, else the uploaded file.
async function vList(s,o){let photo=/^https:\/\//.test(s.psa_front||'')?s.psa_front:null;const file=o.file;
  if(!photo&&!file)throw new Error('Add a photo of the front of the slab.');
  if(!photo){const ext=((file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,''))||'jpg',path='u'+ME.id+'/'+String(s.card_id).replace(/[^A-Za-z0-9]/g,'-')+'-'+Date.now()+'.'+ext;
    const up=await sb.storage.from('featured-slabs').upload(path,file,{contentType:file.type||'image/jpeg'});if(up.error)throw up.error;photo=sb.storage.from('featured-slabs').getPublicUrl(path).data.publicUrl}
  const r=await sb.rpc('list_my_slab',{p_slab:s.id,p_price:o.price,p_note:o.note||null,p_photo_url:photo,p_pop:o.pop??null,p_pop_higher:o.popHigher??null});if(r.error)throw r.error;
  if(o.back&&r.data)await vSetBack(r.data,s.card_id,o.back);
  if(window.jtrack)try{jtrack('slab-list',{card:s.card_id})}catch(_){}return r.data}
// Back photo of a listed slab (db/133, David Dec 17 2026): optional; PSA-verified slabs use PSA's photo of the back.
function vBackRow(f){const own=/^https:\/\//.test(f.back_url||''),psa=!own&&/^https:\/\//.test(f.psa_back||'');
  if(psa)return '<span class="mt wide">Uses PSA’s photo of the back.</span>';
  return own?'<span class="mt wide">Back photo added. <button type="button" class="clear" data-vact="noback">Remove it</button></span>':'<label class="wide">Photo of the slab back (optional)<input name="vb" type="file" accept="image/*"></label>'}
async function vSetBack(id,cardId,file){let url=null;
  if(file){const ext=((file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,''))||'jpg',path='u'+ME.id+'/'+String(cardId).replace(/[^A-Za-z0-9]/g,'-')+'-back-'+Date.now()+'.'+ext;
    const up=await sb.storage.from('featured-slabs').upload(path,file,{contentType:file.type||'image/jpeg'});if(up.error)throw up.error;url=sb.storage.from('featured-slabs').getPublicUrl(path).data.publicUrl}
  const r=await sb.rpc('set_my_listing_back',{p_id:id,p_url:url});if(r.error)throw r.error}
async function vAct(box,act){const m=box.querySelector('[data-vsmsg]'),id=+box.dataset.vlid,pv=(box.querySelector('[name=vp]')||{}).value,price=pv==null||String(pv).trim()===''?null:+pv;
  if(act==='edit'&&price!=null&&!(price>0)){m.textContent='Enter a price above 0, or leave it empty for Make offer.';return}
  const old=((VENDOR&&VENDOR.listings)||[]).find(f=>f.id===id),reup=act==='edit'&&old&&old.status==='live'&&(old.price==null?null:+old.price)!==price;
  if(act==='remove'&&!confirm('Take this slab off sale? It stays in your collection.'))return;
  if(act==='noback'){const m2=box.querySelector('[data-vsmsg]');m2.textContent='Saving…';try{await vSetBack(+box.dataset.vlid,null,null);toast('Back photo removed.');await loadVendor();vRefresh()}catch(er){m2.textContent=er.message||String(er)}return}
  if(act==='sold'&&!confirm('Mark it sold? The listing comes down and the slab stays in your collection (remove it there if it’s gone).'))return;
  m.textContent='Saving…';
  const bf=act==='edit'&&box.querySelector('[name=vb]');if(bf&&bf.files[0]){try{await vSetBack(id,old&&old.card_id,bf.files[0])}catch(er){m.textContent=er.message||String(er);return}}
  const r=await sb.rpc('my_listing_action',{p_id:id,p_action:act,p_price:price,p_note:(box.querySelector('[name=vn]')||{}).value||null});
  if(r.error){m.textContent=r.error.message;return}VSELL='';VSMSG='';toast({edit:reup?'Price saved. Up for another 30 days.':'Saved.',renew:'Renewed for 30 days.',remove:'Taken down.',sold:'Nice sale! Listing taken down.'}[act]);await loadVendor();vRefresh()}
document.addEventListener('click',e=>{const t=e.target.closest('[data-vsell],[data-vsend],[data-vcancel],[data-vact],[data-vcedit],[data-vcsave]');if(!t)return;
  if(t.dataset.vsell!=null){VSELL=t.dataset.vsell;VSMSG='';vRefresh()}else if(t.dataset.vsend!=null)vSend(t.dataset.vsend);
  else if(t.dataset.vact!=null){const box=t.closest('[data-vlid]');if(box)vAct(box,t.dataset.vact)}
  else if(t.dataset.vcedit!=null){VSELL='contact';VSMSG='';vRefresh()}
  else if(t.dataset.vcsave!=null){const box=t.closest('[data-vsf]');vSaveContact(box).then(()=>{VSELL='';VSMSG='';toast('Saved.');vRefresh()}).catch(er=>{VSMSG=er.message||String(er);vRefresh()})}
  else{VSELL='';VSMSG='';vRefresh()}});
function vCss(){if(document.getElementById('vs-css'))return;const st=document.createElement('style');st.id='vs-css';
  st.textContent='.vsb{min-height:30px;padding:0 12px;font-size:13px;margin-left:auto}.vsst{margin-left:auto;font:700 12.5px Inter,sans-serif;color:#3FB27F;white-space:nowrap}.vsst.vsx{color:var(--mt,#B8A9C9)}.vsm{min-height:30px;font-size:13px}.vsf select{min-height:40px;border-radius:10px;border:1px solid var(--line,#2E2822);background:var(--deep,#110E0C);color:var(--ink,#F7F1E3);padding:0 10px;font:16px Inter,sans-serif}.vsf{flex-basis:100%;display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px 12px;padding:10px 0 4px}.vsf label{display:grid;gap:4px;font-size:13px}.vsf input:not([type=file]){min-height:40px;border-radius:10px;border:1px solid var(--line,#2E2822);background:var(--deep,#110E0C);color:var(--ink,#F7F1E3);padding:0 10px;font:16px Inter,sans-serif;width:100%}.vsf .wide,.vsf .row,.vsf p{grid-column:1/-1}.vbox{border:1px solid var(--edge,#3A332B);border-radius:14px;padding:12px 14px;margin:12px 0}.vbox .slh{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px}.vbox .slh a{font-weight:700;font-size:13.5px;color:var(--acc2,#EC7A5C);text-decoration:none}.vbox .slab{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--line,#2E2822)}.vbox .slab>a{color:var(--ink,#F7F1E3);font-weight:600}.slab{flex-wrap:wrap}';
  document.head.appendChild(st)}
let SETOPEN=false;
// Slim sell line (2026-11-26): one thin row under the header; the card list still gets copied on click (data-sellgo).
const sellSlim=()=>`<div class="sellslim"><span><b>Selling slabs?</b> ${sellCount()?'Get an offer from Jonin or a trusted buyer.<span class="sx"> Your card list gets copied for you.</span>':'Get an offer from Jonin or a trusted buyer.'}</span><a href="${SELL_URL}" target="_blank" rel="noopener" data-sellgo>Get an offer →</a></div>`;
function rankChip(){if(!FBPTS)return '';const p=FBPTS.xp!=null?FBPTS.xp:(FBPTS.points||0),lo=FBPTS.prev_at||0;const pct=FBPTS.next_at?Math.min(100,Math.round((p-lo)/(FBPTS.next_at-lo)*100)):100;
  return `<a class="mchip rk" href="/missions/" title="${FBPTS.next?`${FBPTS.next_at-p} ${FBPTS.next_at-p===1?'scroll':'scrolls'} to ${esc(FBPTS.next)}. `:''}Missions: earn scrolls">📜 <b>${esc(FBPTS.rank)}</b><span>${p} ${p===1?'scroll':'scrolls'}</span><span class="fbbar" aria-hidden="true"><i style="width:${pct}%"></i></span></a>`}
document.addEventListener('click',e=>{if(e.target.closest('[data-settoggle]')){SETOPEN=!(SETOPEN||NMEDIT||IGEDIT||FAVEDIT);if(!SETOPEN){NMEDIT=IGEDIT=FAVEDIT=false}renderMine()}});
// Redo setup (2026-11-26): reopens /welcome/ with their saved answers filled in, then comes back here. Skipping setup left nothing filled, so that case says "Finish setup".
function setupRow(){if(!MYP)return '';const any=(MYP.fav_characters&&MYP.fav_characters.length)||MYP.found_via||(MYP.collector_types&&MYP.collector_types.length);
  return `<div class="share setuprow"><span>Setup:</span><button type="button" class="clear" data-redosetup>${any?'Redo setup':'Finish setup'}</button><span class="mt">${any?'Change your favorite characters, answers or theme.':'Pick your favorite characters, answer a few questions and choose a theme.'}</span></div>`}
function redoSetup(){try{sessionStorage.setItem('jret',location.pathname+location.hash)}catch(_){}location.href='/welcome/'}
// Favorite character on the profile: picked from the site's 40 characters, shown on their shared collection with a link to that character's page.
let FAVEDIT=false;const chSlug=l=>l.toLowerCase().replace(/[^a-z0-9]+/g,'-');
const FAVS=()=>QUICK.filter(([l,q])=>q.startsWith('char:')).map(([l])=>[chSlug(l),l]);
const favName=sl=>{const f=FAVS().find(x=>x[0]===sl);return f?f[1]:null};
const favImg=sl=>`<img src="/chars/${esc(sl)}.webp" alt="" width="28" height="28" loading="lazy" decoding="async">`;
// Profile picture: one of the crops taken of their favorite character (face, theme portrait for 8 characters, action art).
const THEMEF=['naruto','sasuke','itachi','kakashi','gaara','hinata','sakura','rock-lee'];
const avOpts=sl=>[['face','Face','/chars/'+sl+'.webp'],...(THEMEF.includes(sl)?[['portrait','Portrait','/theme-faces/'+sl+'.webp']]:[]),['action','Action','/char-art/'+sl+'.webp']];
const avSrc=(sl,a)=>{const o=avOpts(sl);return (o.find(x=>x[0]===a)||o[0])[2]};
const avImg=(sl,a,sz)=>sl&&favName(sl)?`<img class="avatar" src="${esc(avSrc(sl,a))}" alt="" width="${sz}" height="${sz}" decoding="async">`:'';
function avRow(){const f=MYP&&MYP.fav_character;if(!f||!favName(f)||FAVEDIT)return '';const cur=(avOpts(f).find(x=>x[0]===MYP.avatar)||avOpts(f)[0])[0];
  return `<div class="share avrow"><span>Profile picture:</span><div class="avgrid">${avOpts(f).map(([k,l,src])=>`<button type="button" class="avopt${k===cur?' on':''}" data-avpick="${k}" aria-pressed="${k===cur}" title="${esc(l)}"><img src="${esc(src)}" alt="" width="56" height="56" loading="lazy" decoding="async"><small>${esc(l)}</small></button>`).join('')}</div><span class="mt">From your favorite character. Change your favorite to get other pictures.</span></div>`}
async function saveAv(k){if(!MYP)return;const r=await sb.from('profiles').update({avatar:k}).eq('id',ME.id).select().maybeSingle();if(!r.error&&r.data)MYP=r.data;renderMine();paintAcct()}
function favRow(){const f=MYP&&MYP.fav_character,n=f&&favName(f);
  if(n&&!FAVEDIT)return `<div class="share favrow"><span>Favorite character:</span><a class="favchip" href="/character/${esc(f)}/">${favImg(f)}${esc(n)}</a><button class="clear" data-favedit>Change</button><button class="clear" data-favpick="">Remove</button></div>`;
  return `<div class="share favrow"><span>${n?'Pick a new favorite character:':'Pick your favorite character. It shows on your shared collection.'}</span><div class="favgrid">${FAVS().map(([sl,l])=>`<button type="button" class="favchip${sl===f?' on':''}" data-favpick="${esc(sl)}">${favImg(sl)}${esc(l)}</button>`).join('')}</div>${n?'<button class="clear" data-favcancel>Cancel</button>':''}</div>`}
// Signed-in favorite goes to the top of the Characters filter; everyone else sees the normal order.
function favFirst(){const cl=$('#clist');if(!cl||!cl.children.length)return;
  const fs=ME&&MYP?[...new Set([MYP.fav_character,...(MYP.fav_characters||[])].filter(Boolean))]:[];
  const ks=fs.map(f=>((QUICK.find(([l,q])=>q.startsWith('char:')&&chSlug(l)===f)||[])[1]||'').replace(/^char:/,'')).filter(Boolean);
  [...cl.children].forEach(b=>b.classList.toggle('fav',ks.includes(b.dataset.q)));
  ks.slice().reverse().forEach(k=>{const b=[...cl.children].find(x=>x.dataset.q===k);if(b)cl.prepend(b)});if(D&&D.byId)paintChars()}
async function saveFav(sl){const v=sl||null;const rest=((MYP&&MYP.fav_characters)||[]).filter(x=>x!==v&&x!==(MYP&&MYP.fav_character));const r=await sb.from('profiles').update({fav_character:v,fav_characters:v?[v,...rest].slice(0,3):rest}).eq('id',ME.id).select().maybeSingle();if(!r.error&&r.data){MYP=r.data;FAVEDIT=false}favFirst();renderMine();paintAcct()}
// Instagram handle on the profile: shown on their shared collection page with a link to their IG.
// Profile name (2026-11-26): members can change their name any time. Rules come from the database: 3-24 letters, numbers or _, unique.
// Cooldown and protected names are enforced in Supabase (db/018_profile_name_rules.sql); this only explains them.
let NMEDIT=false,NMNEXT,NMDAYS=30;
function loadNmRules(){if(!ME||!sbc()||NMNEXT!==undefined)return;NMNEXT=null;
  Promise.all([sb.rpc('my_handle_next_change'),sb.rpc('handle_cooldown_days')]).then(([a,b])=>{if(!a.error)NMNEXT=a.data?new Date(a.data):null;if(!b.error&&b.data)NMDAYS=b.data;const el=$('#v-mine');if(el&&el.innerHTML&&$('.nmrow'))renderMine()}).catch(()=>{})}
const nmDate=d=>d.toLocaleDateString(undefined,{month:'short',day:'numeric'});
function nameRow(){if(!MYP)return '';loadNmRules();const h=MYP.handle||'';const locked=NMNEXT&&NMNEXT>new Date();
  if(h&&!NMEDIT)return `<div class="share nmrow"><span>Profile name:</span><b>${esc(h)}</b>${locked?`<span class="mt">You can change it again on ${esc(nmDate(NMNEXT))}</span>`:'<button class="clear" data-nmedit>Change</button>'}</div>`;
  return `<div class="share nmrow"><label for="nmin">Profile name</label><input id="nmin" class="nmin" maxlength="24" placeholder="yourname" value="${esc(h)}" autocomplete="off" spellcheck="false"><button class="pill" data-nmsave>Save</button>${h?'<button class="clear" data-nmcancel>Cancel</button>':''}<span class="mt nmtip" id="nmmsg">3–24 letters, numbers or _. ${MYP.handle_changed_at?'':'Your first change is free. '}After a change you can change it again in ${NMDAYS} days.</span></div>`}
async function saveName(v){const m=$('#nmmsg');const h=String(v||'').trim().replace(/^@/,'').replace(/\s+/g,'_');
  if(!/^[A-Za-z0-9_]{3,24}$/.test(h)){if(m)m.textContent='Use 3–24 letters, numbers or _ (no spaces or symbols).';return}
  if(h===MYP.handle){NMEDIT=false;renderMine();return}
  if(m)m.textContent='Saving…';
  const r=await sb.from('profiles').update({handle:h}).eq('id',ME.id).select().maybeSingle();
  if(r.error){const e=r.error;if(m)m.textContent=e.code==='23505'?'That name is taken. Try another.':e.hint==='reserved'?'That name is reserved. Try another.':e.hint==='cooldown'?(e.message||'You changed your name recently.')+'.':'Could not save. Try again.';return}
  if(r.data)MYP=r.data;NMEDIT=false;NMNEXT=undefined;renderMine();paintAcct()}
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target&&e.target.id==='nmin'){e.preventDefault();saveName(e.target.value)}else if(e.key==='Escape'&&e.target&&e.target.id==='nmin'&&MYP&&MYP.handle){NMEDIT=false;renderMine()}});
let IGEDIT=false;const igUrl=h=>'https://www.instagram.com/'+encodeURIComponent(h)+'/';
function igRow(){const h=MYP&&MYP.instagram;
  if(h&&!IGEDIT)return `<div class="share igrow"><span>Instagram:</span><a href="${igUrl(h)}" target="_blank" rel="noopener">@${esc(h)}</a><button class="clear" data-igedit>Change</button><button class="clear" data-igdel>Remove</button><span class="mt igtip">${MYP.sharing?'Shows on your shared collection. Put your share link in your Instagram bio so people can see it.':'Turn on sharing so people can see your collection and your Instagram.'}</span></div>`;
  return `<div class="share igrow"><label for="igin">Instagram</label><span class="igat">@<input id="igin" maxlength="60" placeholder="yourhandle" value="${esc(h||'')}" autocomplete="off" spellcheck="false"></span><button class="pill" data-igsave>Save</button>${h?'<button class="clear" data-igcancel>Cancel</button>':''}<span class="mt igtip" id="igmsg">Add your Instagram to show it on your shared collection.</span></div>`}
async function saveIg(v){const m=$('#igmsg');let h=v==null?null:String(v).trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i,'').replace(/^@/,'').replace(/[/?#].*$/,'');
  if(h==='')h=null;if(h&&!/^[A-Za-z0-9._]{1,30}$/.test(h)){if(m)m.textContent='Handles use letters, numbers, . and _ (up to 30).';return}
  const r=await sb.from('profiles').update({instagram:h}).eq('id',ME.id).select().maybeSingle();if(r.error){if(m)m.textContent='Could not save. Try again.';return}MYP=r.data;IGEDIT=false;renderMine()}
async function toggleShowSlabs(){if(!MYP)return;const r=await sb.from('profiles').update({show_slabs:!MYP.show_slabs}).eq('id',ME.id).select().maybeSingle();if(!r.error&&r.data)MYP=r.data;renderMine()}
async function toggleShare(){if(!MYP)return;const v=!MYP.sharing;const r=await sb.from('profiles').update({sharing:v}).eq('id',ME.id).select().maybeSingle();if(!r.error&&r.data)MYP=r.data;renderMine();if(document.querySelector('.shmod'))shPaint()}
// Public profile (#u=<slug>, 2026-11-26): only when the member has sharing on. Slabs show only if they turned on
// "Show my slabs" (profiles.show_slabs, off by default); grader + grade only, never cert numbers.
let VSLABS=[];
async function renderUser(slug){const el=$('#v-user');el.innerHTML='<p class="empty">Loading…</p>';VSLABS=[];if(!sbc()){el.innerHTML='<p class="empty">Could not load this profile.</p>';return}
  const [r,pr,ss,sc]=await Promise.all([allRows(()=>sb.rpc('shared_list',{slug}).order('card_id').order('printing').order('edition').order('kind')),sb.rpc('shared_profile',{slug}),sb.rpc('shared_slab_values',{slug}),sb.rpc('shared_showcase',{slug}).then(x=>x,()=>({data:null})),loadPArt()]);const prof=pr&&pr.data&&pr.data[0],ig=prof&&prof.instagram,fav=prof&&prof.fav_character&&favName(prof.fav_character)?prof.fav_character:null;if(!r.error&&prof&&(!r.data||!r.data.length))r.data=[];if(r.error||!r.data||(!r.data.length&&!prof)){el.innerHTML='<h1>Collector profile</h1><p class="empty">This profile is private, or the link is wrong.</p>';return}
  VSLABS=(ss&&!ss.error&&ss.data)||[];
  const m=new Map();r.data.forEach(i=>m.set(ck(i.card_id,i.printing,i.edition,i.kind),i.qty));const who=(prof&&prof.handle)||(r.data[0]&&r.data[0].handle)||'A collector';
  const since=prof&&prof.joined?new Date(prof.joined).toLocaleDateString('en-US',{month:'short',year:'numeric'}):'';
  const own=ME&&MYP&&MYP.share_slug===slug;
  listView(el,`<h1 class="ph">${fav?avImg(fav,prof.avatar,56):''}<span>${esc(who)}'s collection</span>${badgeHtml(prof&&prof.badge)}${topHtml(prof&&prof.top)}${titleHtml(prof&&prof.title)}</h1><div class="pbadges">${fav?`<a class="favchip big" href="/character/${esc(fav)}/">${favImg(fav)}<span><small>Favorite character</small>${esc(favName(fav))}</span></a>`:''}${prof&&prof.rank?`<span class="pchip">📜 ${esc(prof.rank)}${prof.xp?' · '+prof.xp+' scrolls':''}</span>`:''}${since?`<span class="pchip">Member since ${esc(since)}</span>`:''}${ig?`<a class="igbadge" href="${igUrl(ig)}" target="_blank" rel="noopener"><span aria-hidden="true">📷</span> @${esc(ig)} on Instagram</a>`:''}</div>${scRow(sc&&!sc.error?sc.data:null,own)}<p class="mt">${own?'This is how others see your profile. <a class="clear" href="#mine" data-v="mine">Back to My collection</a>':'Shared from Jonin. '+(ME?'':'<button class="clear" data-auth="up">Make your own profile</button>')}</p>`,m,true)}
// Printing photos (David, Dec 17 2026): /printing-art.json (export_cards.py printing_art) has a photo of each card's
// other printings, e.g. its Diamond foil. Collections, profiles, showcases and slabs show the printing the member has,
// when there's a photo of it; otherwise the card's main scan. PRANK = same order as showcase_rank() in db/127.
var PART=null,PARTP=null;
function loadPArt(){if(PART)return Promise.resolve(PART);if(!PARTP)PARTP=fetch('/printing-art.json').then(r=>r.ok?r.json():{cards:{}}).then(j=>(PART=j.cards||{})).catch(()=>(PART={}));return PARTP}
function pArt(c,pr){const e=PART&&c&&pr&&PART[cid(c)];const x=e&&e[pr];return x&&/^https:\/\//.test(x.i)?x:null}
var PRANK=['Alt Art /20','1st Place prize','Shonen Jump Championship prize','Prism foil','Diamond foil','Wavy foil','Spiral foil','Super Rare','Black & Gold foil','Black & Gold','Promo','Flat foil'];
function prRank(p){const i=PRANK.indexOf(p);return i<0?99:i}
// The card as it should look in someone's collection: the best printing they have (PRANK) that has a photo, else the
// card's main scan (also what a printing with no photo yet, or the main scan's own printing, shows).
function ownCard(c,src,kind){if(!PART||!src)return c;const id=cid(c),prs=[];
  for(const [k,q] of src){if(!q)continue;const a=k.split('|');if(a[0]===id&&a[3]===kind&&prs.indexOf(a[1])<0)prs.push(a[1])}
  prs.sort((a,b)=>prRank(a)-prRank(b));
  for(const p of prs){const x=pArt(c,p);if(x)return Object.assign({},c,{img:x.i,th:x.t||x.i,pimg:null,pv:null,_pr:p})}
  return c}
// Collection showcase + Share panel (David, Dec 17 2026; db/127). The top of a public profile shows up to 8 cards/slabs:
// the member's own picks, or (no picks) Jonin's automatic best — PLACEHOLDER order in showcase_rank(): Alt Art /20 and
// prize cards, then Prism > Diamond > Wavy > Spiral > Super Rare > other foils, slabs first, ties by value, one spot per
// card. Members pick theirs in the Share panel on My collection. Share link = jonin.cards/@handle (functions/_middleware.js),
// whose link preview and Story image are drawn every 15 min by pipeline/profile_cards.py.
function uSlug(){return location.hash.startsWith('#u=')?decodeURIComponent(location.hash.slice(3)):(window.JONIN_PROFILE&&JONIN_PROFILE.slug)||''}
function atLink(){return MYP&&MYP.handle?location.origin+'/@'+encodeURIComponent(MYP.handle):''}
var FOILCLS={'Diamond foil':'fd','Prism foil':'fp','Wavy foil':'fw','Spiral foil':'fs','Super Rare':'fsr','Alt Art /20':'fa','1st Place prize':'fpz','Shonen Jump Championship prize':'fpz','Black & Gold foil':'fbg','Black & Gold':'fbg','Flat foil':'ff','Promo':'fpr'};
function scTile(r){const c=D&&D.cards.find(x=>cid(x)===r.card_id);if(!c)return '';
  // Verified PSA slabs show PSA's real photo (front only); everything else keeps the drawn slab (David, Dec 18 2026).
  if(r.grader){const s={grader:r.grader,grade:r.grade,printing:r.printing,edition:r.edition,verified:!!r.front,front:r.front};return `<a class="sctile scslab" href="${cardUrl(c)}" title="${esc(c.name+' · '+r.grader+' '+r.grade)}">${slabFace(c,s,true,false)}</a>`}
  const pa=pArt(c,r.printing),img=pa?pa.i:(c.img||c.th),ed=/1st/.test(r.edition||'')?'1st Ed':'';
  return `<a class="sctile ${FOILCLS[r.printing]||''}" href="${cardUrl(c)}" title="${esc(c.name)}"><span class="scimg">${/^https:\/\//.test(img||'')?`<img src="${esc(img)}" alt="${esc(c.name)} ${esc(c.n)}" loading="lazy" decoding="async">`:''}<i class="scfoil" aria-hidden="true"></i></span><span class="scn">${esc(c.name)}</span><span class="scp">${esc([r.printing&&r.printing!=='Normal'?r.printing:'',ed].filter(Boolean).join(' · ')||c.n)}</span></a>`}
function scRow(rows,own){if(!rows||!rows.length)return '';const t=rows.map(scTile).join('');if(!t)return '';
  return `<section class="showcase" aria-label="Showcase"><div class="schead"><b>Showcase</b>${own?`<button type="button" class="clear" data-sharepanel="pick">${rows[0].pinned?'Change my picks':'Pick my cards'}</button>`:''}</div><div class="scrow">${t}</div></section>`}
var SHP={card:null,sc:null,pool:null,pick:null,q:'',busy:false};
async function sharePanel(mode){if(!ME||!MYP){toast('Sign in to share your collection.');return}SHP={card:null,sc:null,pool:null,pick:null,q:'',busy:false};
  let m=document.querySelector('.shmod');if(!m){m=document.createElement('div');m.className='slmod shmod';m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');m.setAttribute('aria-label','Share your collection');document.body.appendChild(m);
    m.addEventListener('click',shClick);m.addEventListener('input',e=>{if(e.target.matches('[data-shq]')){SHP.q=e.target.value.trim().toLowerCase();shPaint(true)}})}
  shPaint();const [a,b]=await Promise.all([loadPArt().then(()=>sb.rpc('my_showcase')).then(x=>x,()=>({})),sb.rpc('my_profile_card').then(x=>x,()=>({}))]);
  SHP.sc=(a&&!a.error&&a.data)||[];SHP.card=(b&&!b.error&&b.data&&b.data[0])||null;if(mode==='pick')await shStartPick();else shPaint()}
function shClose(){const m=document.querySelector('.shmod');if(m)m.remove();if(VIEW==='user')renderUser(uSlug())}
async function shStartPick(){SHP.pick=SHP.sc&&SHP.sc.length&&SHP.sc[0].pinned?SHP.sc.map(r=>shKey(r)):[];shPaint();
  if(!SHP.pool){const r=await sb.rpc('my_showcase_pool');SHP.pool=(r&&!r.error&&r.data)||[]}shPaint()}
function shKey(r){return r.slab_id?'s'+r.slab_id:[r.card_id,r.printing||'',r.edition||''].join('|')}
function shItem(k){if(k[0]==='s'&&/^s\d+$/.test(k)){const id=+k.slice(1);return (SHP.pool||[]).find(r=>r.slab_id===id)||(SHP.sc||[]).find(r=>r.slab_id===id)}
  return (SHP.pool||[]).find(r=>!r.slab_id&&shKey(r)===k)||(SHP.sc||[]).find(r=>!r.slab_id&&shKey(r)===k)}
// Share image styles (David, Dec 17 2026; db/133): A New-sale look, B Sumi + shu (default), C Hero foil. The 15-minute
// job draws all three, so picking one is instant; the Story download and the jonin.cards/@ link preview both use it.
var SHSTY=[['A','New-sale'],['B','Sumi + shu'],['C','Hero foil']];
function shStyles(){const c=SHP.card,k=c&&c.keys,cur=(c&&c.style)||(MYP&&MYP.share_style)||'B';
  return `<div class="shsty"><b>Style</b><div class="shstyrow">${SHSTY.map(([s,n])=>{const t=k&&k[s]&&(k[s].thumb||k[s].story);
    return `<button type="button" class="shst${s===cur?' on':''}" data-shsty="${s}" aria-pressed="${s===cur}">${t?`<img src="https://img.jonin.cards/${esc(t)}" alt="" loading="lazy">`:`<i>${s}</i>`}<span>${esc(n)}</span></button>`}).join('')}</div></div>`}
async function shStyle(s){if(!MYP||!ME)return;const prev=(SHP.card&&SHP.card.style)||MYP.share_style||'B';if(s===prev)return;
  const r=await sb.from('profiles').update({share_style:s}).eq('id',ME.id).select().maybeSingle();if(r.error){toast('Could not change your style. Try again.');return}
  if(r.data)MYP=r.data;if(SHP.card){SHP.card.style=s;const k=SHP.card.keys&&SHP.card.keys[s];if(k){SHP.card.story_key=k.story;SHP.card.og_key=k.og}}
  shPaint();toast('Style changed. Your Story image and link preview use it now.')}
function shPaint(keepFocus){const m=document.querySelector('.shmod');if(!m)return;const at=atLink(),short=at.replace(/^https?:\/\//,''),max=8;
  const story=SHP.card&&SHP.card.story_key?'/@'+encodeURIComponent(MYP.handle)+'/story.png?v='+encodeURIComponent((SHP.card.story_key.match(/-([0-9a-f]{8})\.png$/)||[])[1]||''):'';
  let body;
  if(!MYP.sharing)body=`<h2>Share your collection</h2><p>Your profile is private right now. Turn on sharing to get your own link, <b>${esc(short)}</b>, to put in your Instagram bio.</p><div class="row"><button type="button" class="pill" data-share>Turn on sharing</button></div><p class="mt">Only your haves, wants and set progress show. Slabs stay hidden unless you turn them on, and cert numbers never show.</p>`;
  else if(SHP.pick){const pool=SHP.pool,q=SHP.q,sel=new Set(SHP.pick);
    const rows=!pool?'<p class="mt">Loading your cards…</p>':pool.filter(r=>{if(!q)return true;const c=D.cards.find(x=>cid(x)===r.card_id);return c&&(c.name+' '+c.n+' '+(r.printing||'')+' '+(r.grader||'')).toLowerCase().includes(q)}).slice(0,240).map(r=>{const c=D.cards.find(x=>cid(x)===r.card_id);if(!c)return '';const k=shKey(r),on=sel.has(k),i=SHP.pick.indexOf(k);
      return `<button type="button" class="shpk${on?' on':''}" data-shpk="${esc(k)}" aria-pressed="${on}">${on?`<i class="shn">${i+1}</i>`:''}<img src="${esc(c.th||c.img||'')}" alt="" loading="lazy"><span><b>${esc(c.name)}</b><small>${esc([r.grader?r.grader+' '+r.grade:'',r.printing,/1st/.test(r.edition||'')?'1st Ed':''].filter(Boolean).join(' · '))}</small></span></button>`}).join('');
    body=`<h2>Pick your showcase</h2><p class="mt">Tap up to ${max} cards or slabs, in the order you want them shown. ${SHP.pick.length} of ${max} picked.</p><input class="shq" data-shq type="search" placeholder="Search your cards" value="${esc(SHP.q)}"><div class="shpks">${rows||'<p class="mt">No cards match.</p>'}</div>
      <div class="row shfoot"><button type="button" class="pill" data-shsave${SHP.busy?' disabled':''}>Save picks</button><button type="button" class="clear" data-shauto>Let Jonin pick automatically</button><button type="button" class="clear" data-shback>Cancel</button></div>`}
  else{const sc=SHP.sc;
    body=`<h2>Share your collection</h2>
    <div class="shlink"><code>${esc(short)}</code><button type="button" class="pill" data-copy="${esc(at)}">Copy link</button><a class="clear" href="/@${esc(encodeURIComponent(MYP.handle))}">Open</a></div>
    <div class="shtip"><b>Put it in your Instagram bio</b><ol><li>Copy your link above.</li><li>In Instagram, go to your profile and tap <b>Edit profile</b>.</li><li>Tap <b>Links</b> → <b>Add external link</b>, paste it, and give it a title like “My collection”.</li></ol></div>
    <div class="shsc"><div class="schead"><b>Your showcase</b><span class="mt">${!sc?'':sc.length&&sc[0].pinned?'Your picks':'Picked automatically from your best cards'}</span><button type="button" class="clear" data-shpick>${sc&&sc.length&&sc[0].pinned?'Change picks':'Pick my cards'}</button></div>${!sc?'<p class="mt">Loading…</p>':sc.length?`<div class="scrow">${sc.map(scTile).join('')}</div>`:'<p class="mt">Add cards to your collection and your best ones show here.</p>'}</div>
    ${shStyles()}
    <div class="shstory"><div><b>Story image</b><p class="mt">${story?(SHP.card.current?'Post it to your Instagram Story with a link sticker to your page.':'Your latest changes show on this image within about 15 minutes.'):'Your image is being made. It shows here within about 15 minutes.'}</p>${story?`<a class="pill" href="${esc(story)}" download="${esc(MYP.handle)}-jonin-collection.png">⤓ Download Story image</a>`:''}</div>${story?`<img src="${esc(story)}" alt="Your Jonin collection Story image">`:''}</div>`}
  m.innerHTML=`<div class="slmodb shbox"><button type="button" class="x" data-shx aria-label="Close">×</button>${body}</div>`;
  if(keepFocus){const q=m.querySelector('[data-shq]');if(q){q.focus();q.setSelectionRange(q.value.length,q.value.length)}}}
async function shSave(items){if(SHP.busy)return;SHP.busy=true;shPaint();const r=await sb.rpc('set_showcase',{items});SHP.busy=false;
  if(r.error){toast('Could not save your showcase. Try again.');shPaint();return}
  const a=await sb.rpc('my_showcase');SHP.sc=(a&&!a.error&&a.data)||[];SHP.pick=null;SHP.q='';toast(items.length?'Showcase saved.':'Showcase is back to automatic.');shPaint()}
function shClick(e){const t=e.target,m=e.currentTarget;
  if(t===m||t.closest('[data-shx]')){shClose();return}
  {const st=t.closest('[data-shsty]');if(st){shStyle(st.dataset.shsty);return}}
  if(t.closest('[data-shpick]')){shStartPick();return}
  if(t.closest('[data-shback]')){SHP.pick=null;SHP.q='';shPaint();return}
  if(t.closest('[data-shauto]')){shSave([]);return}
  if(t.closest('[data-shsave]')){shSave(SHP.pick.map(k=>{const r=shItem(k)||{};return r.slab_id?{slab_id:r.slab_id}:{card_id:r.card_id,printing:r.printing||'',edition:r.edition||''}}));return}
  const pk=t.closest('[data-shpk]');if(pk){const k=pk.dataset.shpk,i=SHP.pick.indexOf(k);if(i>=0)SHP.pick.splice(i,1);else if(SHP.pick.length<8)SHP.pick.push(k);else toast('You can pick up to 8. Tap one to remove it first.');shPaint();return}}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-sharepanel]');if(b){e.preventDefault();sharePanel(b.dataset.sharepanel)}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.querySelector('.shmod'))shClose()});
// Card lists (2026-11-26): members make their own named lists of cards (e.g. "Trade binder", "Sasuke PC").
// Private to the owner for now (Supabase card_lists / card_list_items, owner-only RLS). card_lists.visibility and
// share_slug are already there so lists can be made public/shareable later.
// PLACEHOLDERS to revisit with David: lists hold whole cards (any version, no printing/edition); members only (signed-out
// visitors get a signup prompt); up to 50 lists and 1,000 cards per list (enforced in Supabase); newest-changed list first.
let LISTS=[],LITEMS=new Map(),OPENL='',LNEW=false,LREN=false,LDIRTY=false,LBUSY=false;
async function loadLists(){LISTS=[];LITEMS=new Map();if(!ME||!sbc())return;
  const [l,it]=await Promise.all([sb.from('card_lists').select('id,name,note,updated_at,created_at').order('updated_at',{ascending:false}).limit(100),sb.from('card_list_items').select('list_id,card_id,added_at').order('added_at',{ascending:false}).limit(50000)]);
  if(l.error)return;LISTS=l.data||[];LISTS.forEach(x=>LITEMS.set(x.id,[]));(it.data||[]).forEach(i=>{const a=LITEMS.get(i.list_id);if(a)a.push(i.card_id)});
  if(sel>=0&&list[sel])renderMyColl(list[sel]);if(VIEW==='mine'&&MTAB==='lists')renderMine()}
const lCount=id=>(LITEMS.get(id)||[]).length;
const lHas=(id,card)=>(LITEMS.get(id)||[]).includes(card);
function lBump(id){const i=LISTS.findIndex(x=>x.id===id);if(i>0){const [x]=LISTS.splice(i,1);LISTS.unshift(x)}}
function listBlock(c){const id=cid(c);
  if(!ME)return `<div class="lists"><div class="slh"><b>Lists</b></div><p class="mt" style="margin:0">Make your own card lists, like “Trade binder” or “Sasuke PC”.</p><div class="row"><button type="button" class="pill" data-auth="up">Sign up to make lists</button></div></div>`;
  const on=LISTS.filter(l=>lHas(l.id,id)).length;
  return `<div class="lists"><div class="slh"><b>Lists${on?' · in '+on:''}</b>${LNEW?'':'<button type="button" class="clear" data-lnew="card">+ New list</button>'}</div>
  ${LISTS.length?`<div class="lchips">${LISTS.map(l=>{const h=lHas(l.id,id);return `<button type="button" class="lchip${h?' on':''}" data-ltog="${esc(l.id)}" aria-pressed="${h}">${h?'✓ ':'+ '}${esc(l.name)}</button>`}).join('')}</div>`:(LNEW?'':'<p class="mt" style="margin:0">Make a list and add this card to it. Only you can see your lists.</p>')}
  ${LNEW?lForm('card'):''}</div>`}
const lForm=(where,val)=>`<div class="lform"><input id="lname" maxlength="60" placeholder="List name, e.g. Trade binder" value="${esc(val||'')}" autocomplete="off"><button type="button" class="pill" data-lsave="${where}">${val!=null?'Save':'Create'}</button><button type="button" class="clear" data-lcancel>Cancel</button><span class="mt" id="lmsg"></span></div>`;
function listsPane(){
  if(!ME)return `<div class="share"><span>Make your own card lists (a trade binder, a character PC, cards to grade…). Lists are saved to your account.</span><button type="button" class="pill" data-auth="up">Sign up</button><button type="button" class="clear" data-auth="in">Sign in</button></div>`;
  const L=LISTS.find(x=>x.id===OPENL);if(!L)OPENL='';
  if(!L){list=[];return `<div class="lhead"><span class="mt">Only you can see your lists.</span>${LNEW?'':'<button type="button" class="pill" data-lnew="pane">+ New list</button>'}</div>${LNEW?lForm('pane'):''}
    ${LISTS.length?`<div class="lgrid">${LISTS.map(l=>{const ids=LITEMS.get(l.id)||[],c0=ids.length?D.cards.find(c=>cid(c)===ids[0]):null;
      return `<button type="button" class="lcard" data-lopen="${esc(l.id)}"><span class="lth">${c0&&/^https:\/\//.test(c0.img||'')?`<img src="${esc(c0.img)}" alt="" loading="lazy" decoding="async">`:'<span aria-hidden="true">🗂️</span>'}</span><span><b>${esc(l.name)}</b><span class="mt">${ids.length.toLocaleString()} card${ids.length===1?'':'s'}</span></span></button>`}).join('')}</div>`
    :(LNEW?'':'<p class="empty">No lists yet. Make one here, or open any card and tap + New list.</p>')}`}
  const ids=LITEMS.get(L.id)||[],byId=new Map(D.cards.map(c=>[cid(c),c]));const items=ids.map(i=>byId.get(i)).filter(Boolean);list=items;
  return `<div class="lhead"><button type="button" class="clear" data-lback>‹ All lists</button>${LREN?'':`<h2>${esc(L.name)}</h2><span class="mt">${items.length.toLocaleString()} card${items.length===1?'':'s'} · private</span>`}
    ${LREN?lForm('ren',L.name):`<span class="lact"><button type="button" class="clear" data-lren>Rename</button>${items.length?`<button type="button" class="clear" data-copy="${esc(items.map(c=>c.n+'  '+c.name).join('\n'))}">Copy list</button>`:''}<button type="button" class="clear ldel" data-ldel>Delete list</button></span>`}</div>
  <div class="grid">${items.length?items.map((c,i)=>tile(c,i)).join(''):'<p class="empty">This list is empty. Open any card and tap this list’s name under Lists to add it.</p>'}</div>`}
async function lCreate(where){const i=$('#lname'),m=$('#lmsg'),name=(i?i.value:'').trim().replace(/\s+/g,' ');if(!name){if(m)m.textContent='Give it a name.';return}
  if(LISTS.some(l=>l.name.toLowerCase()===name.toLowerCase())){if(m)m.textContent='You already have a list with that name.';return}
  if(LBUSY)return;LBUSY=true;if(m)m.textContent='Saving…';const r=await sb.from('card_lists').insert({name:name.slice(0,60)}).select('id,name,note,updated_at,created_at').single();LBUSY=false;
  if(r.error){if(m)m.textContent=/50 lists/.test(r.error.message)?'You can have up to 50 lists.':'Could not save. Try again.';return}
  LISTS.unshift(r.data);LITEMS.set(r.data.id,[]);LNEW=false;
  if(where==='card'&&sel>=0&&list[sel]){await lToggle(r.data.id,list[sel])}else if(where==='pane'){OPENL=r.data.id}
  lRepaint()}
async function lToggle(lid,c){const id=cid(c),a=LITEMS.get(lid);if(!a)return;const had=a.includes(id);
  if(had)a.splice(a.indexOf(id),1);else a.unshift(id);lBump(lid);if(VIEW==='mine')LDIRTY=true;renderMyColl(c);
  const r=had?await sb.from('card_list_items').delete().match({list_id:lid,card_id:id}):await sb.from('card_list_items').insert({list_id:lid,card_id:id});
  if(r.error&&!(r.error.code==='23505')){if(had)a.unshift(id);else a.splice(a.indexOf(id),1);renderMyColl(c);const b=$('#mycoll');if(b)b.insertAdjacentHTML('beforeend',`<p class="mt" style="color:#ff8b8b;margin:0">${/1,000 cards/.test(r.error.message)?'That list is full (1,000 cards).':'Could not save. Check your connection and try again.'}</p>`)}}
async function lRename(){const L=LISTS.find(x=>x.id===OPENL),i=$('#lname'),m=$('#lmsg');if(!L)return;const name=(i?i.value:'').trim().replace(/\s+/g,' ');if(!name){if(m)m.textContent='Give it a name.';return}
  const r=await sb.from('card_lists').update({name:name.slice(0,60),updated_at:new Date().toISOString()}).eq('id',L.id).select('id,name,note,updated_at,created_at').single();if(r.error){if(m)m.textContent='Could not save. Try again.';return}
  Object.assign(L,r.data);LREN=false;lRepaint()}
async function lDelete(){const L=LISTS.find(x=>x.id===OPENL);if(!L)return;const n=lCount(L.id);
  if(!confirm(`Delete “${L.name}”${n?` and its ${n} card${n===1?'':'s'}`:''}? Your collection isn’t touched.`))return;
  const r=await sb.from('card_lists').delete().eq('id',L.id);if(r.error){toast('Could not delete the list. Try again.');return}
  LISTS=LISTS.filter(x=>x.id!==L.id);LITEMS.delete(L.id);OPENL='';lRepaint()}
function lRepaint(){if(sel>=0&&list[sel]&&!$('#ov').hidden){renderMyColl(list[sel]);if(VIEW==='mine')LDIRTY=true}else if(VIEW==='mine')renderMine();const i=$('#lname');if(i)i.focus()}
document.addEventListener('click',e=>{const t=e.target.closest('[data-lmine]');if(t)MTAB='lists'},true);
document.addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;const d=t.dataset;
  if(d.lnew!=null){LNEW=true;LREN=false;lRepaint()}
  else if(d.lcancel!=null){LNEW=false;LREN=false;lRepaint()}
  else if(d.lsave!=null){d.lsave==='ren'?lRename():lCreate(d.lsave)}
  else if(d.ltog!=null){const c=list[sel];if(c)lToggle(d.ltog,c)}
  else if(d.lopen!=null){OPENL=d.lopen;LNEW=false;LREN=false;renderMine();scrollTo(0,0)}
  else if(d.lback!=null){OPENL='';LREN=false;renderMine()}
  else if(d.lren!=null){LREN=true;renderMine()}
  else if(d.ldel!=null)lDelete()});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target&&e.target.id==='lname'){e.preventDefault();const b=document.querySelector('[data-lsave]');if(b)b.click()}});
// Refresh the open list (cards removed or added from the card panel) once the panel closes.
new MutationObserver(()=>{if($('#ov').hidden&&LDIRTY&&VIEW==='mine'){LDIRTY=false;renderMine()}}).observe($('#ov'),{attributes:true,attributeFilter:['hidden']});
document.addEventListener('keydown',e=>{if(e.target&&e.target.id==='lname'&&/^Arrow/.test(e.key))e.stopImmediatePropagation()},true);
gLoad();if(sbc()){sb.auth.getSession().then(async({data})=>{await setUser(data.session?data.session.user:null);AUTHREADY=true;paintAcct();if(ME&&recoverPending())setTimeout(()=>recoverOpen(),300)}).catch(()=>{AUTHREADY=true;paintAcct()});sb.auth.onAuthStateChange((ev,ses)=>{setUser(ses?ses.user:null);if(ev==='PASSWORD_RECOVERY'){try{sessionStorage.setItem('jrecover',String(Date.now()))}catch(_){}setTimeout(()=>{if(ME)recoverOpen()},300)}})}
// Homepage value/cards tracked ticker removed (David, Dec 19 2026). cards_tracked() stays in Supabase: pipeline/lists_build.py and export_cards.py still use its counts.
if(!sbc())AUTHREADY=true;paintAcct();loadFounding();
if(location.hash==='#signup'||location.hash==='#signin'){const m=location.hash==='#signin'?'in':'up';history.replaceState(null,'',location.pathname);setTimeout(()=>{if(!ME&&!hasSession())openAuth(m)},300)}
// Live images (audit fix 2026-11-27): only ask Supabase about the few cards with no image in cards.json yet, after the grid
// has drawn. Before, every visit downloaded every card's image link (6 calls) and held the grid back until it arrived.
function liveFill(){if(!D||document.documentElement.classList.contains('embed'))return;const miss=D.cards.filter(c=>!c.img).map(c=>'"'+c.s+':'+c.n+'"');if(!miss.length)return;
  fetch(SUPA+'/rest/v1/site_card_images?select=card_id,url&card_id=in.('+encodeURIComponent(miss.join(','))+')',{headers:{apikey:SUPA_KEY}}).then(r=>r.ok?r.json():[]).then(rows=>{if(applyLive(rows)&&VIEW==='cards')renderCards(true)}).catch(()=>{})}
// Live list only fills cards that have no image in cards.json yet (images are served from jonin.cards; see pipeline/mirror_images.py)
// Back from a card page: same search/filters (hash), render as many cards as before, then scroll back.
function restoreGrid(v){let g=null;try{g=JSON.parse(sessionStorage.getItem('jgrid')||'null');sessionStorage.removeItem('jgrid')}catch(_){}
  if(!g||g.h!==location.hash||g.v!==v)return;if(v==='cards')while(shown<Math.min(g.n||0,list.length))renderCards(false);
  const go=()=>scrollTo(0,g.y||0);go();requestAnimationFrame(go);setTimeout(go,300)}
// Embedded "Your collection" panel for card pages (/?embed=coll&card=ID). The same collection editor as before, so slabs,
// conditions, lists, scrolls and prompts all keep working. The frame sizes itself to the panel; the sign-in overlay
// takes the whole screen while open; toasts and prompts are moved onto the card page.
const EMBED=document.documentElement.classList.contains('embed');
function embedBoot(){const id=new URLSearchParams(location.search).get('card')||'',c=D.cards.find(x=>x.s+':'+x.n===id);
  const fr=window.frameElement,top=fr&&fr.ownerDocument;
  const root=document.createElement('div');root.id='embedroot';root.innerHTML=c?'<div class="mycoll" id="mycoll"></div>':'<p class="mt">Card not found.</p>';document.body.appendChild(root);
  {const b=document.createElement('base');b.target='_top';document.head.appendChild(b)}
  if(window.parent!==window&&parent.jtrack)window.jtrack=(n,d)=>parent.jtrack(n,d);
  if(!c||!fr)return;renderCards=()=>{};renderSets=()=>{};renderMine=()=>{};renderUser=()=>{};listView=()=>{};   // no grid here: grid refreshes (e.g. when member prices load) would swap the card being edited
  list=[c];sel=0;renderMyColl(c);
  const su=setUser;setUser=async u=>{await su(u);if(list[0]===c){sel=0;renderMyColl(c)}};
  const size=()=>{if(!fr.classList.contains('full'))fr.style.height=Math.ceil(root.getBoundingClientRect().height+4)+'px'};
  new ResizeObserver(size).observe(root);size();
  // Toast CSS (and the pill buttons inside them) copied onto the card page once.
  let cssDone=false;const copyCss=()=>{if(cssDone)return;cssDone=true;let out='';
    for(const sh of document.styleSheets){let rs;try{rs=sh.cssRules}catch(_){continue}for(const r of rs){const t=r.cssText;
      if(/gtoast|ptoast|sellask|slabask|\.mile|pbar/.test(t))out+=t+'\n';else if(r.selectorText&&/^\.pill\b/.test(r.selectorText))out+=r.cssText.replace(r.selectorText,r.selectorText.split(',').map(x=>'.gtoast '+x.trim()).join(','))+'\n'}}
    const st=top.createElement('style');st.textContent=out;top.head.appendChild(st)};
  const sync=()=>{const full=!!document.querySelector('body>.ov:not([hidden])');if(full!==fr.classList.contains('full')){fr.classList.toggle('full',full);root.style.visibility=full?'hidden':'';if(!full)size()}
    document.querySelectorAll('body>.gtoast').forEach(t=>{copyCss();top.querySelectorAll('body>.gtoast').forEach(x=>x.remove());
      t.addEventListener('click',e=>{const a=e.target.closest('[data-auth]');if(a){e.preventDefault();openAuth(a.dataset.auth)}
        if(e.target.closest('[data-sellgo]')){sellSet('done');const l=sellList();if(l&&navigator.clipboard)navigator.clipboard.writeText('My Jonin collection ('+plural(sellCount(),'card')+'):\n'+l).catch(()=>{})}});
      top.body.appendChild(t)})};
  new MutationObserver(sync).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});sync();
  // ← → still flip cards when focus is inside the panel.
  document.addEventListener('keydown',e=>{if(e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||!$('#authov').hidden)return;const t=e.target;if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))return;
    const k=e.key==='ArrowLeft'?'prev':e.key==='ArrowRight'?'next':'';const a=k&&top.querySelector('.cnav a[data-key="'+k+'"]');if(a){e.preventDefault();top.defaultView.location.href=a.href}})}
function applyLive(rows){if(!D||!rows||!rows.length)return false;const m={};rows.forEach(r=>{if(r&&r.url)m[r.card_id]=r.url});let n=0;D.cards.forEach(c=>{const u=m[c.s+':'+c.n];if(u&&/^https:\/\//.test(u)&&!c.img){c.img=u;n++}});return n>0}
// ---------- Homepage search: suggestions, context links, collection shortcut (2026-12-01) ----------
// Cards come from cards.json (already in the page); everything else (characters, sets, sealed, rankings, guides, news)
// from /search-index.json, built by pipeline/build_pages.py and loaded the first time someone uses the search box.
const jt=(n,p)=>{try{if(window.jtrack)jtrack(n,p||{})}catch(_){}};
let SIP=null;function loadSI(){if(!SIP)SIP=fetch('/search-index.json').then(r=>r.ok?r.json():null).then(d=>{if(d&&d.v===1){SI=d;CHIX=null;QPC.clear();PHC.clear();if(S.q&&VIEW==='cards'){renderCards(true);if(SUGON)sugOpen()}else paintCtx()}}).catch(()=>{});return SIP}
const sKey=t=>String(t||'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9&]+/g,' ').trim();
// 4 exact, 3 starts with, 2 a word starts with, 1 contains (3+ letters). 0 = no match.
function tScore(text,q){const a=sKey(text),b=sKey(q);if(!b||!a)return 0;if(a===b)return 4;if(a.startsWith(b))return 3;if((' '+a).includes(' '+b))return 2;return b.length>=3&&a.includes(b)?1:0}
const chFace=sl=>'/chars/'+sl+'.webp';
function siChars(q,min){if(!SI)return [];return SI.chars.map(x=>[x,Math.max(tScore(x[1],q),...x[2].map(n=>tScore(n,q)))]).filter(x=>x[1]>=min).sort((a,b)=>b[1]-a[1]||b[0][3]-a[0][3]).map(x=>x[0])}
function siSets(q,min){if(!SI)return [];const k=sKey(q),m=k.match(/^set (\d{1,2}|tp\d|t\d)$/);
  return SI.sets.map(x=>[x,m?(x[0].toLowerCase()===m[1]?4:0):Math.max(tScore(x[2],q),x[3]&&sKey(x[3])===k?4:0)]).filter(x=>x[1]>=min).sort((a,b)=>b[1]-a[1]).map(x=>x[0])}
const siSealed=(q,min)=>!SI?[]:SI.sealed.map(x=>[x,tScore(x[1],q)]).filter(x=>x[1]>=Math.max(min,2)).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
const siPages=q=>!SI||sKey(q).length<3?[]:SI.pages.map(x=>[x,tScore(x[1],q)]).filter(x=>x[1]>=2).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
const symOf=id=>{const s=D&&D.byId[id];return s&&s.symbol?symUrl(s.symbol):''};
const hl=(t,q)=>{const i=t.toLowerCase().indexOf(q.toLowerCase());return q&&i>=0?esc(t.slice(0,i))+'<mark>'+esc(t.slice(i,i+q.length))+'</mark>'+esc(t.slice(i+q.length)):esc(t)};
let SUGON=false,SUGI=-1,SUGL=[];
function sugItems(){const q=S.q,out=[];
  if(!q){SI&&['naruto','sasuke','itachi','kakashi'].forEach(sl=>{const c=SI.chars.find(x=>x[0]===sl);if(c)out.push({g:'Popular characters',ty:'character',href:'/character/'+sl+'/',ic:`<img class="fc" src="${chFace(sl)}" alt="" width="32" height="32" loading="lazy">`,t1:c[1]+' cards',t2:'Character collection',t3:c[3]+' cards'})});
    [['/most-valuable/','Most valuable by character','Rankings from verified sales','$'],['/price-guide/','Naruto CCG price guide','Prices by set and rarity','$'],['/sets/','Every set','28 main sets, packs, tins and promos','▦']].forEach(([h,t1,t2,g])=>out.push({g:'Explore',ty:'page',href:h,ic:`<span class="gl" aria-hidden="true">${g}</span>`,t1,t2}));return out}
  const P=qPrep(),cs=(S.sort?list.map(c=>[c,relScore(c)]).sort((a,b)=>b[1]-a[1]).map(x=>x[0]):list).slice(0,5);
  cs.forEach(c=>out.push({g:'Cards',ty:'card',href:cardUrl(c),card:c,ic:/^https:\/\//.test(c.th||c.img||'')?`<img class="th" src="${esc(c.th||c.img)}" alt="" width="30" height="42" loading="lazy" onerror="this.style.visibility='hidden'">`:'<span class="gl" aria-hidden="true">#</span>',t1:hl(c.name,P.core),raw:1,t2:c.n+' · '+setName(c.s)+' · '+(RNAME[c.src]||c.r),t3:band(c)?band(c)+(c.prn?' · '+c.prn+' sale'+(c.prn===1?'':'s'):''):''}));
  const ch=siChars(P.core||q,2).slice(0,2);
  ch.forEach(x=>out.push({g:'Characters',ty:'character',href:'/character/'+x[0]+'/',ic:`<img class="fc" src="${chFace(x[0])}" alt="" width="32" height="32" loading="lazy">`,t1:x[1]+' cards',t2:'Character collection'+(x[4]?' · rankings':''),t3:x[3]+' cards'}));
  siSets(P.core||q,2).slice(0,2).forEach(x=>out.push({g:'Sets',ty:'set',href:'/set/'+x[1]+'/',ic:symOf(x[0])?`<img class="sy" src="${esc(symOf(x[0]))}" alt="" width="28" height="28" loading="lazy">`:'<span class="gl" aria-hidden="true">▦</span>',t1:x[2],t2:(x[4]==='Main'?'Set '+x[0]:x[4])+(x[6]?' · '+x[6]:'')+' · checklist',t3:x[5]?x[5]+' cards':''}));
  const rk=[];if(ch[0]&&tScore(ch[0][1],P.core||q)>=3||ch[0]&&ch[0][2].some(n=>tScore(n,P.core||q)>=3)){const c=ch[0];if(c[4])rk.push(['/character/'+c[0]+'/most-valuable/','Most valuable '+c[1]+' cards','From verified sales']);if(c[5])rk.push(['/character/'+c[0]+'/most-popular/','Most popular '+c[1]+' cards','Collector votes'])}
  siPages(q).forEach(x=>{if(rk.length<3&&!rk.some(r=>r[0]===x[0]))rk.push([x[0],x[1],x[2]])});
  rk.slice(0,3).forEach(([h,t1,t2])=>out.push({g:'Rankings and guides',ty:'page',href:h,ic:'<span class="gl" aria-hidden="true">'+(/news|articles/.test(h)?'✎':'$')+'</span>',t1,t2}));
  siSealed(P.core||q,2).slice(0,2).forEach(x=>out.push({g:'Sealed product',ty:'sealed',href:'/sealed/'+x[0]+'/',ic:'<span class="gl" aria-hidden="true">▣</span>',t1:x[1],t2:'Sealed product'}));
  return out}
function sugOpen(){const box=$('#qsug'),inp=$('#q');if(!box||document.activeElement!==inp||VIEW!=='cards'){sugClose();return}
  SUGL=sugItems();SUGI=-1;if(!SUGL.length){sugClose();return}let g='',h='';
  SUGL.forEach((it,i)=>{if(it.g!==g){g=it.g;h+=`<div class="sg" role="presentation">${esc(g)}${g==='Cards'?`<span>${list.length.toLocaleString()} found</span>`:''}</div>`}
    h+=`<div class="so" role="option" id="qo${i}" data-si="${i}" aria-selected="false">${it.ic}<span><span class="t1">${it.raw?it.t1:esc(it.t1)}</span><span class="t2">${esc(it.t2||'')}</span></span><span class="t3">${esc(it.t3||'')}</span></div>`});
  if(S.q&&list.length>5)h+=`<div class="so sall" role="option" id="qoall" data-si="all" aria-selected="false">See all ${list.length.toLocaleString()} cards for “${esc(S.q)}”</div>`;
  box.innerHTML=h;box.hidden=false;inp.setAttribute('aria-expanded','true');inp.removeAttribute('aria-activedescendant');SUGON=true}
function sugClose(){const box=$('#qsug');if(box){box.hidden=true;box.innerHTML=''}$('#q').setAttribute('aria-expanded','false');$('#q').removeAttribute('aria-activedescendant');SUGON=false;SUGI=-1}
function sugMove(d){const os=[...document.querySelectorAll('#qsug .so')],n=os.length;if(!n)return;SUGI=((SUGI+1+d)%(n+1)+n+1)%(n+1)-1;
  os.forEach((o,i)=>o.setAttribute('aria-selected',i===SUGI));if(SUGI>=0){$('#q').setAttribute('aria-activedescendant',os[SUGI].id);os[SUGI].scrollIntoView({block:'nearest'})}else $('#q').removeAttribute('aria-activedescendant')}
function sugGo(el){const k=el.dataset.si;if(k==='all'){sugCommit();return}const it=SUGL[+k];if(!it)return;jt('search-pick',{type:it.ty,pos:+k+1,empty:S.q?0:1});if(it.card)saveGrid();sugClose();location.href=it.href}
// Enter with nothing picked: keep the results, close the list, and on phones put the keyboard away.
function sugCommit(){sugClose();if(S.q)jt('search-submit',{results:list.length});if(matchMedia('(pointer:coarse)').matches)$('#q').blur();const g=$('#grid');if(g&&g.getBoundingClientRect().top>innerHeight*.8)g.scrollIntoView({block:'start',behavior:'smooth'})}
// Context links under the filters: the character, set or sealed page behind a search or filter, and how the search was read.
function paintCtx(){const el=$('#ctx');if(!el||!D)return;const links=[];let ux='';
  if(S.q){const P=qPrep(),t=P.core||S.q;const ch=siChars(t,3)[0];
    if(ch){links.push(`<a class="pri" href="/character/${ch[0]}/"><img src="${chFace(ch[0])}" alt="" width="22" height="22">${esc(ch[1])} character page</a>`);if(ch[4])links.push(`<a href="/character/${ch[0]}/most-valuable/">Most valuable ${esc(ch[1])} cards</a>`);if(ch[5])links.push(`<a href="/character/${ch[0]}/most-popular/">Most popular ${esc(ch[1])} cards</a>`)}
    const st=P.f.set?SI&&SI.sets.find(x=>x[0]===P.f.set):siSets(t,3)[0];if(st)links.push(`<a class="pri" href="/set/${st[1]}/">${symOf(st[0])?`<img class="sy" src="${esc(symOf(st[0]))}" alt="" width="22" height="22">`:''}${esc(st[2])} checklist</a>`);
    siSealed(t,3).slice(0,1).forEach(x=>links.push(`<a href="/sealed/${x[0]}/">${esc(x[1])}</a>`));
    if(P.fk&&!QNOF)ux=`<span class="ux">Showing ${Object.entries(P.f).map(([k,v])=>[].concat(v).map(x=>'<b>'+esc(FLBL[k](x))+'</b>').join(' or ')).join(' · ')} cards${P.core?' matching “'+esc(P.core)+'”':''}.</span>`}
  else{if(S.set&&D.byId[S.set]){const s=D.byId[S.set];links.push(`<a class="pri" href="/set/${esc(s.id.toLowerCase())}/">${s.symbol?`<img class="sy" src="${esc(symUrl(s.symbol))}" alt="" width="22" height="22">`:''}${esc(s.name)} checklist and completion</a>`)}
    if(S.chars.length===1){const q=QUICK.find(([l,v])=>v==='char:'+S.chars[0]);if(q){const sl=q[0].toLowerCase().replace(/[^a-z0-9]+/g,'-');links.push(`<a class="pri" href="/character/${sl}/"><img src="${chFace(sl)}" alt="" width="22" height="22">${esc(q[0])} character page</a>`)}}}
  el.innerHTML=links.length?'<span class="ck">Related</span>'+links.join('')+ux:ux;el.hidden=!el.innerHTML}
function afterRender(){$('#v-cards').classList.toggle('act',active());paintCtx();
  const st=$('#qstat');if(st)st.textContent=S.q?(list.length?list.length.toLocaleString()+' cards found for '+S.q:'No cards found for '+S.q):'';
  if(S.q&&!list.length){clearTimeout(afterRender.t);const t=S.q.slice(0,80);afterRender.t=setTimeout(()=>{if(S.q.slice(0,80)===t)jt('search-none',{term:t})},1500)}}
// Sort: while searching, the default is "Best match" and market value becomes its own choice.
function paintSort(){const el=$('#sortsel');if(!el)return;const sg=SIGNED(),dk=DEFK();if(!S.q&&S.sort===dk)S.sort='';const m=(S.q?'q':'n')+(sg?'s':'g');
  // '' is the default for you (Best match while searching); the other sorts keep their own values.
  const lab=new Map(SORTS.map(([k,l])=>[k||'px-d',l]));
  if(el.dataset.m!==m){el.dataset.m=m;const first=S.q?['','Best match']:['',lab.get(dk)];
    el.innerHTML=[first,...[...lab].filter(([k])=>S.q||k!==dk)].map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}el.value=S.sort;sortCap()}
// What the current order is based on, next to the card count (David, Dec 6 2026). PLACEHOLDER wording.
const SCAP={'px-d':['by raw price','Highest raw price first: the price on each card (its most-sold version, raw copies only). Cards with no raw sales go last.'],
  px:['by raw price','Lowest raw price first: the price on each card (its most-sold version, raw copies only). Cards with no raw sales go last.'],
  'gx-d':['by graded price','Highest graded price first: PSA 10, else the highest PSA grade sold.'],gx:['by graded price','Lowest graded price first: PSA 10, else the highest PSA grade sold.'],
  top:['by top raw sale','Each card’s single highest verified raw sale.'],topg:['by top graded sale','Each card’s single highest verified graded sale.'],
  'rec-d':['by newest sale','Card with the newest verified sale (raw or graded) first. The date shows under each price.'],best:['by best match','Closest match to your search first.']};
function sortCap(){const el=$('#scap');if(!el)return;const c=SCAP[SK()];el.textContent=c?'· '+c[0]:'';el.title=c?c[1]:'';el.hidden=!c}
// Your collection: a one-line shortcut for anyone who has marked cards (signed in or on this device). Read from the
// collection already in this page, never written into the page HTML, so nothing private is cached or shared.
function paintYC(){const el=$('#yc');if(!el||!D||EMBED)return;const have=new Set(),want=new Set();
  for(const [k,v] of COLL){const a=k.split('|');if(v>0)(a[3]==='have'?have:want).add(a[0])}SLABS.forEach(x=>{if(slabsHave())have.add(x.card_id)});
  if(!have.size&&!want.size){el.hidden=true;el.innerHTML='';return}
  let best=null;const by={};D.cards.forEach(c=>{if(have.has(cid(c)))by[c.s]=(by[c.s]||0)+1});
  D.sets.forEach(s=>{const h=by[s.id]||0,n=s.count||0;if(!h||!n||h>=n)return;const p=h/n;if(!best||p>best.p||(p===best.p&&n-h<best.left))best={s,p,left:n-h}});
  el.innerHTML=`<span class="yk">Your collection</span><span><b>${have.size.toLocaleString()}</b> card${have.size===1?'':'s'}${want.size?` · <b>${want.size.toLocaleString()}</b> wanted`:''}</span>`
    +(best?`<span>Closest set: <a href="/set/${esc(best.s.id.toLowerCase())}/#missing" data-jt="home-continue">${esc(best.s.name)}</a><span class="ybar" aria-hidden="true"><i style="width:${Math.floor(best.p*100)}%"></i></span>${best.left} to go</span>`:'')
    +`<a href="#mine" data-v="mine">My collection →</a>`;el.hidden=false}
function searchBoot(){const q=$('#q'),wrap=$('#qwrap');if(!q)return;paintSort();$('#qx').hidden=!q.value;if(S.q)loadSI();paintYC();
  q.addEventListener('focus',()=>{loadSI().then(()=>{if(document.activeElement===q)sugOpen()});sugOpen()});
  q.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();if(!SUGON)sugOpen();else sugMove(1)}else if(e.key==='ArrowUp'){if(SUGON){e.preventDefault();sugMove(-1)}}
    else if(e.key==='Enter'){e.preventDefault();const o=SUGI>=0&&document.querySelectorAll('#qsug .so')[SUGI];if(o)sugGo(o);else sugCommit()}
    else if(e.key==='Escape'){if(SUGON){e.preventDefault();sugClose()}else if(q.value){e.preventDefault();clearQ()}}
    else if(e.key==='Tab')sugClose()});
  $('#qsug').addEventListener('mousedown',e=>e.preventDefault());
  $('#qsug').addEventListener('click',e=>{const o=e.target.closest('.so');if(o)sugGo(o)});
  wrap.addEventListener('focusout',e=>{if(!wrap.contains(e.relatedTarget))setTimeout(()=>{if(!wrap.contains(document.activeElement))sugClose()},120)});
  $('#qx').addEventListener('click',()=>{clearQ();q.focus()});
  $('#explore')&&$('#explore').addEventListener('click',e=>{const a=e.target.closest('a');if(a)jt('home-explore',{to:a.getAttribute('href')})});
  $('#ctx').addEventListener('click',e=>{const a=e.target.closest('a');if(a)jt('search-context',{to:a.getAttribute('href')})});
  // keep the shortcut current as cards are marked, and once the collection loads after sign-in
  const rm=refreshMarks;refreshMarks=function(){rm.apply(this,arguments);paintYC()}}
function clearQ(){const q=$('#q');q.value='';S.q='';$('#qx').hidden=true;writeHash();renderCards(true);if(document.activeElement===q)sugOpen();else sugClose()}
fetch('cards.json').then(r=>r.json()).then(async d=>{D=d;setTimeout(liveFill,1500);D.byId={};D.sets.forEach(s=>{D.byId[s.id]=s;if(s.id==='21')s.symbol='symbols/21.png'});
  $('#qn').textContent='('+QUICK.length+')';favFirst();
  $('#ftog').addEventListener('click',e=>{e.stopPropagation();const o=$('#fbar').classList.toggle('fopen');$('#ftog').setAttribute('aria-expanded',String(o))});
  {const d=$('#quick');d.addEventListener('toggle',()=>{try{localStorage.setItem('jq',d.open?'0':'1')}catch(_){}})}
  $('#rars').innerHTML=RARS.map(([k,l])=>`<button class="pill" data-r="${k}" aria-pressed="false">${k?rsym(k)+' ':''}${l}</button>`).join('');$('#types').innerHTML=TYPES.map(k=>`<button class="pill" data-ty="${k}" aria-pressed="false">${k||'All types'}</button>`).join('');
  buildSetList();buildDetails();
  if(EMBED){embedBoot();return}renderSets();searchBoot();const v=readHash();if(S.type||DETAILS.some(([k])=>dOn(k)))GF_OPEN=true;view(v);renderCards(true);restoreGrid(v);let rf='';try{rf=document.referrer?new URL(document.referrer).hostname:''}catch(_){}track('view',{page:v,ref:rf.slice(0,80)||null})}).catch(()=>{$('#count').textContent='Could not load cards'});

// Bulk add (David, Dec 5 2026): quick-add a whole set from its checklist, or import a pasted / CSV card list, into Haves.
// The window (public/bulk-add.js) builds the list; this saves it the same way single adds are saved. Every add counts
// as normal (+1 copy each time, scrolls and milestones included: David's call).
window.JoninBulk={data:()=>D,signed:()=>!!ME,combos,cid,
  // Set binder (public/binder.js, Dec 21 2026): what you have of a card, your slabs, and one-version saves.
  loaded:()=>AUTHREADY||!sb,rows(id){const out=[];for(const [k,q] of COLL){if(!k.startsWith(id+'|'))continue;const a=k.split('|');if(a[3]==='have'&&q>0)out.push({p:a[1],e:a[2],q})}return out},
  condsFor:(id,p,e)=>condsOf(ck(id,p,e,'have')),slabs:()=>SLABS,setHave:(c,p,e,q,conds)=>setItem(c,p,e,'have',q,conds||null,true),
  repaint(){if(VIEW==='mine')renderMine()},
  async add(items){if(!items.length)return {ok:true,n:0};const touched=new Map(),now=new Date().toISOString();let copies=0;
    for(const it of items){const q=Math.max(1,Math.min(999,+it.q||1)),id=cid(it.c),k=ck(id,it.p,it.e,'have');
      if(!touched.has(k))touched.set(k,[COLL.get(k),CONDS.get(k)]);const a=condsOf(k);for(let i=0;i<q;i++)a.push(CONDOK.has(it.cond)?it.cond:'NM');
      COLL.set(k,(COLL.get(k)||0)+q);CONDS.set(k,a);copies+=q}
    const done=ok=>{refreshMarks();if(VIEW==='mine')renderMine();if(window.jtrack)jtrack('collection-bulk-add',{n:copies,signed_in:!!ME,ok});return {ok,n:copies}};
    if(!ME){gSave();paintAcct();return done(true)}
    const rows=[...touched.keys()].map(k=>{const a=k.split('|');return {user_id:ME.id,card_id:a[0],printing:a[1],edition:a[2],kind:'have',qty:COLL.get(k),conds:condsOf(k),updated_at:now}});
    let ok=true;for(let i=0;i<rows.length;i+=400){const part=rows.slice(i,i+400),r=await sb.from('collection_items').upsert(part);
      if(r.error){ok=false;part.forEach(x=>{const k=ck(x.card_id,x.printing,x.edition,'have'),[q0,c0]=touched.get(k);if(q0)COLL.set(k,q0);else COLL.delete(k);if(c0)CONDS.set(k,c0);else CONDS.delete(k)})}}
    if(ok)mileCheck();return done(ok)},
  // Quick add (David, Dec 17 2026): slabs from the same box, then "List any for sale?" for the new ones.
  // PSA cert on its own: psa-lookup without a card finds the card (needs PSA API access; until then it comes back queued).
  card:id=>D&&D.cards.find(x=>cid(x)===id)||null,
  async psaLookup(cert){if(!ME||!sb)return {status:'signin'};sb.rpc('slab_seen',{p_cert:String(cert)}).then(()=>{},()=>{});try{const r=await sb.functions.invoke('psa-lookup',{body:{cert}});return r.error||!r.data?{status:'queued'}:r.data}catch(_){return {status:'queued'}}},
  async addSlabs(items){const rows=[];items.forEach(it=>{for(let i=0;i<Math.max(1,Math.min(20,+it.q||1));i++)rows.push({card_id:cid(it.c),printing:it.p,edition:it.e||'',grader:it.grader,grade:String(it.grade).slice(0,12),cert:i===0&&it.cert?String(it.cert).slice(0,30):null,counted:slabsHave()})});
    if(!rows.length)return {ok:true,slabs:[]};let made=[];
    if(ME){const r=await sb.from('collection_slabs').insert(rows).select('id,card_id,printing,edition,grader,grade,cert,counted,psa_status,psa_front');if(r.error)return {ok:false,slabs:[]};made=r.data||[]}
    else{made=rows.map((x,i)=>Object.assign({id:'g'+Date.now()+'-'+i},x))}
    SLABS.push(...made);if(!ME){gSave();paintAcct()}
    const have=made.filter(x=>x.counted).map(x=>({c:D.cards.find(c=>cid(c)===x.card_id),p:x.printing,e:x.edition,q:1,cond:'NM'})).filter(x=>x.c);
    if(have.length)await this.add(have);else{refreshMarks();if(VIEW==='mine')renderMine();if(ME)mileCheck()}
    if(window.jtrack)try{jtrack('collection-quick-slabs',{n:made.length,signed_in:!!ME})}catch(_){}return {ok:true,slabs:made}},
  async vendor(){if(!ME)return null;if(!VENDOR)await loadVendor();return VENDOR},
  async saveContact(kind,contact){const r=await sb.rpc('set_sell_contact',{p_kind:kind,p_contact:contact});if(r.error)throw r.error;if(VENDOR){VENDOR.contact_kind=r.data.kind;VENDOR.contact=r.data.contact;VENDOR.contact_url=r.data.url}},
  async listSlab(id,o){const s=SLABS.find(x=>String(x.id)===String(id));if(!s)throw new Error('That slab isn’t in your collection.');return vList(s,o)},
  async done(){await loadVendor();vRefresh()},
  // Slab scanner (public/slab-scan.js, David Dec 17 2026): its own access list, profiles.can_scan (db/129), set in Jonin Hub.
  seller:()=>!!(ME&&MYP&&MYP.can_scan),
  ebay:(url,id,spot)=>url+(url.indexOf('?')>-1?'&':'?')+epnTag(spot||'slab-scan',id).replace(/&amp;/g,'&'),
  slabByCert:cert=>SLABS.find(x=>String(x.cert||'')===String(cert))||null,
  async prices(id){if(!ME||!sb)return {est:[],sales:[]};const [e,s]=await Promise.all([
      sb.from('price_estimates').select('printing,edition,grader,grade,estimate,sales_count,last_sold_at,last_price').eq('card_id',id),
      sb.rpc('member_card_sales',{p_card_id:id})]);
    return {est:e.error?null:(e.data||[]),sales:s.error?[]:(s.data||[])}},
  // Raw card scanner (slab-scan.js raw mode, David Dec 17 2026): raw estimates by condition (price_estimates_cond), the
  // version's overall estimates (price_estimates, for the all-conditions fallback), raw comps with condition, and
  // the card's live eBay listings (card_listings, the same list as the card page's Available to buy).
  // Raw card Snap scanner (slab-scan.js, David Dec 17 2026): one photo -> card-identify Edge Function (Gemini reads name +
  // number, Jonin finds the card). {check:true} only returns the member's snaps left.
  async identify(body){if(!ME||!sb)return {status:'signin'};try{const r=await sb.functions.invoke('card-identify',{body});
    if(r.error){try{return await r.error.context.json()}catch(_){return {status:'error'}}}return r.data||{status:'error'}}catch(_){return {status:'error'}}},
  // Lot list (slab-scan.js, David Dec 17 2026): only the raw estimates, for pricing cards on the scan list.
  async rawEst(id){if(!ME||!sb)return {cond:null,est:[]};const [c,e]=await Promise.all([
      sb.from('price_estimates_cond').select('printing,edition,condition,estimate,sales_count').eq('card_id',id),
      sb.from('price_estimates').select('printing,edition,grader,grade,estimate,sales_count').eq('card_id',id).eq('grader','Raw')]);
    return {cond:c.error?null:(c.data||[]),est:e.error?[]:(e.data||[])}},
  async rawPrices(id){if(!ME||!sb)return {cond:null};const [c,e,s,l]=await Promise.all([
      sb.from('price_estimates_cond').select('printing,edition,condition,estimate,sales_count,last_sold_at,last_price').eq('card_id',id),
      sb.from('price_estimates').select('printing,edition,grader,grade,estimate,sales_count,last_sold_at,last_price').eq('card_id',id).eq('grader','Raw'),
      cardComps(id),
      sb.rpc('card_listings',{p_card_id:id})]);
    return {cond:c.error?null:(c.data||[]),est:e.error?[]:(e.data||[]),comps:s||[],list:l.error?[]:(l.data||[])}}};
const bulkBtns=()=>'<button type="button" class="pill" data-bulk="set" title="Tick the cards you have from a set checklist and add them all at once">＋ Add a whole set</button><button type="button" class="pill" data-bulk="import" title="Paste card numbers, slabs or PSA certs, or upload a CSV">⚡ Quick add</button>';
}

