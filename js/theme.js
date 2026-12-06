// Sets light or dark mode before the page draws, so it never flashes the wrong theme.
(function(){var p='light';try{p=JSON.parse(localStorage.getItem('locker:theme'))||'light'}catch(e){}
var d=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';window.__dotInk=d?'244,244,245':'0,0,0';
var m=document.querySelector('meta[name=theme-color]');if(m)m.content=d?'#09090b':'#f5f5f6'})()
