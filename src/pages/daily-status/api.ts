import type {
  DailyStatusBatchReq,
  DailyStatusBatchVO,
  DailyStatusCreateReq,
  DailyStatusOptionVO,
  DailyStatusRecordVO,
  DailyStatusUpdateReq,
} from '../../services/api-payload.ts';
import { request } from '../../services/api.ts';

const path = '/daily-status-records';

export function listDailyStatus(startDate: string, endDate: string) {
  return request<DailyStatusRecordVO[]>(path, 'GET', { startDate, endDate });
}

export function listDailyStatusOptions(page: number, pageSize: number) {
  return request<{ items: DailyStatusOptionVO[]; total: null | number }>(
    path + '/options', 'GET', { page, pageSize },
  );
}

export function createDailyStatus(data: DailyStatusCreateReq) {
  return request<DailyStatusRecordVO>(path, 'POST', data);
}

export function updateDailyStatus(id: string, data: DailyStatusUpdateReq) {
  return request<DailyStatusRecordVO>(path + '/' + id, 'PUT', data);
}

export function batchDailyStatus(data: DailyStatusBatchReq) {
  return request<DailyStatusBatchVO>(path + '/batch', 'POST', data);
}

export function deleteDailyStatus(id: string) {
  return request<void>(path + '/' + id, 'DELETE');
}
