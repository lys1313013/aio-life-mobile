// 第二轮沿用第一轮的数据、表单、筛选与本地操作。
const refinedPlans = [
  ["常用折叠","常用运动放在顶部，下面一次展开一组。"],
  ["一行常用","常用只占一行，还能同时展开多个分组。"],
  ["双列启停","一行两项，点开关启停，点名称编辑。"],
  ["常用成组","把常用运动当作首组，展开其他组时自动收起。"],
  ["底部常用","列表随手滚动，四个常用入口留在拇指旁。"],
  ["常用分栏","上方直达常用，左侧切组，右侧直接启停。"],
  ["图标侧栏","左侧用图标找组，右侧用两列放下更多运动。"],
  ["左栏直达","常用和分组共用左栏，右侧按需显示开关。"],
  ["联动折叠","左右联动定位，右侧还能单独收起各组。"],
  ["双视图","折叠、分栏随时切换，保留刚才查看的分组。"]
];

// 常用入口只记录原项目的字符串 ID，颜色、启停和名称始终按当前列表读取。
const usualIds = ['103','201','203','501'].map(code=>'261226010000000'+code);
const usualGroup = {id:'usual', name:'常用运动', color:'#e59b17', icon:'mdi:star', on:true};
const mutedIndicator = '<span class="off-dot" aria-hidden="true"></span>';
const expandedAttr = open => 'aria-expanded="'+open+'"';
const pressedAttr = selected => 'aria-pressed="'+selected+'"';
const childButton = (item,cls='') => button('edit','编辑'+item.name+(item.on?'':'，已禁用'),
  badge(item,'plain')+nameOf(item)+(item.on?'':mutedIndicator), 'leaf '+cls,item.id);
const manageGroup = g => tool('tools','管理'+g.name,'ellipsis',g.id,'more');
const childPlus = g => tool('new','在'+g.name+'新增子分类','plus',g.id,'child-plus');

class RefinedDemo extends SportDemo {
  constructor(design,home) {
    super(design,home);
    this.skin = 'refined r'+design;
    this.layout = design>5 ? 'split' : 'fold';
    this.commonOpen = true;
    this.multi = [2,3,5,9].includes(design);
    this.openGroups = new Set(this.data.slice(0,design===9 ? this.data.length : [2,3].includes(design)?2:1).map(g=>g.id));
    if (design===4) this.expanded = usualGroup.id;
  }
  get permanentSearch() { return false; }

