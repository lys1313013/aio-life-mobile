import type { MessageCreateReq, UserBasicInfoVO } from '../../../services/api-payload.ts'
import { request } from '../../../services/domains/session-guard.ts'
import { queryPath } from '../../../services/query-path.ts'
import type { Message } from './conversations.ts'

const conversationPath = (peer: string) => '/message/conversations/' + encodeURIComponent(peer)
export const fetchMessages = () => request<Message[]>('/message/list')
export const markConversationRead = (peer: string) => request(conversationPath(peer) + '/read', 'PUT')
export const deleteConversation = (peer: string) => request(conversationPath(peer), 'DELETE')
export const markAllRead = () => request('/message/read-all', 'PUT')
export const deleteMessage = (id: string) => request('/message/' + encodeURIComponent(id), 'DELETE')
export const sendMessage = (data: MessageCreateReq) => request<Message>('/message', 'POST', data)
export const fetchAdminMessages = (params: { page: number; pageSize: number; userId: string }) =>
  request<{ items: Message[]; total: number | null }>(queryPath('/message/admin/list', params))
// #ifndef MP-WEIXIN
export const adminSendMessage = (data: MessageCreateReq) => request('/message/admin/send', 'POST', data)
// #endif
export const adminDeleteMessage = (id: string) => request('/message/admin/' + encodeURIComponent(id), 'DELETE')
export const fetchUserBasic = (id: string) => request<UserBasicInfoVO>('/user/' + encodeURIComponent(id) + '/basic')
