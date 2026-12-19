// API、腾讯 GL SDK 和底图均使用模拟数据；真实地图另行联调。
const { dashboardFixture } = require('./fixtures');
const ok = data => ({ json: { code: 0, message: null, data } });
const fail = message => ({ json: { code: 1, message } });

function initialRecords() {
  return [
    ['9223372036854775805', '2016-01-01', '2019-06-01', '丁香公寓', 120.127128, 30.273297],
    ['9223372036854775806', '2019-07-01', '2023-04-01', '文三路254号院', 120.129779, 30.279610],
    ['9223372036854775807', '2023-05-01', '9999-12-31', '跑马场巷小区', 120.133886, 30.270607],
  ].map(([id, startDate, endDate, placeName, longitude, latitude]) => ({ id, startDate, endDate, placeName, longitude, latitude,
    address: '杭州市西湖区 · ' + placeName,
    coordinateSystem: 'GCJ02', city: '杭州', regionCode: null, providerUid: 'synthetic-poi-' + id, remark: '模拟备注：在这里生活过。' }));
}

function distributedRecords() {
  const template = initialRecords()[0];
  return [
    ['2016-01-01', '2018-04-05', '青荷公寓', '杭州', null, 120.14, 30.27],
    ['2019-07-01', '2020-04-01', '南山小院', '深圳市', '440305', 113.93, 22.53],
    ['2020-04-01', '2021-01-02', '甬江路', '宁波市', '3302', 121.55, 29.87],
    ['2021-05-08', '2023-11-30', '杉林书屋', null, '110108', 116.32, 39.96],
    ['2021-05-08', '2023-11-30', '海淀公寓', '北京', null, 116.31, 39.97],
    ['2023-12-01', '2024-03-18', '山间小屋', null, null, 103.9, 30.6],
    ['2024-04-01', '9999-12-31', '溪畔新居', '杭州市', '330106012', 120.12, 30.28],
  ].map(([startDate, endDate, placeName, city, regionCode, longitude, latitude], i) => ({
    ...template, id: String(9200000000000000000n + BigInt(i)), startDate, endDate, placeName,
    city, regionCode, longitude, latitude, address: (city || '') + '示例路 ' + (i + 1) + ' 号', providerUid: null,
  }));
}

