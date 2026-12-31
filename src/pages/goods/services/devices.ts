import { request } from '../../../services/api.ts'
import type { DeviceStatisticsVO } from '../../../services/api-payload.ts'
import { recordId } from '../../../services/records/contracts.ts'
export type DeviceFilters = {
  startDate: string
  endDate: string
  minPrice: string
  maxPrice: string
}

export function deviceFilterError({ startDate, endDate, minPrice, maxPrice }: DeviceFilters) {
  if (startDate && endDate && startDate > endDate) return '开始日期不能晚于结束日期'
  if ([minPrice, maxPrice].some(price => price && !/^\d{1,8}(?:\.\d{1,2})?$/.test(price))) {
    return '价格须为非负数，最多8位整数、2位小数'
  }
  if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice)) return '最低价不能高于最高价'
  return ''
}

export function deviceQuery(keyword: string, filters: DeviceFilters) {
  return {
    keyword,
    startDate: filters.startDate || undefined,
    endDate: filters.endDate || undefined,
    minPrice: filters.minPrice || undefined,
    maxPrice: filters.maxPrice || undefined,
  }
}

export function fetchDevicePage(page: number, type: string, query: ReturnType<typeof deviceQuery> & { sort?: string; status?: string }) {
  return request<any>('/device/query', 'GET', { page, pageSize: 30, type, ...query })
}
export function fetchDeviceStatistics(query: ReturnType<typeof deviceQuery>) {
  return request<DeviceStatisticsVO[]>('/device/statistics', 'GET', query)
}
export function saveDevice(payload, id = '') {
  return request(id ? '/device/' + recordId(id) : '/device', id ? 'PUT' : 'POST', payload)
}
export function deleteDevice(id) { return request('/device/' + recordId(id), 'DELETE') }
export function getDevice(id: string) { return request<any>('/device/' + recordId(id)) }
export function fetchDeviceEditorOptions() {
  return Promise.all([
    request<any>('/userDictType/getByDictType', 'GET', { dictType: 'device_type' }),
    request<any>('/sysDictType/getByDictType', 'GET', { dictType: 'device_status' }),
  ])
}
