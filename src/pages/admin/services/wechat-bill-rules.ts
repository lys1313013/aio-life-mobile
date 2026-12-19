import type { UserDictDataVO, WechatBillRuleSaveReq, WechatBillRuleVO } from '../../../services/api-payload.ts'
import { request } from '../../../services/api.ts'
import { readWechatRule } from '../../../services/wechat-bill-rule.ts'

const path = '/system/wechat-bill-rules'

export async function getRuleSettings() {
  const [rows, types] = await Promise.all([
    request<WechatBillRuleVO[]>(path),
    request<UserDictDataVO[]>(path + '/expense-types'),
  ])
  return {
    rules: rows.map(readWechatRule),
    types: types.map(({ id, dictLabel, isEnabled, color, icon }) => {
      if (typeof id !== 'string' || !id || !dictLabel) throw Error('公共支出类型异常')
      return { id, dictLabel, disabled: isEnabled === 0, color, icon }
    }),
  }
}

export async function saveRule(data: WechatBillRuleSaveReq, id: string) {
  const body = {
    keyword: data.keyword, goodsKeyword: data.goodsKeyword,
    transactionTypeKeyword: data.transactionTypeKeyword, expenseTypeId: data.expenseTypeId,
  }
  return readWechatRule(await request<WechatBillRuleVO>(id ? path + '/' + id : path, id ? 'PUT' : 'POST', body))
}

export function deleteRule(id: string) {
  return request(path + '/' + id, 'DELETE')
}
