// 仅在当前预览里编辑。所有原型都从同一组模拟数据开始。
const text = value => String(value).replace(/[&<>"']/g, c =>
  ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
const icon = (key, cls = '') =>
  `<svg class="icon ${cls}" aria-hidden="true" focusable="false"><use href="#${key.includes(':') ? key.replace(':','-') : 'lucide-'+key}"/></svg>`;
const button = (action, label, content, cls = '', id = '', props = '') =>
  `<button type="button" class="${cls}" data-act="${action}" data-id="${id}" aria-label="${text(label)}" ${props}>${content}</button>`;
const tool = (act, label, glyph, id = '', cls = '') => button(act, label, icon(glyph), 'tool '+cls, id);
const nameOf = item => `<span class="name">${text(item.name)}</span>`;
const tint = item => `style="--art:${item.color}"`;
const badge = (item, cls = '') => `<span class="badge ${cls}" ${tint(item)}>${icon(item.icon)}</span>`;
const marker = item => item.on ? '' : '<span class="off">已禁用</span>';
const chevron = icon('chevron-right','chevron');
const statuses = ['全部','已启用','已禁用'];
const matches = (item, filter) => filter === 0 || (item.on ? 1 : 2) === filter;
const editGroup = group => tool('edit', '编辑分组'+group.name, 'ellipsis', group.id, 'more');
const addChild = group => button('new','在'+group.name+'新增子分类', icon('plus')+'新增子分类','add-child',group.id);
const findItem = (items, id) => items.find(x => x.id === id);
const switchButton = (action, label, on, id = '', check = false) =>
  button(action, label, check ? `<span class="check">${on ? icon('check') : ''}</span>` : '<span class="track"></span>',
    check ? 'check-hit' : 'switch', id, `role="switch" aria-checked="${on}"`);
const toggle = (item, check) => switchButton('toggle','启用'+item.name,item.on,item.id,check);
const segmented = (action, title, selected) =>
  `<div class="segment" role="group" aria-label="${title}">${statuses.map((s,i) =>
    button(action, s, s, '', i, 'aria-pressed="'+(i === selected)+'"')).join('')}</div>`;

// 07 和 10 用几何图形衬托原有运动图标，颜色和图标跟随编辑结果。
function scenery(group, index, wide = false) {
  const patterns = [
    `<circle cx="86" cy="26" r="15" fill="#ffca65"/>
     <path opacity=".17" d="M0 61 29 42 42 51 71 30 99 49 133 37 180 59V98H0Z"/>
     <path opacity=".32" d="M0 76 35 56 62 67 96 47 120 57 152 34 180 51V98H0Z"/>
     <path opacity=".53" d="M0 91Q47 91 86 70T180 64V98H0Z"/>
     <path opacity=".8" d="M145 73h8l-5-9h4l-6-13-6 13h4l-5 9h5v5h1zM31 82h6l-4-7h3l-5-11-5 11h3l-4 7h5v4h1z"/>
     <path opacity=".82" d="M0 91Q61 73 102 80T180 72V98H0Z"/>`,
    `<circle cx="140" cy="28" r="15" fill="#ffcb68"/>
     <path opacity=".18" d="M0 49Q42 20 101 49T180 22V98H0Z"/>
     <path opacity=".38" d="M0 75Q48 33 116 60T180 49V98H0Z"/>
     <path opacity=".65" d="M0 72Q55 89 107 74T180 66V98H0Z"/>
     <path opacity=".75" stroke="white" fill="none" stroke-width="2" d="M8 89Q44 72 87 84T172 81"/> `,
    `<circle cx="98" cy="47" r="40" fill="#fff" opacity=".53"/>
     <path d="M0 80 180 38V98H0" opacity=".23"/>
     <g fill="none" stroke="currentColor" stroke-width="2" opacity=".48">
       <path d="M0 61 180 19M135 98 95 0M0 83 180 41"/><ellipse cx="119" cy="56" rx="43" ry="26" transform="rotate(-13 119 56)"/>
     </g>`,
    `<circle cx="82" cy="48" r="42" opacity=".13"/>
     <path d="M0 73Q65 -19 122 56T180 31V98H0" opacity=".22"/>
     <path d="M0 51Q34 34 83 72T180 37V98H0" opacity=".34"/>
     <path d="M12 18v14m-7-7h14m118-12v18m-9-9h18" stroke="currentColor" stroke-width="2" opacity=".6"/>`,
    `<circle class="halo" cx="90" cy="43" r="34" fill="#fff" opacity=".78"/>
     <path d="M0 53Q44 86 109 64T180 43V98H0" opacity=".2"/>
     <path d="M0 85Q46 55 95 75T180 54V98H0" opacity=".36"/>
     <path d="M0 93Q57 89 104 83T180 84V98H0" opacity=".68"/>`,
    `<path opacity=".13" d="M0 56 62 0h34L0 88zm180-14-62 56H84l96-88z"/>
     <path opacity=".35" d="m0 37 41-37H0zm180 24-41 37h41z"/>
     <path opacity=".69" d="m0 23 24-23H0zm180 52-24 23h24z"/>
     <ellipse cx="91" cy="82" rx="37" ry="5" opacity=".23"/>`,
    `<path opacity=".23" d="M0 0h43l26 98H0zM180 0h-14l-26 98h40z"/>
     <path opacity=".48" d="M0 0h18l26 98H0z"/>
     <path opacity=".24" d="M0 63h180v35H0z"/>
     <path stroke="#fff" opacity=".55" stroke-width="2" d="M0 71h180M0 83h180"/>`,
    `<path d="M0 0h180v18H0z" opacity=".2"/>
     <path fill="none" stroke="currentColor" stroke-width="10" opacity=".3" d="M24 98V0m132 98V0"/>
     <path fill="none" stroke="currentColor" stroke-width="2" opacity=".26" d="M42 98V0m96 98V0"/>
     <circle cx="90" cy="44" r="37" opacity=".09"/>`,
    `<circle cx="90" cy="48" r="66" opacity=".18"/>
     <circle cx="90" cy="48" r="42" class="halo" fill="#fff" opacity=".63"/>
     <path d="m7 51 25-29M148 72l25-29M15 62l15-17m120 6 15-17" stroke="currentColor" stroke-width="4" opacity=".55" stroke-linecap="round"/>`,
    `<path opacity=".17" d="M0 25h36v15h29v16h30v15h85v27H0z"/>
     <path opacity=".27" d="M180 16h-18v18h-24v18h-21v18H92v28h88z"/>
     <path opacity=".32" d="M0 77h180v21H0z"/>
     <path stroke="white" opacity=".5" stroke-width="1.5" d="M0 85h180"/>`,
    `<path d="M0 77 117 0h63v19L66 98H0z" opacity=".13"/>
     <path d="M0 68h180v30H0z" opacity=".22"/>
     <path d="M24 76h132l16 12H8z" opacity=".55"/>
     <path d="M5 52 41 28m-4 15 32-22m63 14 43-29" stroke="white" stroke-width="3" stroke-linecap="round" opacity=".8"/>`,
    `<circle cx="90" cy="42" r="40" opacity=".13"/>
     <g opacity=".42"><circle cx="32" cy="44" r="6"/><circle cx="159" cy="81" r="9"/><circle cx="142" cy="20" r="4"/></g>
     <path d="M44 66v18m-9-9h18m92-48v20m-10-10h20M17 8v12m-6-6h12" stroke="currentColor" stroke-width="3" opacity=".53"/>`
  ];
  const pattern = patterns[index] || Array.from({length:8}, (_,i) =>
    `<path d="M${(i-2)*32} 100l${[68,-60,32][index%3]} -104h19l${[-68,60,-32][index%3]} 104Z" opacity="${0.04+i*.025}"/>`).join('');
  const ink = group.color === '#ffffff' ? '#7d899d' : group.color;
  return `<span class="artwork${wide?' wide-art':''}" aria-hidden="true" style="--ink:${ink}">
    <svg viewBox="0 0 180 98" fill="currentColor" preserveAspectRatio="xMidYMid slice">${pattern}
      <use href="#${group.icon.replace(':','-')}" x="${index===0?77:61}" y="${index===0?13:14}" width="62" height="62" class="athlete"/>
    </svg></span>`;
}

class SportDemo {
  constructor(design, home) {
    this.design = design;
    this.home = home;
    this.data = JSON.parse(JSON.stringify(groups));
    this.rootStatus = this.childStatus = 0;
    this.query = '';
    this.searching = this.managing = false;
    this.active = this.data[0].id;
    this.expanded = this.active;
    this.detail = '';
    this.panels = [];
    this.positions = new Map();
    this.sequence = 0;
  }

  mount(node, preview = false) {
    this.node = node;
    node.className = 'phone '+(this.skin || 'v'+this.design);
    node.innerHTML = '<div class="screen"></div><div class="layers"></div><div class="notice" role="status"></div>';
    this.screen = node.querySelector('.screen');
    this.layers = node.querySelector('.layers');
    this.draw();
    if (preview) return;
    node.addEventListener('click', event => {
      const target = event.target.closest('button[data-act]');
      if (target) this.act(target.dataset.act, target.dataset.id, target);
      else if (event.target.matches('.shade')) this.dismiss();
    });
    node.addEventListener('input', event => {
      const input = event.target;
      if (input.matches('.query')) {
        this.query = input.value;
        this.refreshResults();
      }
      if (input.matches('.draft-name')) {
        this.panel.draft.name = input.value;
        this.layers.querySelector('.form-error').hidden = true;
      }
    });
    node.addEventListener('keydown', e => {
      if (e.key === 'Escape' && (this.panel || this.detail || this.searching || this.query || this.managing)) {
        e.stopPropagation();
        this.back();
      } else if (e.key === 'Enter' && !e.isComposing && e.target.matches('.draft-name')) {
        e.preventDefault();
        this.save();
      } else if (e.key === 'Enter' && !e.isComposing && e.target.matches('.query')) {
        e.target.blur();
      } else if (e.key === 'Tab' && this.panel) {
        const focusable = [...this.layers.querySelectorAll('button:enabled,input')].filter(x => x.getClientRects().length);
        const from = e.shiftKey ? focusable[0] : focusable.at(-1);
        if (document.activeElement === from) {
          e.preventDefault();
          focusable[e.shiftKey ? focusable.length-1 : 0].focus();
        }
      }
    });
    this.gestures();
  }
  get panel() { return this.panels.at(-1); }
  get filterActive() { return Boolean(this.rootStatus || this.childStatus); }
  get permanentSearch() { return [1,2,3,8].includes(this.design); }
  item(id) {
    for (const group of this.data) {
      if (group.id === id) return group;
      const child = findItem(group.items, id);
      if (child) return child;
    }
  }
  filtered() {
    const term = this.query.trim().toLowerCase();
    const hit = item => [item.name,...(item.aliases || [])].some(n => n.toLowerCase().includes(term));
    return this.data.filter(g => matches(g,this.rootStatus)).map(g => {
      const groupMatch = !term || hit(g);
      const items = g.items.filter(x => matches(x,this.childStatus) && (groupMatch || hit(x)));
      return {...g,items,groupMatch};
    }).filter(g => g.items.length || (g.groupMatch && !this.childStatus));
  }
  goBackTarget() {
    return this.panels.length || this.detail || this.query || this.searching || this.managing ? '返回' : '返回方案总览';
  }
  header() {
    const v = this.design;
    const inGroup = this.detail && this.item(this.detail);
    const isLarge = !inGroup && [2,7].includes(v) && !this.searching;
    const textTitle = inGroup && v!==7 ? text(inGroup.name) : '运动分类';
    const actions = inGroup
      ? tool('new','新增子分类','plus',inGroup.id,'create')
      : (this.permanentSearch ? '' : tool('search','搜索分类或运动','search')) +
        tool('filter','筛选运动分类','settings-2','',this.filterActive ? 'filtered':'') +
        tool('new','新增一级分类','plus','','create');
    const showSearch = !inGroup && (this.permanentSearch || this.searching);
    const manage = [1,3,8].includes(v) && !this.searching;
    return `<header class="mobile-head">
      <div class="nav ${isLarge ? 'big-nav':''} ${inGroup ? 'in-group':''}">
        ${tool('back',this.goBackTarget(),'chevron-left','','return')}
        ${isLarge?'':`<h1>${textTitle}</h1>`}
        <div class="nav-actions">${actions}</div>
      </div>
      ${isLarge?`<h1 class="large-title">${textTitle}</h1>`:''}
      ${showSearch ? `<div class="lookup">
        <label class="search-field">${icon('search')}
          <input class="query" type="search" aria-label="搜索分类或运动" placeholder="搜索分类或运动" enterkeyhint="search" value="${text(this.query)}">
          ${button('clear','清空搜索',icon('x'),'clear','',''+(!this.query?'hidden':''))}
        </label>
        ${this.searching ? button('cancel-search','取消搜索','取消','action') :
          manage ? this.manageButton(Boolean(this.query)) : ''}
      </div>`:''}
      ${this.filterActive && !inGroup && !(v===9 && !this.rootStatus) ?
        `<div class="filter-summary">${button('reset-filter','清除筛选',
          [this.rootStatus?'分组'+statuses[this.rootStatus]:'',this.childStatus?'子分类'+statuses[this.childStatus]:''].filter(Boolean).join(' · ')+icon('x'))}</div>`:''}
    </header>`;
  }
  manageButton(hidden = false) {
    return button('manage',this.managing?'完成管理':'管理启停',this.managing?'完成':'管理','action manage','',
      'aria-pressed="'+this.managing+'"'+(hidden?' hidden':''));
  }
  empty() {
    return `<div class="empty">${icon('search')}<p>${this.query?'没有找到相关运动':'没有符合条件的分类'}</p>
      ${button('clear-all','查看全部','查看全部','action')}</div>`;
  }
  listRow(item, mode = 'switch') {
    const min = mode==='time' && item.minutes ? `<span class="minute">${icon('clock')}按分钟</span>` : '';
    const edit = mode==='edit' || mode==='time';
    return `<div class="sport-row" ${tint(item)}>
      ${button('edit','编辑'+item.name,badge(item,'small')+nameOf(item)+min+(edit?marker(item)+chevron:''),'sport-name',item.id)}
      ${edit ? '' : toggle(item,mode==='check')}
    </div>`;
  }
  rows(group, mode, showAdd = true) {
    return `<div class="rows">${group.items.map(item => this.listRow(item,mode)).join('')}
      ${!group.items.length?'<p class="no-children">暂无子分类</p>':''}
      ${showAdd ? addChild(group) : ''}</div>`;
  }
  count(g) { return `<span class="count">${g.items.length} 项</span>`; }
  head(g, content = '') {
    return `<div class="group-heading">${button('edit','编辑分组'+g.name,
      badge(g,'medium')+nameOf(g)+marker(g),'heading-edit',g.id)}${content}</div>`;
  }
  results(visible) {
    return `<div class="results scroll">${visible.map(g =>
      `<section>${this.head(g,toggle(g))}${this.rows(g,'switch')}</section>`).join('') || this.empty()}</div>`;
  }
  fold(visible) {
    return `<div class="fold-list scroll">${visible.map(g => {
      const open = this.expanded === g.id;
      const link = button('fold', (open?'收起':'展开')+g.name,
        badge(g)+nameOf(g)+(this.managing ? '' : marker(g))+this.count(g),
        'fold-main',g.id,'aria-expanded="'+open+'"');
      return `<section class="fold ${open?'opened':''}" ${tint(g)}>
        <div class="fold-head">${link}
          ${this.managing ? toggle(g) : open ? editGroup(g) : ''}
          ${button('fold',(open?'收起':'展开')+'分组'+g.name,icon('chevron-down'),'disclose',g.id,'aria-expanded="'+open+'"')}
        </div>
        ${open ? this.managing ?
          `<div class="manage-title">${button('edit','编辑分组'+g.name,icon('pencil')+'编辑分组','action',g.id)}</div>${this.rows(g,'switch')}` :
          `<div class="tile-set">${g.items.map(x=>button('edit','编辑'+x.name+(x.on?'':'，已禁用'),
            badge(x,'plain')+nameOf(x)+(x.on?'':'<span class="off-dot"></span>'),x.name.length>7?'tile long-name':'tile',x.id)).join('')}
            ${button('new','在'+g.name+'新增子分类',icon('plus')+'新增','tile new-tile',g.id)}
          </div>` : ''}
      </section>`;
    }).join('')}</div>`;
  }
  list(visible, short = false) {
    return `<div class="directory">${visible.map(g=>
      button('group','查看'+g.name,badge(g)+`<span class="directory-copy">${nameOf(g)}
        ${short?'':`<span class="sample">${g.items.slice(0,3).map(x=>text(x.name)).join('、') || '暂无子分类'}${g.items.length>3?'…':''}</span>`}
        </span>${marker(g)}${this.count(g)}${chevron}`, 'directory-row',g.id)
    ).join('')}</div>`;
  }
  grid(visible, picker = false) {
    return `<div class="icon-grid">${visible.map(g =>
      `<div class="grid-slot">${button(picker?'select':'group', '查看'+g.name,
        badge(g)+nameOf(g)+(this.managing && !picker?'':marker(g) || this.count(g)),
        'grid-item'+(picker && this.active===g.id?' current':''),g.id)}
        ${this.managing && !picker ? toggle(g) : ''}</div>`).join('')}</div>`;
  }
  groupPage(group) {
    const wide = this.design === 7;
    return `<div class="detail-page scroll">
      ${wide ? `<div class="banner art-settings">
        ${scenery(group,this.data.findIndex(g=>g.id===group.id),true)}
        ${button('edit','编辑分组'+group.name,nameOf(group)+icon('pencil'),'edit-current',group.id)}
        <div class="setting">启用分组${toggle(group)}</div>
      </div>` : `<div class="detail-meta">${badge(group)}
        ${button('edit','编辑分组设置', '分组设置'+chevron,'settings-link',group.id)}
        ${toggle(group)}</div>`}
      <div class="section-label"><h2>子分类</h2>${this.count(group)}</div>
      ${this.rows(group, 'switch',false)}</div>`;
  }
  split(visible, group) {
    return `<div class="split">
      <nav class="rail scroll" aria-label="分组">${visible.map(g =>
        button('select', g.name, nameOf(g)+marker(g), 'rail-tab',g.id,'aria-pressed="'+(g.id===group.id)+'"')
      ).join('')}</nav>
      <div class="split-panel">${this.head(group,editGroup(group))}
        <div class="split-items scroll" data-page="${group.id}">${this.rows(group,'switch')}</div>
      </div>
    </div>`;
  }
  tabs(visible, group, bottom = false) {
    return `<nav class="${bottom?'dock':'tabs'}" aria-label="分组切换">
      <div class="tab-strip">${visible.map(g=>button('select',g.name,
        badge(g,'plain')+nameOf(g), 'tab-item', g.id, 'aria-pressed="'+(group.id===g.id)+'"')).join('')}</div>
      ${button('pick','所有分组',icon('layout-grid')+(bottom?'全部':''),'pick-all')}
    </nav>`;
  }
  paged(visible, group) {
    const dock = this.design === 10;
    const tabs = this.tabs(visible,group,dock);
    return `${dock?'':tabs}<div class="page-body scroll swipe-area" data-page="${group.id}">
      ${dock ? this.banner(group) :
        `<div class="page-meta">
          ${button('edit','编辑分组'+group.name,nameOf(group)+marker(group)+icon('pencil'),'edit-current',group.id)}
          ${this.managing ? toggle(group) : ''}${this.manageButton()}</div>`}
      ${this.rows(group,dock?'switch':this.managing?'switch':'time')}
    </div>${dock?tabs:''}`;
  }
  tags(visible) {
    return `<div class="tag-page scroll">
      <div class="section-label"><h2>全部分组</h2>${this.manageButton()}</div>
      ${visible.map(g=>`<section class="tag-section" ${tint(g)}>
        ${this.head(g,(this.managing ? toggle(g,true) : '')+tool('new','在'+g.name+'新增子分类','plus',g.id))}
        <div class="tag-list">${g.items.map(x=>this.managing ?
          button('toggle','启用'+x.name,`<span class="chip">${x.on?icon('check'):icon('plus')}${text(x.name)}</span>`,
            'tag hit',x.id,'role="switch" aria-checked="'+x.on+'"') :
          button('edit','编辑'+x.name+(x.on?'':'，已禁用'),`<span class="chip">${text(x.name)}${x.on?'':'<span class="off-dot"></span>'}</span>`,
            'tag',x.id)).join('') || '<p class="no-children">暂无子分类</p>'}
        </div></section>`).join('')}</div>`;
  }
  banner(group) {
    return button('edit','编辑分组'+group.name,
      `<span class="banner-copy">${nameOf(group)}${marker(group) || this.count(group)}</span>`+
      scenery(group,this.data.findIndex(g=>g.id===group.id),true)+icon('ellipsis'), 'banner', group.id);
  }
  cards(visible) {
    return `<div class="cards-page scroll"><div class="cards">${visible.map(group =>
      button('group','查看'+group.name,scenery(group,this.data.findIndex(g=>g.id===group.id))+
        `<span class="card-caption">${nameOf(group)}${marker(group) || this.count(group)}</span>`,'art-card',group.id)
    ).join('')}</div></div>`;
  }
  frequent(visible) {
    // 模拟四项常用运动，编辑名称、颜色或启停状态后随主列表更新。
    const ids = ['103','201','203','501'].map(s=>'261226010000000'+s);
    const items = ids.map(id=>visible.filter(g=>g.on).flatMap(g=>g.items).find(x=>x.id===id && x.on)).filter(Boolean);
    return `<div class="frequent scroll">
      ${items.length ? `<h2>常用运动</h2><div class="shortcuts">${items.map(x =>
        button('edit','编辑常用运动'+x.name,badge(x)+nameOf(x),'shortcut',x.id)).join('')}</div>` : ''}
      <h2>全部分组</h2>
      ${this.managing ? `<div class="directory">${visible.map(g=>this.head(g,toggle(g))).join('')}</div>` : this.list(visible,true)}
    </div>`;
  }
  checks(visible) {
    const summary = g => {
      const {items} = this.item(g.id);
      const enabled = items.filter(x=>x.on).length;
      return `<span class="fraction" aria-label="共${items.length}项，已启用${enabled}项">${enabled} / ${items.length}</span>`;
    };
    return `<div class="quick">${segmented('quick','子分类状态',this.childStatus)}</div>
      <div class="check-page scroll">${visible.map(g =>
        `<section>${this.head(g,summary(g)+editGroup(g))}
         <div class="option-grid">${g.items.map(item=>
           `<div class="check-option${item.name.length>6?' long-name':''}">${toggle(item,true)}${button('edit','编辑'+item.name,nameOf(item),'option-name',item.id)}</div>`
         ).join('')}${button('new','在'+g.name+'新增子分类',icon('plus')+'新增','quick-add',g.id)}
         </div></section>`).join('') || this.empty()}</div>`;
  }

  content() {
    const visible = this.filtered();
    const selected = findItem(visible,this.active) || visible[0];
    if (this.detail) {
      const group = findItem(visible,this.detail);
      if (group) return this.groupPage(group);
      this.detail = '';
    }
    if (this.query.trim()) return this.results(visible);
    if (this.design === 9) return this.checks(visible);
    if (!visible.length) return this.empty();
    this.active = selected.id;
    switch (this.design) {
      case 1: return this.fold(visible);
      case 2: return `<div class="index-page scroll">${this.list(visible)}</div>`;
      case 3: return `<div class="grid-page scroll">${this.grid(visible)}</div>`;
      case 4: return this.split(visible,selected);
      case 5: case 10: return this.paged(visible,selected);
      case 6: return this.tags(visible);
      case 7: return this.cards(visible);
      case 8: return this.frequent(visible);
    }
  }
  remember() {
    const pane = this.screen.querySelector('[data-page]');
    if (pane) this.positions.set(pane.dataset.page,pane.scrollTop);
    const primary = this.screen.querySelector('.main-content > .scroll');
    if (primary && !this.detail && !this.query && !primary.dataset.page && !primary.matches('.detail-page,.results')) {
      this.baseScroll = primary.scrollTop;
    }
  }
  restore(position) {
    const pane = this.screen.querySelector('[data-page]');
    if (pane) pane.scrollTop = this.positions.get(pane.dataset.page) || 0;
    const main = this.screen.querySelector('.main-content > .scroll');
    if (main && !main.dataset.page) main.scrollTop = position ?? this.baseScroll ?? 0;
    const rail = this.screen.querySelector('.rail,.tab-strip');
    if (!rail) return;
    const rect = rail.getBoundingClientRect();
    const current = rail.querySelector('[aria-pressed="true"]');
    if (!current) return;
    const selected = current.getBoundingClientRect();
    if (rail.classList.contains('rail')) {
      rail.scrollTop = this.railY || 0;
      const box = current.getBoundingClientRect();
      if (box.top < rect.top) rail.scrollTop -= rect.top-box.top;
      if (box.bottom > rect.bottom) rail.scrollTop += box.bottom-rect.bottom;
    } else {
      rail.scrollLeft = selected.left - rect.left - (rect.width-selected.width)/2;
    }
  }
  draw(position) {
    const rail = this.screen.querySelector('.rail');
    if (rail) this.railY = rail.scrollTop;
    const content = this.content();
    this.screen.innerHTML = this.header()+'<div class="main-content">'+content+'</div>';
    this.restore(position);
    this.showPanel();
  }
  refreshResults() {
    const main = this.screen.querySelector('.main-content');
    if (!main.querySelector('.results') && this.query) {
      const scroller = main.querySelector(':scope > .scroll');
      if (scroller) this.baseScroll = scroller.scrollTop;
    }
    this.screen.querySelector('.clear').hidden = !this.query;
    const manage = this.screen.querySelector('.manage');
    if (manage) manage.hidden = Boolean(this.query);
    main.innerHTML = this.content();
    this.restore(this.query?0:undefined);
  }
  selectedGroup(id) {
    return findItem(this.filtered(),id);
  }
  statement(content, action = 'save', label = '保存', side = '') {
    return `<div class="form-scroll scroll">${content}</div>
      <footer class="form-actions">${side}
        ${button('dismiss','取消','取消','quiet')}${button(action,label,label,'primary')}
      </footer>`;
  }
  editor(draft) {
    const parent = draft.parent && this.item(draft.parent);
    const id = draft.id;
    const name = parent ? '子分类' : '一级分类';
    let secondary = '';
    if (id && !draft.preset && !draft.items?.length) {
      secondary = button('confirm','删除','删除','danger secondary');
    }
    const content = `
      ${parent ? `<p class="path">${badge(parent,'plain')}${text(parent.name)}${chevron}子分类</p>` : ''}
      <div class="field">
        <label>名称${draft.preset?'<span class="preset">预设</span>':''}
          <input class="draft-name" aria-label="分类名称" enterkeyhint="done" placeholder="输入分类名称" maxlength="40" value="${text(draft.name)}">
        </label>
        <p class="form-error" role="alert" hidden>请输入分类名称</p>
      </div>
      ${button('appearance','选择图标和颜色','<span>图标和颜色</span>'+badge(draft,'medium')+chevron,'appearance')}
      ${parent ? `<div class="setting">按分钟计量
          ${tool('help','按分钟计量说明','circle-question-mark','','question')}
          ${switchButton('minutes','按分钟计量',draft.minutes)}</div>
        <p class="hint" ${this.panel.help ? '' : 'hidden'}>在时迹中添加这项运动时，数量默认填入时迹的总分钟数，可修改。</p>` : ''}
      <div class="setting">启用${switchButton('enabled','启用分类',draft.on)}</div>
      ${!draft.parent && !draft.on && draft.items.length ? '<p class="hint">禁用后，组内运动在录入时隐藏，各项设置保留。</p>':''}
      ${!draft.preset && draft.items?.length ? '<p class="hint">请先删除子分类，再删除分组。</p>':''}
    `;
    return {title:(id?'编辑':'新增')+name,body:this.statement(content,'save','保存',secondary)};
  }
  paintPanel() {
    const {color, icon: chosen} = this.panel;
    const colors = swatches.includes(color) ? swatches : [color,...swatches.slice(1)];
    const chip = (key,value,selected,content) => button(key,
      key==='color'?'颜色 '+value:pictures[value],content,'paint-button',value,'aria-pressed="'+(value===selected)+'"');
    const content = `
      <div class="color-grid">${colors.map(c=>chip('color',c,color,
        `<span class="dot" style="--dot:${c}">${c===color ? icon('check') : ''}</span>`)).join('')}</div>
      <div class="picture-grid" style="--art:${color}">${Object.keys(pictures).map(k=>chip('picture',k,chosen,icon(k))).join('')}</div>`;
    return {title:'图标和颜色',body:this.statement(content,'accept-style','确定')};
  }
  panelData(p) {
    switch (p.type) {
      case 'group': {
        const group = this.selectedGroup(p.id);
        if (!group) return null;
        return {title:group.name, sheet:true, body:`
          <div class="sheet-info">${button('edit','编辑分组'+group.name,badge(group,'medium')+'编辑分组'+chevron,'settings-link',group.id)}
          ${toggle(group)}</div>
          <div class="sheet-scroll scroll">${this.rows(group,'switch')}</div>`};
      }
      case 'pick': return {title:'全部分组',sheet:true,body:`<div class="sheet-scroll scroll">${this.grid(this.filtered(),true)}</div>`};
      case 'filter': return {title:'筛选',sheet:true,body:this.statement(`
        <h3>一级分类状态</h3>${segmented('root-filter','一级分类状态',p.root)}
        <h3>子分类状态</h3>${segmented('child-filter','子分类状态',p.child)}`,
        'apply','确定',button('reset-draft','重置','重置','secondary'))};
      case 'edit': return this.editor(p.draft);
      case 'appearance': return this.paintPanel();
    }
  }
  showPanel() {
    const scroll = this.layers.querySelector('.scroll');
    if (scroll && this.renderedPanel === this.panel) this.panel.scroll = scroll.scrollTop;
    const iconsY = this.layers.querySelector('.picture-grid')?.scrollTop || 0;
    const p = this.panel;
    if (!p) {
      this.screen.inert = false;
      this.layers.innerHTML = '';
      this.renderedPanel = null;
      return;
    }
    const model = this.panelData(p);
    if (!model) return this.dismiss();
    this.screen.inert = true;
    this.layers.innerHTML = `<div class="shade">
      <section role="dialog" aria-modal="true" aria-label="${text(model.title)}" class="modal ${model.sheet?'sheet':''} type-${p.type} ${this.renderedPanel===p?'':'entering'}" tabindex="-1">
        <div class="dialog-head"><h2>${text(model.title)}</h2>${tool('dismiss','关闭','x')}</div>
        ${model.body}
        ${p.confirm ? `<div class="confirm" role="alertdialog" aria-label="确认删除">
          <p>删除「${text(p.draft.name)}」？无法撤销。</p>
          <div>${button('keep','取消删除','取消','quiet')}${button('delete','确认删除','删除','danger')}</div></div>` : ''}
      </section></div>`;
    const scroller = this.layers.querySelector('.scroll');
    if (scroller) scroller.scrollTop = p.scroll || 0;
    if (iconsY && p.type==='appearance') this.layers.querySelector('.picture-grid').scrollTop = iconsY;
    if (p.confirm) {
      [...this.layers.querySelector('.modal').children].filter(x=>!x.classList.contains('confirm')).forEach(x=>x.inert=true);
    }
    if (this.renderedPanel !== p || p.confirm) {
      this.layers.querySelector(p.confirm?'[data-act="keep"]':'.modal').focus({preventScroll:true});
    }
    this.renderedPanel = p;
  }
  push(p) {
    if (this.panel) this.panel.scroll = this.layers.querySelector('.scroll')?.scrollTop || 0;
    p.trigger = document.activeElement;
    this.panels.push(p);
    this.showPanel();
  }
  dismiss() {
    if (this.panel?.confirm) {
      this.panel.confirm = false;
      this.showPanel();
      this.layers.querySelector('[data-act="confirm"]')?.focus({preventScroll:true});
      return;
    }
    const previous = this.panels.pop();
    this.showPanel();
    if (previous?.trigger?.isConnected) previous.trigger.focus({preventScroll:true});
    else if (previous?.trigger?.dataset.act) this.refocus(previous.trigger);
  }
  refocus(target) {
    const area = this.panel ? this.layers : this.screen;
    const next = [...area.querySelectorAll('button')].find(x =>
      x.dataset.act === target.dataset.act && x.dataset.id === target.dataset.id && x.className === target.className);
    if (next) next.focus({preventScroll:true});
    else area.querySelector('.modal,.return')?.focus({preventScroll:true});
  }
  say(note) {
    const region = this.node.querySelector('.notice');
    region.textContent = note;
    clearTimeout(this.timer);
    this.timer = setTimeout(()=>{region.textContent='';},2200);
  }
  save() {
    const draft = this.panel.draft;
    draft.name = draft.name.trim();
    if (!draft.name) {
      this.layers.querySelector('.form-error').hidden = false;
      this.layers.querySelector('.draft-name').focus();
      return;
    }
    const added = !draft.id;
    if (added) {
      draft.id = 'demo-'+(++this.sequence);
      const list = draft.parent ? this.item(draft.parent).items : this.data;
      list.push(draft);
      this.query = '';
      this.searching = false;
      if (draft.parent) {
        this.expanded = this.active = draft.parent;
        if (!matches(draft,this.childStatus)) this.childStatus = 0;
      } else {
        this.expanded = this.active = draft.id;
        if (!matches(draft,this.rootStatus)) this.rootStatus = 0;
        this.childStatus = 0;
      }
    } else {
      Object.assign(this.item(draft.id),draft);
    }
    this.finishChange(added?draft.id:'',added?'已新增':'已保存');
  }
  finishChange(reveal,note) {
    const previous = this.panels.pop();
    this.draw(this.lastY);
    const area = this.panel ? this.layers : this.screen;
    if (reveal) {
      const target = area.querySelector('[data-id="'+reveal+'"]');
      if (target) (target.closest('.fold') || target).scrollIntoView({block:'nearest',inline:'nearest'});
    }
    if (previous.trigger && !reveal) this.refocus(previous.trigger);
    this.say(note);
  }
  back() {
    if (this.panel) return this.dismiss();
    if (this.detail) {
      this.detail = '';
      return this.draw(this.baseScroll);
    }
    if (this.searching || this.query) {
      this.searching = false;
      this.query = '';
      return this.draw(this.baseScroll);
    }
    if (this.managing) {
      this.managing = false;
      return this.draw();
    }
    this.home();
  }
  selectGroup(id) {
    this.remember();
    this.active = id;
    this.panels = [];
    this.draw();
  }
  act(action, id, target) {
    this.node.querySelector('.notice').textContent = '';
    const p = this.panel;
    const y = this.screen.querySelector('.main-content > .scroll')?.scrollTop || 0;
    if (!p) {
      this.remember();
      this.lastY = y;
    }
    const refresh = () => { this.draw(y); this.refocus(target); };
    const repaint = () => { this.showPanel(); this.refocus(target); };
    switch (action) {
      case 'back': return this.back();
      case 'search':
        this.searching = true;
        this.draw(y);
        return this.screen.querySelector('.query').focus();
      case 'clear':
        this.query = '';
        this.screen.querySelector('.query').value = '';
        this.refreshResults();
        return this.screen.querySelector('.query').focus();
      case 'cancel-search': return this.back();
      case 'clear-all':
        this.query = '';
        this.searching = false;
        this.rootStatus = this.childStatus = 0;
        return this.draw(0);
      case 'manage':
        this.managing = !this.managing;
        return refresh();
      case 'fold': {
        this.expanded = this.expanded===id ? '' : id;
        refresh();
        const after = this.screen.querySelector('.fold-main[data-id="'+id+'"]');
        const opened = after.closest('.fold');
        const scroller = this.screen.querySelector('.fold-list');
        opened.scrollIntoView({block:opened.offsetHeight>scroller.clientHeight?'start':'nearest'});
        return;
      }
      case 'group':
        if ([3,8].includes(this.design)) return this.push({type:'group',id});
        this.detail = id;
        this.draw(0);
        return this.screen.querySelector('.return').focus({preventScroll:true});
      case 'pick': return this.push({type:'pick'});
      case 'select':
        this.selectGroup(id);
        return this.screen.querySelector('button[data-act="select"][aria-pressed="true"]')?.focus({preventScroll:true});
      case 'toggle': {
        const item = this.item(id);
        item.on = !item.on;
        return refresh();
      }
      case 'filter': return this.push({type:'filter',root:this.rootStatus,child:this.childStatus});
      case 'root-filter': p.root = Number(id); return repaint();
      case 'child-filter': p.child = Number(id); return repaint();
      case 'reset-draft': p.root = p.child = 0; return repaint();
      case 'reset-filter':
        this.childStatus = this.rootStatus = 0;
        return this.draw(0);
      case 'apply':
        this.rootStatus = p.root;
        this.childStatus = p.child;
        this.panels.pop();
        this.positions.clear();
        return this.draw(0);
      case 'quick':
        this.childStatus = Number(id);
        this.draw(0);
        return this.refocus(target);
      case 'edit': return this.push({type:'edit',draft:{...this.item(id)}});
      case 'new': {
        const parent = id && this.item(id);
        const draft = {id:'', name:'', preset:false, on:true, color:parent?.color || '#1890ff', icon:parent?.icon || 'mdi:run'};
        if (parent) Object.assign(draft,{parent:id,minutes:false,aliases:[]});
        else draft.items = [];
        return this.push({type:'edit',draft});
      }
      case 'appearance': return this.push({type:'appearance',color:p.draft.color,icon:p.draft.icon});
      case 'picture': p.icon = id; return repaint();
      case 'color': p.color = id; return repaint();
      case 'accept-style':
        Object.assign(this.panels.at(-2).draft,{icon:p.icon,color:p.color});
        return this.dismiss();
      case 'enabled': p.draft.on = !p.draft.on; return repaint();
      case 'minutes': p.draft.minutes = !p.draft.minutes; return repaint();
      case 'help': p.help = !p.help; return repaint();
      case 'save': return this.save();
      case 'confirm': p.confirm = true; return this.showPanel();
      case 'delete': {
        const draft = p.draft;
        if (!p.confirm || draft.preset || draft.items?.length) return;
        const siblings = draft.parent ? this.item(draft.parent).items : this.data;
        const where = siblings.findIndex(x=>x.id===draft.id);
        if (where >= 0) siblings.splice(where,1);
        return this.finishChange('','已删除');
      }
      case 'keep': case 'dismiss': return this.dismiss();
    }
  }
  gestures() {
    let start;
    this.node.addEventListener('touchstart',e=>{
      const area = e.target.closest('.swipe-area, .sheet .dialog-head');
      start = area && e.touches.length===1 ? {x:e.touches[0].clientX,y:e.touches[0].clientY,area} : null;
    },{passive:true});
    this.node.addEventListener('touchcancel',()=>{start=null;});
    this.node.addEventListener('touchend',e=>{
      if (!start || !start.area.isConnected) return;
      const {x,y,area} = start;
      start = null;
      const dx = e.changedTouches[0].clientX-x, dy = e.changedTouches[0].clientY-y;
      if (area.matches('.dialog-head')) {
        if (dy>56 && dy>Math.abs(dx)*1.5) this.dismiss();
        return;
      }
      if (Math.abs(dx)<52 || Math.abs(dx)<Math.abs(dy)*1.5) return;
      const options = this.filtered();
      const next = options[options.findIndex(g=>g.id===this.active)+(dx>0?-1:1)];
      if (next) this.selectGroup(next.id);
    },{passive:true});
  }
}
