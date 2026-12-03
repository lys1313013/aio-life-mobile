import { request } from '../../../services/api.ts'
import { recordId } from '../../../services/records/contracts.ts'
export function fetchDevicePage(page = 1, type = '') { return request<any>('/device/query', 'GET', { page, pageSize: 100, type }) }
export function saveDevice(payload) { return request('/device' + (payload.id ? '/' + recordId(payload.id) : ''), payload.id ? 'PUT' : 'POST', payload) }
export function deleteDevice(id) { return request('/device/' + recordId(id), 'DELETE') }
export function getDevice(id: string) { return request<any>('/device/' + recordId(id)) }
export function fetchDeviceEditorOptions() {
  return Promise.all([
    request<any>('/userDictType/getByDictType', 'GET', { dictType: 'device_type' }),
    request<any>('/sysDictType/getByDictType', 'GET', { dictType: 'device_status' }),
  ])
}
