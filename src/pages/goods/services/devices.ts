import { request } from '../../../services/api.ts'
import type { DeviceStatisticsVO } from '../../../services/api-payload.ts'
import { recordId } from '../../../services/records/contracts.ts'
export function fetchDevicePage(page: number, type: string, keyword: string) {
  return request<any>('/device/query', 'GET', { page, pageSize: 30, type, keyword })
}
export function fetchDeviceStatistics(keyword: string) {
  return request<DeviceStatisticsVO[]>('/device/statistics', 'GET', { keyword })
}
export function saveDevice(payload) { return request('/device' + (payload.id ? '/' + recordId(payload.id) : ''), payload.id ? 'PUT' : 'POST', payload) }
export function deleteDevice(id) { return request('/device/' + recordId(id), 'DELETE') }
export function getDevice(id: string) { return request<any>('/device/' + recordId(id)) }
export function fetchDeviceEditorOptions() {
  return Promise.all([
    request<any>('/userDictType/getByDictType', 'GET', { dictType: 'device_type' }),
    request<any>('/sysDictType/getByDictType', 'GET', { dictType: 'device_status' }),
  ])
}
