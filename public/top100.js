/* Graded / Raw tabs (David, Dec 6 2026): show one list at a time. Without JS both lists show and the tabs are anchors.
   #raw (or #graded) in the address opens that tab. */
(function(){
  var tabs=document.querySelectorAll('.t1tab[data-tab]');if(tabs.length<2)return;
  function show(id,push){
    var ok=false;for(var i=0;i<tabs.length;i++)if(tabs[i].getAttribute('data-tab')===id)ok=true;
    if(!ok)id=tabs[0].getAttribute('data-tab');
    for(var j=0;j<tabs.length;j++){var t=tabs[j],on=t.getAttribute('data-tab')===id,sec=document.getElementById(t.getAttribute('data-tab'));
      t.setAttribute('aria-selected',on?'true':'false');if(sec)sec.hidden=!on}
    if(push&&history.replaceState)history.replaceState(null,'','#'+id);
  }
  for(var k=0;k<tabs.length;k++)tabs[k].addEventListener('click',function(ev){ev.preventDefault();show(this.getAttribute('data-tab'),true)});
  // Keep the tab bar just under the site header, whose height changes with screen width.
  var bar=document.querySelector('.t1tabs'),hd=document.querySelector('body>header');
  function pin(){if(bar&&hd)bar.style.top=Math.round(hd.getBoundingClientRect().height)+'px'}
  pin();window.addEventListener('resize',pin);
  show((location.hash||'').slice(1),false);
  window.addEventListener('hashchange',function(){show((location.hash||'').slice(1),false)});
})();