async function setupMapFixture(page, apiMock, options = {}) {
  const regions = [
    { code: '33', name: '浙江省', level: 1, hasChildren: true, parent: null },
    { code: '3301', name: '杭州市', level: 2, hasChildren: true, parent: '33' },
    { code: '330106', name: '西湖区', level: 3, hasChildren: true, parent: '3301' },
    { code: '330106012', name: '三墩镇', level: 4, hasChildren: false, parent: '330106' },
    { code: '11', name: '北京市', level: 1, hasChildren: true, parent: null },
    { code: '1101', name: '市辖区', level: 2, hasChildren: false, parent: '11' },
  ];
  const state = { records: initialRecords(), writes: [], deletes: [], reads: 0, configReads: 0, reverseCalls: [], failSave: false, failRead: false, failRegions: false, regionCalls: [], geocodes: [], failTiles: false, invalidTileRequests: [], searchEnabled: true, searches: [], sdkRequests: [], ...options };
  // Tencent SDK 替身仅用于离线 E2E；真实地图由本地页面人工验证。
  await page.route('https://map.qq.com/api/gljs?**', route => {
    state.tencentRequests ??= []; state.tencentRequests.push(route.request().url());
    if (state.failSdk) return route.abort();
    const callback = new URL(route.request().url()).searchParams.get('callback');
    return route.fulfill({ contentType: 'application/javascript', body: `
      let mapSequence=0;
      class FixtureMap {
        constructor(el, options) { this.el=el;this.center=options.center;this.zoom=options.zoom;this.events={};this.click=e=>{const bounds=el.getBoundingClientRect();const scale=256*2**this.zoom;this.emit('click',{latLng:{lat:this.center.lat-(e.clientY-bounds.top-el.clientHeight/2)/scale*360,lng:this.center.lng+(e.clientX-bounds.left-el.clientWidth/2)/scale*360}})};el.addEventListener('click',this.click);this.canvas=document.createElement('canvas');this.canvas.dataset.mapInstance=String(++mapSequence);this.canvas.dataset.zoom=String(this.zoom);this.canvas.className='tencent-fixture-canvas';this.canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;z-index:2';el.append(this.canvas);this.wheel=e=>{e.preventDefault();this.setZoom(Math.max(3,Math.min(20,this.zoom+(e.deltaY<0?1:-1))))};el.addEventListener('wheel',this.wheel,{passive:false});setTimeout(()=>this.tiles(),0);
          this.setCenter(options.center);
          // 模拟 SDK 的单指平移。容器提前截断 touchmove 时，地图不会跟随手指。
          let start;
          this.touchStart = e => {
            const finger = e.touches[0];
            start = e.touches.length === 1 ? { x: finger.clientX, y: finger.clientY, center: this.center } : null;
          };
          this.touchMove = e => {
            if (!start || e.cancelBubble || e.touches.length !== 1) return;
            const finger = e.touches[0], scale = 360 / (256 * 2 ** this.zoom);
            this.setCenter({
              lng: start.center.lng - (finger.clientX - start.x) * scale,
              lat: start.center.lat + (finger.clientY - start.y) * scale,
            });
          };
          el.addEventListener('touchstart', this.touchStart);
          el.addEventListener('touchmove', this.touchMove);
        }
        on(event,callback) { (this.events[event]??=[]).push(callback); }
        emit(event,data) { for(const callback of this.events[event]||[])callback(data); }
        async tiles() { try { const r=await fetch('https://footprint-tiles.test/0/0/0.svg');if(!r.ok)throw Error();const image=new Image();image.src=URL.createObjectURL(await r.blob());await image.decode();URL.revokeObjectURL(image.src);
          this.canvas.width=this.el.clientWidth;this.canvas.height=this.el.clientHeight;
          const ctx=this.canvas.getContext('2d');ctx.fillStyle=ctx.createPattern(image,'repeat');ctx.fillRect(0,0,this.canvas.width,this.canvas.height);
          this.canvas.dataset.ready='true';this.emit('tilesloaded'); } catch { this.emit('context_lost'); } }
        getZoom(){return this.zoom}setZoom(z){this.zoom=z;this.canvas.dataset.zoom=String(z);this.emit('zoom');this.tiles()}
        getCenter(){return this.center}
        setCenter(p){this.center=p;this.canvas.dataset.center=p.lng+','+p.lat;this.emit('pan')}
        setPitch(){this.emit('pitch')}setRotation(){this.emit('rotate')}
        projectToContainer(p){const scale=256*2**this.zoom;const y=lat=>{const sin=Math.sin(Math.max(-85,Math.min(85,lat))*Math.PI/180);return .5-Math.log((1+sin)/(1-sin))/(4*Math.PI)};return {x:this.el.clientWidth/2+(p.lng-this.center.lng)/360*scale,y:this.el.clientHeight/2+(y(p.lat)-y(this.center.lat))*scale}}
        fitBounds(b,{padding}) {
          const lat=b.points.map(p=>p.lat),lng=b.points.map(p=>p.lng);
          this.setCenter({lat:(Math.min(...lat)+Math.max(...lat))/2,lng:(Math.min(...lng)+Math.max(...lng))/2});
          this.zoom=18;
          while(this.zoom>3 && b.points.some(p=>{
            const {x,y}=this.projectToContainer(p);
            return x<padding || y<padding || x>this.el.clientWidth-padding || y>this.el.clientHeight-padding;
          })) this.zoom--;
          this.setZoom(this.zoom);
        }
        destroy() {
          this.el.removeEventListener('touchstart', this.touchStart);
          this.el.removeEventListener('touchmove', this.touchMove);
          this.el.removeEventListener('wheel', this.wheel);
          this.el.removeEventListener('click', this.click);
          this.events = {};
          this.canvas.remove();
        }
      }
      window.TMap={Map:FixtureMap,LatLng:class{constructor(lat,lng){this.lat=lat;this.lng=lng}},LatLngBounds:class{constructor(a,b){this.points=[a,b]}extend(p){this.points.push(p)}}};window['${callback}']();
    ` });
  });
  await page.route('https://api.map.baidu.com/**', route => { state.sdkRequests.push(route.request().url()); return route.abort(); });
  await page.route('https://footprint-tiles.test/**', async route => {
    const url = new URL(route.request().url());
    const [z, x, y] = url.pathname.slice(1).replace(/\.svg$/, '').split('/').map(Number);
    if (![z, x, y].every(Number.isInteger) || z < 0 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) {
      state.invalidTileRequests.push(url.pathname);
      return route.fulfill({ status: 400, body: 'Tile coordinates out of range' });
    }
    if (state.tileGate) await state.tileGate;
    return state.failTiles ? route.abort() : route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e3e8eb"/><path d="M0 64H256M0 192H256M64 0V256M192 0V256" stroke="#b5bfc8"/><text x="10" y="25" fill="#64748b" font-size="12">模拟底图</text></svg>' });
  });
  // 在严格 apiMock 中逐个登记路径，包括新建后刚刚返回的字符串 ID。
  const routes = {
    'POST /api/auth/login': ok({ accessToken: 'synthetic-footprint-token' }),
    'GET /api/user/info': ok({ id: '7', nickname: '模拟用户', accountUsername: 'fixture' }),
    'GET /api/userbinds/list': ok([]),
    'GET /api/quick-nav/candidates': ok([{ menuId: '1512', path: '/record/life-footprints', title: '生活足迹', icon: 'mdi:map-marker-path' }]),
    'GET /api/menu/preferences': ok({ menus: [{ id: '1500', title: '记录', children: [{ id: '1512', title: '生活足迹', children: [] }] }], hiddenMenuIds: [] }),
    'GET /api/system/regions': req => {
      const url = new URL(req.url());
      state.regionCalls.push(url.pathname + url.search);
      if (state.failRegions) return fail('模拟地区读取失败');
      return ok(regions.filter(r => r.parent === url.searchParams.get('parentCode')).map(({ parent, ...item }) => item));
    },
    'GET /api/life-footprints/map/config': async () => {
      state.configReads++;
      if (state.configGate) await state.configGate;
      if (state.failConfig) return fail('模拟地图配置失败');
      return ok({ tencent: { enabled: state.tencentEnabled !== false, mapStyleId: 'style1' }, searchEnabled: state.searchEnabled, coordinateSystem: 'GCJ02' });
    },
    'GET /api/life-footprints/map/search': async req => {
      const keyword = new URL(req.url()).searchParams.get('keyword');
      state.searches.push(keyword);
      if (state.searchGate) await state.searchGate(keyword);
      if (state.failSearch) return fail('模拟搜索失败');
      return ok([{ placeName: keyword === '新搜索' ? '新搜索结果' : '新增住所', address: '杭州市示例地址', city: '杭州', longitude: 120.131, latitude: 30.278, coordinateSystem: 'GCJ02', providerUid: 'synthetic-search', precise: true, level: 'POI' }]);
    },
    'GET /api/life-footprints/map/reverse': async req => {
      const params = new URL(req.url()).searchParams;
      if (!params.has('longitude') || !params.has('latitude')) throw new Error('经纬度被请求过滤器丢弃');
      const point = { longitude: Number(params.get('longitude')), latitude: Number(params.get('latitude')) };
      state.reverseCalls.push(point);
      if (state.reverseGate) await state.reverseGate;
      if (state.failReverse) return fail('模拟地区识别失败');
      return ok({ ...point, placeName: '地图选点', address: '手动选点地址', city: '杭州', coordinateSystem: 'GCJ02', providerUid: null, precise: true, level: '选点', region: null, ...state.reverseRegion });
    },
    'GET /api/life-footprints/map/geocode': req => {
      state.geocodes.push(new URL(req.url()).searchParams.get('address'));
      return ok({ placeName: '地址解析结果', address: '杭州市示例地址', city: '杭州', longitude: 120.132, latitude: 30.279, coordinateSystem: 'GCJ02', providerUid: null, precise: false, level: '道路' });
    },
    'GET /api/life-footprints': async () => {
      state.reads++;
      const records = [...state.records];
      if (state.readGate) await state.readGate;
      if (state.failRead) return fail('模拟读取失败');
      for (const { id } of records) registerRecord(id);
      return ok(records);
    },
    'POST /api/life-footprints': save,
  };
  const dashboardPaths = [
    'message/unread-count', 'auth/secondary-lock/menus', 'menu/visuals', 'home/cards',
    'dashboard/tasks', 'quick-nav/my', 'thought/dashboard', 'tasks/watched',
    'timeTrackerCategory/list', 'timeTrackerCategory/all', 'timeRecord/query', 'exerciseRecord/dashboardSummary', 'github/recent-commits',
    ...dashboardFixture('/api/dashboard/tasks').map(task => 'dashboard/card/' + task.type),
  ];
  for (const path of dashboardPaths) routes['GET /api/' + path] = ok(dashboardFixture('/api/' + path));
  for (const region of regions) {
    routes['GET /api/system/regions/' + region.code + '/path'] = () => {
      if (state.failRegions) return fail('模拟地区读取失败');
      const path = [];
      let item = region;
      while (item) { path.unshift(item); item = regions.find(r => r.code === item.parent); }
      return ok(path.map(({ parent, ...r }) => r));
    };
  }
  async function save(req) {
    const payload = req.postDataJSON();
    state.writes.push(payload);
    if ('id' in payload || 'confirmed' in payload || 'userId' in payload || 'version' in payload) throw new Error('提交了非业务字段');
    const id = req.method() === 'POST' ? String(9223372036854775000n + BigInt(state.writes.length)) : new URL(req.url()).pathname.split('/').at(-1);
    if (state.saveGate) await state.saveGate;
    if (state.failSave) return fail('模拟保存失败');
    const record = { ...payload, id };
    state.records = [...state.records.filter(r => r.id !== id), record];
    registerRecord(id);
    return ok(record);
  }
  function registerRecord(id) {
    const path = '/api/life-footprints/' + id;
    routes['GET ' + path] = () => state.failDetail ? fail('模拟详情失败') : ok(state.records.find(item => item.id === id));
    routes['PUT ' + path] = save;
    routes['DELETE ' + path] = async req => {
      if (new URL(req.url()).searchParams.has('version')) throw new Error('删除请求不应携带版本');
      state.deletes.push(id);
      if (state.deleteGate) await state.deleteGate;
      if (state.failDelete) return fail('模拟删除失败');
      state.records = state.records.filter(r => r.id !== id);
      return ok(null);
    };
  }
  for (const { id } of state.records) registerRecord(id);
  apiMock(routes);
  return state;
}
module.exports = { initialRecords, distributedRecords, setupMapFixture };
