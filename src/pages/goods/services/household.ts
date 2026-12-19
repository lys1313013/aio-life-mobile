import type { HouseholdCreateReq, HouseholdItemVO, UserDictDataVO } from '../../../services/api-payload.ts';
import { request } from '../../../services/api.ts';

const path = '/household/items';
export const householdPageSize = 20;
export const statuses = ['未使用', '使用中', '已用完', '已丢弃'];
export type Item = HouseholdItemVO & { id: string };

export type HouseholdType = { id: string; parentId?: string; name: string; label: string; icon?: string; color?: string };

export async function householdTypes(): Promise<HouseholdType[]> {
  const data = await request<{ dictDetailList: UserDictDataVO[] }>('/userDictType/getByDictType', 'GET', { dictType: 'household_type' });
  const rows = data.dictDetailList;
  if (!Array.isArray(rows)) throw Error('分类读取失败，请重试');
  const roots = new Map(rows.filter(row => !row.parentId).map(row => [row.id, row.dictLabel]));
  return rows.map(row => {
    const { id, parentId, dictLabel: name } = row;
    if (typeof id !== 'string' || !name || (parentId && !roots.has(parentId))) throw Error('分类读取失败，请重试');
    return { id, parentId, name, icon: row.icon, color: row.color, label: parentId ? roots.get(parentId) + ' / ' + name : name };
  });
}
export function householdPage(page: number, keyword: string, typeId: string, status: number) {
  return request<{ items: Item[]; total: number | null }>(path, 'GET', {
    page, pageSize: householdPageSize, keyword: keyword.trim() || undefined, typeId: typeId || undefined, status: status < 0 ? undefined : status,
  });
}
function integer(value: string, max: number, label: string) {
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > max) throw Error(label + '请输入 1 到 ' + max + ' 的整数');
  return parsed;
}
export async function saveHousehold(form: any): Promise<Item[]> {
  if (!form.name.trim()) throw Error('请填写用品名称');
  if (form.purchasePrice && !/^\d{1,8}(\.\d{1,2})?$/.test(form.purchasePrice)) throw Error('请输入正确的购买单价');
  const data: HouseholdCreateReq = {
    name: form.name.trim(), typeId: form.typeId || null, status: form.status,
    brand: form.brand || null, spec: form.spec || null, color: form.color || null,
    location: form.location || null, purchasePlace: form.purchasePlace || null,
    purchasePrice: form.purchasePrice || null, remark: form.remark || null,
    purchaseDate: form.purchaseDate || null, expiryDate: form.expiryDate || null,
    startDate: form.startDate || null, endDate: form.endDate || null,
    afterOpenMonths: integer(form.afterOpenMonths, 1200, '开封有效期'),
    replacementDays: integer(form.replacementDays, 36525, '更换周期'),
    fileId: form.files[0]?.id || null,
  };
  if (form.id) return [await request<Item>(path + '/' + form.id, 'PUT', data)];
  data.quantity = integer(form.quantity, 100, '数量') ?? 1;
  return request<Item[]>(path, 'POST', data);
}
export function removeHousehold(id: string) {
  return request(path + '/' + id, 'DELETE');
}
