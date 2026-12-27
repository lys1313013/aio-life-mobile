import { request } from '../../../services/api.ts'
import type { MembershipStatsVO, MembershipVO } from '../../../services/api-payload.ts'
import { recordId } from '../../../services/records/contracts.ts'
export function fetchMembers() { return request<MembershipVO[]>('/membership/list') }
export function fetchMemberStats() { return request<MembershipStatsVO>('/membership/stats') }
export function saveMember(payload) { return request<any>('/membership', payload.id ? 'PUT' : 'POST', payload) }
export function deleteMember(id) { return request('/membership/' + recordId(id), 'DELETE') }

import { readMemberProviders } from '../../../services/membership-provider.ts'
export async function fetchMemberProviders() { return readMemberProviders(await request('/membership/providers')) }
