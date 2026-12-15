const $=q=>document.querySelector(q), all=q=>[...document.querySelectorAll(q)];
const icon=(name)=>'<svg class="icon"><use href="#'+name+'"/></svg>';
function menu(open){$('nav').classList.toggle('open',open);$('.menu').setAttribute('aria-expanded',open);$('.menu use').setAttribute('href',open?'#x':'#menu')}
$('.menu').onclick=()=>menu(!$('nav').classList.contains('open'));
all('nav a').forEach(a=>a.onclick=()=>menu(false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('nav').classList.contains('open')){menu(false);$('.menu').focus()}});
$('#rays').innerHTML=Array.from({length:15},(_,i)=>'<path fill="currentColor" d="M16 19l.4-17 3.5-.5L19 19Z" transform="rotate('+(i*24+(i%3)*1.2)+' 18 18)"/>').join('');
const features=all('.choices button');
features.forEach((button,index)=>{
  button.onclick=()=>{
    features.forEach((el,i)=>{
      el.setAttribute('aria-expanded',String(i===index));
      for(const id of el.getAttribute('aria-controls').split(' ')) document.getElementById(id).hidden=i!==index;
    });
  };
});
let held=true;
$('#hold').onclick=()=>{
  held=!held;
  $('#qstate').textContent=held?'En attente':'Prêt';
  $('#qstate').classList.toggle('ready',!held);
  $('#hold').innerHTML=icon('controls')+(held?'Reprendre':'Suspendre')+' l’inscription';
};
document.addEventListener('click',e=>{if($('nav').classList.contains('open')&&!e.composedPath().includes($('header')))menu(false)});
const mist=$('.mist');
if($('#sky').getContext){
  try{clouds($('#sky'),$('#veil'))}catch{mist.classList.add('fallback')}
}

const tabs=all('.proof-tabs [role=tab]');
function activateTab(target){
  for(const tab of tabs){
    const show=target===tab;
    tab.setAttribute('aria-selected',String(show));
    tab.tabIndex=show?0:-1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden=!show;
  }
}
tabs.forEach((tab,i)=>{
  tab.addEventListener('click',()=>activateTab(tab));
  tab.addEventListener('keydown',e=>{
    const jump={ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length,Home:0,End:tabs.length-1};
    if(!Object.hasOwn(jump,e.key))return;
    e.preventDefault();
    const next=tabs[jump[e.key]];
    activateTab(next);
    next.focus();
  });
});
const story=$('.story'),exampleSwitch=$('.theme-switch');
const motion=matchMedia('(prefers-reduced-motion: reduce)');
let timer,nearby=!('IntersectionObserver' in window),manual=false;
function setMode(dark){
  story.dataset.part=dark?'dark':'light';
  exampleSwitch.setAttribute('aria-checked',String(dark));
}
function autoDemo(dark){
  setMode(dark);
  timer=setTimeout(()=>autoDemo(!dark),dark?5600:3200);
}
function syncMotion(){
  clearTimeout(timer);
  const run=nearby&&!motion.matches&&!document.hidden;
  story.classList.toggle('is-running',run);
  if(manual)return;
  if(run)autoDemo(false);
  else if(motion.matches)setMode(true);
}
exampleSwitch.addEventListener('click',()=>{
  clearTimeout(timer);
  manual=true;
  setMode(story.dataset.part!=='dark');
});
if('IntersectionObserver' in window){
  const skyObserver=new IntersectionObserver(([entry])=>mist.classList.toggle('offscreen',!entry.isIntersecting));
  skyObserver.observe(mist);
  const storyObserver=new IntersectionObserver(([entry])=>{
    const inView=entry.isIntersecting&&entry.intersectionRatio>=.38;
    if(!entry.isIntersecting)manual=false;
    if(inView!==nearby){nearby=inView;syncMotion()}
  },{threshold:[0,.38]});
  storyObserver.observe(story);
}
motion.addEventListener('change',syncMotion);
document.addEventListener('visibilitychange',()=>{
  document.body.classList.toggle('paused',document.hidden);
  syncMotion();
});
syncMotion();
