// 全部方案和单页共用入口，同一份 HTML 也可以离线查看与对比。
const stage = document.getElementById('stage');
document.getElementById('icons').innerHTML = symbols;
const {plans, Demo, edition} = globalThis.exerciseGallery || {plans:concepts, Demo:SportDemo, edition:'移动端原型'};
const serial = id => String(id).padStart(2,'0');
const numbered = id => serial(id)+' '+plans[id-1][0];
const initial = Number(document.body.dataset.design);
const theme = matchMedia('(prefers-color-scheme: dark)');
let dark = theme.matches;
let current = [];
let comparing = false;
let selected = [];
let focused = 0;
let galleryY = 0;
let observer;
const sessions = new Map();

const galleryButton = (cmd,label,body,cls='',attrs='') =>
  `<button type="button" class="${cls}" aria-label="${label}" data-cmd="${cmd}" ${attrs}>${body}</button>`;
const themeSwitch = () => galleryButton('theme',dark?'切换浅色':'切换深色',icon(dark?'sun':'moon'),'theme-toggle');
const catalogLink = () => `<a href="#all" class="catalog-link" aria-label="方案总览">${icon('layout-grid')}方案总览</a>`;
const brand = () => `<div class="identity"><span>${icon('activity')}</span>AIO Life</div>`;
function setTheme() {
  document.documentElement.classList.toggle('dark',dark);
  stage.querySelectorAll('.theme-toggle').forEach(button=>{button.outerHTML=themeSwitch();});
}
function openCatalog() { location.hash = 'all'; }
function previewCard([name,note],i) {
  const id = i+1;
  return `<article class="concept">
    <div class="mini" aria-hidden="true" inert><div></div></div>
    <div class="caption"><h2><span>${serial(id)}</span>${name}</h2>${icon('chevron-right')}</div>
    <p>${note}</p>
    <a class="expand" href="#${serial(id)}" data-key="${id}" aria-label="体验${numbered(id)}"></a>
  </article>`;
}
function catalog() {
  stage.innerHTML = `<div class="overview">
    <header class="overview-head">
      <div>${brand()}<h1>运动分类<span>${edition}</span></h1></div>
      <div class="gallery-tools">${galleryButton('compare','选择两个方案对比',icon('arrow-left-right')+'对比','compare')}${themeSwitch()}</div>
    </header>
    <div class="intro"><p>点击体验，页内返回键可回到总览。</p><span>10 个方案 · 本地模拟数据</span></div>
    <div class="concept-grid">${plans.map(previewCard).join('')}</div>
    <footer class="credits">基于 12 组、81 项运动预设。修改仅保留在本次预览中。</footer>
  </div>`;
  observer = new ResizeObserver(entries=>{
    for (const {target,contentRect} of entries) target.firstElementChild.style.transform='scale('+contentRect.width/390+')';
  });
  stage.querySelectorAll('.mini').forEach((node,i)=>{
    const demo = new Demo(i+1);
    demo.mount(node.firstElementChild,true);
    observer.observe(node);
  });
  syncCompare();
  window.scrollTo(0,galleryY);
}
function syncCompare() {
  stage.querySelector('.overview').classList.toggle('selecting',comparing);
  const trigger = stage.querySelector('.compare');
  trigger.innerHTML = comparing?'取消对比':icon('arrow-left-right')+'对比';
  trigger.setAttribute('aria-label',comparing?'取消对比':'选择两个方案对比');
  const line = stage.querySelector('.intro p');
  line.setAttribute('aria-live','polite');
  line.textContent = comparing ? selected.length?'已选 '+numbered(selected[0])+'，再选一个。':'选择两个方案并排体验。' : '点击体验，页内返回键可回到总览。';
  stage.querySelectorAll('.concept').forEach((node,i)=>{
    node.classList.toggle('chosen',selected.includes(i+1));
    const a = node.querySelector('a');
    a.setAttribute('aria-label',(comparing?(selected.includes(i+1)?'取消选择':'选择'):'体验')+numbered(i+1));
  });
}
function oneDesign(id) {
  return `<div class="workbench">
    <aside class="sidebar">
      <div class="tools-line">${catalogLink()}${themeSwitch()}</div>
      <h1>运动分类</h1>
      <nav aria-label="切换方案">${plans.map(([label],i)=>
        `<a href="#${serial(i+1)}" ${id===i+1?'aria-current="page"':''}><span>${serial(i+1)}</span>${label}${id===i+1?icon('chevron-right'):''}</a>`
      ).join('')}</nav>
      <div class="footnote">本地模拟数据${galleryButton('reset','还原当前示例',icon('rotate-cw')+'还原','reset')}</div>
    </aside>
    <div class="single">
      <div class="frame" data-number="${id}"></div>
      <p class="explain">${plans[id-1][1]}</p>
    </div>
  </div>`;
}
function twoDesigns(ids) {
  return `<div class="comparison">
    <header class="tools-line">${catalogLink()}
      <div class="pair-tabs">${ids.map((id,i)=>galleryButton('choose-'+i,numbered(id),numbered(id),'',`aria-pressed="${i===focused}"`)).join('')}</div>
      ${themeSwitch()}</header>
    <div class="pair">${ids.map((id,i)=>`
      <div class="paired ${i===focused?'foreground':''}">
        <div class="caption"><a aria-label="单独打开${numbered(id)}" href="#${serial(id)}">${numbered(id)}${icon('chevron-right')}</a>
          ${galleryButton('reset-'+id,'还原'+numbered(id),icon('rotate-cw'),'reset')}</div>
        <div class="frame" data-number="${id}"></div>
      </div>`).join('')}
    </div></div>`;
}
function mountFrames() {
  stage.querySelectorAll('.frame').forEach(frame=>{
    const id = Number(frame.dataset.number);
    if (!sessions.has(id)) {
      const node = document.createElement('div');
      frame.append(node);
      const demo = new Demo(id,openCatalog);
      demo.mount(node);
      sessions.set(id,demo);
    } else frame.replaceChildren(sessions.get(id).node);
  });
}
function route() {
  if (stage.querySelector('.overview')) galleryY = window.scrollY;
  observer?.disconnect();
  const parts = location.hash ? location.hash.slice(1).split('+').map(Number) : [initial];
  current = [...new Set(parts.filter(id=>Number.isInteger(id) && id>0 && id<=10))].slice(0,2);
  focused = 0;
  selected = [];
  comparing = false;
  stage.classList.toggle('playing',!!current.length);
  document.title = '运动分类 · '+(current.map(numbered).join(' / ') || globalThis.exerciseGallery?.edition || '10 个移动端原型');
  if (!current.length) return catalog();
  stage.innerHTML = current.length === 1 ? oneDesign(current[0]) : twoDesigns(current);
  window.scrollTo(0,0);
  mountFrames();
  stage.querySelector('.sidebar [aria-current]')?.scrollIntoView({block:'nearest'});
}
stage.addEventListener('click',event=>{
  const link = event.target.closest('.expand');
  if (comparing && link) {
    event.preventDefault();
    const id = Number(link.dataset.key);
    selected = selected.includes(id)?[]:[...selected,id];
    if (selected.length===2) location.hash = selected.map(serial).join('+');
    else syncCompare();
    return;
  }
  const cmd = event.target.closest('[data-cmd]')?.dataset.cmd;
  if (!cmd) return;
  if (cmd === 'theme') { dark = !dark; setTheme(); }
  if (cmd === 'compare') { comparing = !comparing; selected = []; syncCompare(); }
  if (cmd.startsWith('reset')) {
    const id = Number(cmd.split('-')[1]) || current[0];
    sessions.delete(id);
    const frame = stage.querySelector('[data-number="'+id+'"]');
    frame.replaceChildren();
    mountFrames();
  }
  if (cmd.startsWith('choose-')) {
    focused = Number(cmd.split('-')[1]);
    stage.querySelectorAll('.paired').forEach((node,i)=>node.classList.toggle('foreground',i===focused));
    stage.querySelectorAll('.pair-tabs button').forEach((node,i)=>node.setAttribute('aria-pressed',String(i===focused)));
  }
});
document.addEventListener('keydown',e=>{
  if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || e.target.closest('input, [role="dialog"]')) return;
  if (e.key==='Escape') {
    if (comparing) { comparing=false; selected=[]; syncCompare(); }
    else if (current.length) openCatalog();
  } else if (current.length===1 && ['ArrowLeft','ArrowRight'].includes(e.key) && !e.target.closest('.phone')) {
    location.hash = serial((current[0]+(e.key==='ArrowRight'?0:8))%10+1);
  }
});
window.addEventListener('hashchange',route);
setTheme();
route();