  header() {
    const filterState = [this.rootStatus?'分组'+statuses[this.rootStatus]:'',this.childStatus?'子分类'+statuses[this.childStatus]:'']
      .filter(Boolean).join(' · ');
    const title = this.searching ? `<div class="lookup">
      <label class="search-field">${icon('search')}
        <input class="query" type="search" aria-label="搜索分类或运动" placeholder="搜索分类或运动" enterkeyhint="search" value="${text(this.query)}">
        ${button('clear','清空搜索',icon('x'),'clear','',this.query?'':'hidden')}
      </label>
      ${button('cancel-search','取消搜索','取消','action')}
    </div>` : `<div class="nav">
      ${tool('back',this.goBackTarget(),'chevron-left','','return')}<h1>运动分类</h1>
      <div class="nav-actions">
        ${tool('search','搜索分类或运动','search')}
        ${tool('filter','筛选运动分类','settings-2','',this.filterActive?'filtered':'')}
        ${tool('new','新增一级分类','plus','','create')}
      </div>
    </div>`;
    return `<header class="mobile-head">${title}${filterState ?
      `<div class="filter-summary">${button('reset-filter','清除筛选',filterState+icon('x'))}</div>`:''}</header>`;
  }
  usual(visible) {
    const available = visible.filter(g=>g.on).flatMap(g=>g.items).filter(x=>x.on);
    return usualIds.map(id=>findItem(available,id)).filter(Boolean);
  }
  shortcuts(items,style) {
    if (!items.length) return '';
    const label = style==='strip' || style==='foot' ? '常用' : '常用运动';
    const collection = items.map(x=>button('edit','编辑常用运动'+x.name,badge(x)+nameOf(x),'usual-link',x.id)).join('');
    const collapsible = ['card','top'].includes(style);
    return `<section class="favorites ${style}" aria-label="常用运动">
      ${collapsible?button('usual',(this.commonOpen?'收起':'展开')+'常用运动',
        label+icon('chevron-down'),'usual-heading','',expandedAttr(this.commonOpen)):
        `<h2 class="usual-label">${label}</h2>`}
      ${this.commonOpen || !collapsible?`<div class="usual-items" style="--amount:${items.length}">${collection}</div>`:''}
    </section>`;
  }
  miniTiles(g) {
    const v = this.design;
    const withAdd = ![2,5,9].includes(v);
    const shortNameLimit = [1,7,9,10].includes(v) ? 5 : 6;
    return `<div class="leaves">
      ${g.items.map(x=>childButton(x,x.name.length>shortNameLimit?'long-name':'')).join('')}
      ${withAdd?button('new','在'+g.name+'新增子分类',icon('plus')+'新增','leaf add-leaf',g.id):''}
      ${!g.items.length && !withAdd?'<p class="no-children">暂无子分类</p>':''}
    </div>`;
  }
  fastSwitches(g) {
    return `<div class="quick-switches">
      ${g.items.map(x=>`<div class="quick-row${x.name.length>5?' long-name':''}">
        ${button('edit','编辑'+x.name,nameOf(x)+(usualIds.includes(x.id)&&x.on&&g.on?icon('mdi:star','often'):''),
          'quick-name',x.id)}${toggle(x)}
      </div>`).join('')}
      ${button('new','在'+g.name+'新增子分类',icon('plus')+'新增','quick-add',g.id)}
    </div>`;
  }
  open(id) { return this.multi ? this.openGroups.has(id) : this.expanded===id; }
  disclosure(g) {
    const open = this.open(g.id);
    const common = g.id === usualGroup.id;
    const summary = this.design===4 && !open && g.items.length ? `<span class="sample">${g.items.slice(0,3).map(x=>text(x.name)).join('、')}${g.items.length>3?'…':''}</span>`:'';
    const arrow = button('fold',(open?'收起':'展开')+'分组'+g.name,
      icon('chevron-down'),'disclose',g.id,expandedAttr(open));
    const title = this.design===9 ?
      nameOf(g)+marker(g) :
      badge(g)+`<span class="fold-copy">${nameOf(g)}${summary}</span>`+marker(g)+this.count(g);
    const inlineArrow = open && [2,5,9].includes(this.design);
    const main = button('fold',(open?'收起':'展开')+g.name+(g.on?'':'，已禁用'),title+(inlineArrow?icon('chevron-down','inline-arrow'):''),
      'fold-main',g.id,expandedAttr(open));
    const extra = open && !common ? manageGroup(g) : '';
    const add = inlineArrow ? childPlus(g):'';
    const childContent = common ? this.shortcuts(g.items,'embedded') : this.design===3 ? this.fastSwitches(g) : this.miniTiles(g);
    return `<section class="fold${open?' opened':''}${common?' usual-fold':''}" data-group="${g.id}" ${tint(g)}>
      <div class="fold-head">${main}${extra}${add}${inlineArrow?'':arrow}</div>
      ${open ? childContent : ''}
    </section>`;
  }
  folded(visible,items) {
    const v = this.design;
    let prefix = '';
    if (v===1) prefix = this.shortcuts(items,'card');
    if (v===2) prefix = this.shortcuts(items,'strip');
    if (v===4 && items.length) prefix = this.disclosure({...usualGroup,items});
    return `<div class="fold-list scroll">${prefix}${visible.map(g=>this.disclosure(g)).join('')}</div>
      ${v===5 ? this.shortcuts(items,'foot') : ''}`;
  }
  rail(visible,items) {
    const v=this.design;
    const options = v===7 && items.length ? [{...usualGroup,items},...visible] : visible;
    return `<nav class="rail scroll" aria-label="分组">
      ${v===8 && items.length ? this.shortcuts(items,'side')+'<h2 class="rail-title">分组</h2>' : ''}
      ${options.map(g=>button('select',g.name+(g.on?'':'，已禁用'), (v===7 || v===10 ? badge(g,'plain') : '')+
        `<span class="rail-name">${nameOf(g)}${marker(g)}</span>`, 'rail-tab',g.id,pressedAttr(this.active===g.id))).join('')}
    </nav>`;
  }
  usualDetails(items) {
    return `<div class="split-panel">
      <div class="group-heading"><h2>常用运动</h2></div>
      <div class="split-items scroll" data-page="usual">${items.map(item=>{
        const group = this.item(item.parent);
        return `<div class="usual-detail">
          ${button('edit','编辑常用运动'+item.name,badge(item,'small')+
            `<span class="path-name">${nameOf(item)}<span>${text(group.name)}</span></span>`,'sport-name',item.id)}
          ${tool('select','查看'+group.name,'chevron-right',group.id,'to-parent')}
        </div>`;
      }).join('')}</div>
    </div>`;
  }
  rightColumn(g,items) {
    const v = this.design;
    if (g.id===usualGroup.id) return this.usualDetails(items);
    const title = button('edit','编辑分组'+g.name,nameOf(g)+marker(g)+(v===8?icon('pencil'):''),'heading-edit',g.id);
    const content = v===7 ? this.miniTiles(g) : this.rows(g,
      v===8 && !this.managing?'edit':v===10?'check':'switch');
    return `<div class="split-panel" ${tint(g)}>
      <div class="group-heading">${title}${v===8?this.manageButton():v===7?manageGroup(g):editGroup(g)}</div>
      <div class="split-items scroll swipe-area" data-page="${g.id}">${content}</div>
    </div>`;
  }
  divided(visible,items) {
    const v=this.design;
    const current = this.active===usualGroup.id && v===7 && items.length ? usualGroup : findItem(visible,this.active) || visible[0];
    this.active = current.id;
    const panel = v===9 ? `<div class="linked scroll" data-page="linked">
      ${visible.map(g=>this.disclosure(g)).join('')}
    </div>` : this.rightColumn(current,items);
    return `${v===6?this.shortcuts(items,'top'):''}
      <div class="split">${this.rail(visible,items)}${panel}</div>`;
  }
  viewPicker() {
    return `<div class="view-picker"><h2>全部分组</h2>
      <div role="group" aria-label="列表布局">
        ${button('layout','折叠视图','折叠','', 'fold',pressedAttr(this.layout==='fold'))}
        ${button('layout','分栏视图','分栏','', 'split',pressedAttr(this.layout==='split'))}
      </div>
    </div>`;
  }
  content() {
    const visible = this.filtered();
    if (this.query.trim()) return this.results(visible);
    if (!visible.length) return this.empty();
    const items = this.usual(visible);
    const extra = this.design===10 ? this.shortcuts(items,'strip')+this.viewPicker() : '';
    return extra+(this.layout==='fold'?this.folded(visible,items):this.divided(visible,items));
  }
  // 第九版让右侧的自然滚动与左侧的定位按钮双向联动。
  trackSection(pane) {
    if (!pane.isConnected || pane.scrollTop===this.lastSync) return;
    this.lastSync = pane.scrollTop;
    const list = [...pane.querySelectorAll('[data-group]')];
    const atEnd = pane.scrollTop>0 && pane.scrollTop + pane.clientHeight >= pane.scrollHeight-1;
    const visibleTop = pane.scrollTop + list[0].offsetTop;
    const active = atEnd ? list.at(-1) : list.filter(section=>section.offsetTop <= visibleTop).at(-1) || list[0];
    if (!active || this.active===active.dataset.group) return;
    this.active = active.dataset.group;
    for (const item of this.screen.querySelectorAll('.rail-tab')) {
      const on = item.dataset.id===this.active;
      item.setAttribute('aria-pressed',String(on));
      if (on) item.scrollIntoView({block:'nearest'});
    }
  }
  restore(position) {
    super.restore(position);
    const pane = this.screen.querySelector('.linked');
    if (pane) {
      this.lastSync = pane.scrollTop;
      pane.addEventListener('scroll',()=>this.trackSection(pane),{passive:true});
    }
  }
  selectGroup(id) {
    this.managing = false;
    if (this.design===9) this.openGroups.add(id);
    super.selectGroup(id);
    if (this.design===9) {
      const pane = this.screen.querySelector('.linked');
      const target = pane.querySelector('[data-group="'+id+'"]');
      // 定位时保留首卡的上边距，吸顶组名不会压住首行运动。
      pane.scrollTop = target.offsetTop - pane.firstElementChild.offsetTop;
      this.lastSync = pane.scrollTop;
    }
  }
  foldGroup(id,target) {
    const wasOpen = this.open(id);
    if (this.multi) {
      if (wasOpen) this.openGroups.delete(id);
      else this.openGroups.add(id);
    } else {
      this.expanded = wasOpen ? '' : id;
    }
    if (!wasOpen && id!==usualGroup.id) this.active = id;
    this.draw(this.baseScroll);
    this.refocus(target);
    const group = this.screen.querySelector('[data-group="'+id+'"]');
    if (!group) return;
    const scroller = group.closest('.scroll');
    group.scrollIntoView({block:group.offsetHeight>scroller.clientHeight?'start':'nearest'});
  }
  finishChange(reveal,note) {
    if (reveal) {
      const item = this.item(reveal);
      this.openGroups.add(item.parent || item.id);
      if (this.panel.type==='edit' && this.panels.at(-2)?.type==='group') {
        this.panels.splice(-2,1);
      }
    }
    super.finishChange(reveal,note);
    if (reveal) {
      const item = this.item(reveal);
      const root = item.parent || item.id;
      const focus = this.screen.querySelector('[data-group="'+root+'"]') || this.screen.querySelector('.split-items');
      const row = focus?.querySelector('[data-act="edit"][data-id="'+reveal+'"]');
      if (row) row.scrollIntoView({block:'nearest'});
    }
  }
  act(action,id,target) {
    if (['tools','usual','layout','fold'].includes(action)) {
      this.node.querySelector('.notice').textContent = '';
      this.remember();
      this.lastY = this.baseScroll;
      if (action==='tools') return this.push({type:'group',id});
      if (action==='fold') return this.foldGroup(id,target);
      if (action==='usual') this.commonOpen = !this.commonOpen;
      if (action==='layout') {
        if (this.layout===id) return;
        this.layout = id;
        this.expanded = this.active;
      }
      this.draw(this.baseScroll);
      this.refocus(target);
      if (action==='layout' && this.layout==='fold') {
        this.screen.querySelector('.opened')?.scrollIntoView({block:'nearest'});
      }
      return;
    }
    super.act(action,id,target);
  }
}
globalThis.exerciseGallery = {plans:refinedPlans, Demo:RefinedDemo, edition:'第二轮 · 折叠与分栏'};
