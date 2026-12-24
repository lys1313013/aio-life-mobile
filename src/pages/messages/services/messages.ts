import type { MessageConversationVO, MessageCreateReq, UserBasicInfoVO } from '../../../services/api-payload.ts'
import { request } from '../../../services/domains/session-guard.ts'
import { queryPath } from '../../../services/query-path.ts'
import type { Message } from './conversations.ts'

const conversationPath = (peer: string) => '/message/conversations/' + encodeURIComponent(peer)
export const fetchConversations = (page: number, pageSize: number, unreadOnly: boolean, keyword: string) =>
  request<{ items: MessageConversationVO[]; total: number | null }>(
    queryPath('/message/conversations', { page, pageSize, unreadOnly: unreadOnly || undefined, keyword: keyword || undefined }))
export const fetchUnreadCount = () => request<{ count: number }>('/message/unread-count')
export const fetchHistory = (peer: string, pageSize: number, beforeId?: string) =>
  request<Message[]>(queryPath(conversationPath(peer) + '/messages', { pageSize, beforeId }))
export const fetchUpdates = (peer: string, pageSize: number, afterId: string) =>
  request<Message[]>(queryPath(conversationPath(peer) + '/messages', { pageSize, afterId }))
export const markConversationRead = (peer: string, throughId: string) =>
  request(queryPath(conversationPath(peer) + '/read', { throughId }), 'PUT')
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
