const field = (key, label, required = false, kind = 'text', options = []) => ({ key, label, required, kind, options })
const option = (label, value) => ({ label, value })
const status = [option('启用','1'),option('禁用','0')]
export const feedbackStatuses = [option('待处理','PENDING'),option('处理中','PROCESSING'),option('已解决','RESOLVED'),option('已关闭','CLOSED'),option('已驳回','REJECTED')]
export const feedbackTypes = [option('缺陷','BUG'),option('建议','SUGGESTION'),option('咨询','QUESTION'),option('其他','OTHER')]
export const specs = {
  users: { title: '用户中心', query: '/user-center/list', base: '/user-center', id: 'id', updateRoot: true, search: 'keyword', fields: [field('username','用户名',true), field('nickname','昵称',true), field('role','角色',true,'selector',[option('管理员','admin'),option('普通用户','user')]),field('email','邮箱')], display: ['username','nickname','role','email','isOnline','lastActiveTime','createTime'] },
  'dict-types': { title:'字典类型', query:'/sysDictType/query', base:'/sysDictType', id:'id', search:'dictName', fields:[field('dictName','字典名称',true),field('dictType','字典标识',true),field('remark','备注',false,'textarea')], display:['dictName','dictType','remark','updateTime'] },
  'dict-data': { title:'字典数据', query:'/sysDictData/query', base:'/sysDictData', id:'id', search:'dictLabel', fields:[field('dictTypeId','字典类型',true,'selector'),field('dictValue','实际值',true),field('dictLabel','展示值',true),field('sortOrder','排序',false,'number'),field('remark','备注',false,'textarea')], display:['dictLabel','dictValue','dictName','dictType','sortOrder','isEnabled','remark','updateTime'] },
  'user-dict': { title:'分类管理（管理员）', query:'/userDictData/admin/query', base:'/userDictData/admin', id:'id', search:'dictLabel', fields:[field('dictType','字典类型',true,'selector'),field('dictLabel','字典名称',true),field('color','颜色'),field('icon','图标'),field('sortOrder','排序',false,'number'),field('isEnabled','状态',true,'selector',status),field('isReadonly','只读',false,'selector',[option('是','1'),option('否','0')])], display:['dictLabel','dictType','sortOrder','isEnabled','isReadonly','color','icon'] },
  menus: { title:'菜单管理', query:'/menu/admin/tree', base:'/menu/admin', id:'id', tree:true, search:'name', fields:[field('title','菜单名称',true),field('name','路由名称',true),field('parentId','父菜单',false,'selector'),field('path','路由',true),field('component','前端组件'),field('requiredBindingPlatform','显示所需账号',false,'selector'),field('redirect','重定向'),field('icon','菜单图标'),field('iconColor','图标颜色（#RRGGBB，留空默认）'),field('roles','角色（逗号分隔）'),field('sortOrder','排序',false,'number'),field('visibleClients','展示端',false,'number'),field('metaText','其他菜单属性',false,'textarea')], display:['title','name','path','component','roles','sortOrder','visibleClients'] },
  config: { title:'系统配置', query:'/system-config/list', base:'/system-config', id:'configKey', array:true, search:'keyPrefix', fields:[], display:['description','configKey','configType','configValue','updateTime'] },
  feedback: { title:'反馈管理', query:'/feedback/admin/list', base:'/feedback/admin', id:'id', search:'keyword', readOnly:true, fields:[], display:['title','userName','feedbackType','status','priority','commentCount','createTime'] },
  operation: { title:'操作日志', query:'/system/logs/operation', id:'id', search:'username', readOnly:true, fields:[], display:['functionName','functionItem','username','nickname','success','clientIp','browser','createTime'] },
  access: { title:'访问日志', query:'/system/logs/access', id:'id', search:'username', readOnly:true, fields:[], display:['functionName','functionItem','username','nickname','accessType','clientIp','browser','createTime'] },
}
export function adminPayload(kind, form, original = null) {
  const spec = specs[kind]
  if (!spec) throw Error('管理类型无效')
  const result = {}
  for (const item of spec.fields) {
    const value = form[item.key]
    if (item.required && (value == null || String(value).trim() === '')) throw Error('请输入' + item.label)
    if (item.kind === 'number' && value != null && String(value) !== '') {
      if (!Number.isFinite(Number(value)) || (kind !== 'menus' && Number(value) < 0)) throw Error(item.label + (kind === 'menus' ? '必须为数字' : '必须为非负数字'))
      result[item.key] = Number(value)
    } else if (value != null) result[item.key] = String(value).trim()
  }
  if (original) result[spec.id] = original[spec.id]
  if (kind === 'users' && original) {
    if (form.email !== undefined) result.email = result.email || null
    for (const { key } of spec.fields) {
      if (result[key] === (original[key]?.trim() || null)) delete result[key]
    }
  }
  if (kind === 'menus') {
    for (const key of ['parentId', 'component', 'redirect', 'roles', 'iconColor']) {
      if (key in form && !result[key]) result[key] = null
    }
    if (result.sortOrder === '') result.sortOrder = 0
    if (result.visibleClients === '') delete result.visibleClients
    if (result.iconColor && !/^#[0-9a-fA-F]{6}$/.test(result.iconColor)) throw Error('请输入六位颜色值，如 #427bea')
    const meta = JSON.parse(result.metaText || '{}')
    if (!meta || Array.isArray(meta) || typeof meta !== 'object') throw Error('菜单属性必须为 JSON 对象')
    meta.title = result.title; meta.icon = result.icon
    delete meta.requiredBindingPlatform
    if (result.requiredBindingPlatform) meta.requiredBindingPlatform = result.requiredBindingPlatform
    delete result.requiredBindingPlatform
    result.meta = meta
    delete result.metaText; delete result.title; delete result.icon
    if (original && ['/system','/system/menu'].includes(original.path) && result.path !== original.path) throw Error('核心管理菜单路由不可修改')
    if (['/system','/system/menu'].includes(result.path)) result.visibleClients = 3
    if (result.visibleClients != null && (!Number.isInteger(result.visibleClients) || result.visibleClients < 0 || result.visibleClients > 3)) throw Error('展示端配置无效')
  }
  if (result.isEnabled != null) {
    result.isEnabled = Number(result.isEnabled)
    if (![0, 1].includes(result.isEnabled)) throw Error('启用状态只能为 0 或 1')
  }
  if (result.isReadonly != null) {
    result.isReadonly = Number(result.isReadonly)
    if (![0, 1].includes(result.isReadonly)) throw Error('只读状态只能为 0 或 1')
  }
  if (['dict-data', 'dict-types', 'user-dict'].includes(kind)) {
    if ('sortOrder' in result && !Number.isInteger(result.sortOrder)) throw Error('排序必须为非负整数')
    for (const item of spec.fields) {
      const key = item.key
      if (!(key in form)) continue
      if (['icon', 'color', 'remark'].includes(key)) {
        result[key] = result[key] || null
        if (!original?.[key] && !result[key]) delete result[key]
      }
      if (original && result[key] === original[key]) delete result[key]
    }
  }
  if (kind === 'user-dict' && form.dictType === 'exercise_type' && form.parentId && form.extraData !== original?.extraData && form.extraData !== undefined) {
    result.extraData = form.extraData
  }
  if (kind === 'user-dict' && !original && form.parentId) result.parentId = form.parentId
  if (kind === 'user-dict' && original && !original.preset) throw Error('只能编辑基础值')
  return result
}
