import type { WechatBillRuleVO } from './api-payload.ts'

/** 管理分包与财务分包共用的规则读取边界，保留服务端匹配顺序。 */
export function readWechatRule({ id, keyword, goodsKeyword, transactionTypeKeyword, expenseTypeId }: WechatBillRuleVO) {
  if (typeof id !== 'string' || !id || typeof keyword !== 'string'
    || typeof goodsKeyword !== 'string' || typeof transactionTypeKeyword !== 'string'
    || !(keyword.trim() || goodsKeyword.trim() || transactionTypeKeyword.trim())
    || typeof expenseTypeId !== 'string' || !expenseTypeId) throw new Error('微信账单分类规则异常')
  return { id, keyword, goodsKeyword, transactionTypeKeyword, expenseTypeId }
}
export type WechatRule = ReturnType<typeof readWechatRule>
