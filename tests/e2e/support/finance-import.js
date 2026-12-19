const { expect } = require('./test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const refundCsv = readFileSync(join(__dirname, '../qa-domains-fixtures/alipay.csv'));

async function selectBillFile(page, buffer = refundCsv) {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: '选择文件', exact: true }).click(),
  ]);
  await chooser.setFiles({ name: '支付宝交易明细(模拟).csv', mimeType: 'text/csv', buffer });
}

async function expectSingleRefundPreview(page) {
  const row = page.getByRole('button', { name: '编辑', exact: true });
  await expect(row).toHaveCount(1);
  await expect(row.getByText('¥26.40', { exact: true })).toBeVisible();
  await expect(page.locator('.day-heading')).toHaveText('10月1日 周四');
}

// 本地生成，覆盖同名商户、长描述、原交易分类、部分退款和跨月退款。
const billDictionaries = {
  exp_type: [
    { id: '81', dictLabel: '餐饮美食', dictValue: 'food', icon: 'mdi:food', color: '#d87930' },
    { id: '82', dictLabel: '交通出行', dictValue: 'transport', icon: 'mdi:bus', color: '#447de2' },
    { id: '83', dictLabel: '日用百货', dictValue: 'shopping', icon: 'lucide:shopping-bag', color: '#189b7a' },
    { id: '84', dictLabel: '文化休闲', dictValue: 'books', icon: 'lucide:book-open', color: '#8b60d1' },
  ],
  pay_type: [{ id: '99', dictLabel: '支付宝', dictValue: '1' }, { id: '98', dictLabel: '微信', dictValue: '2' }],
};
const billColumns = '交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注';
const longMerchant = '模拟拾味小馆（星河广场店）餐饮管理有限公司';
const samples = [
  ['20:27:15', '餐饮美食', longMerchant, longMerchant, 21.8],
  ['09:56:14', '餐饮美食', '模拟晨光早餐铺', '模拟晨光早餐铺_102030405060708090_112233445566', 3.5],
  ['09:11:57', '交通出行', '模拟城市轨道交通', '地铁_星河路_2026-11-30 08:12:30_湖畔广场_2026-11-30 09:00:03', 3.9],
  ['20:25:51', '日用百货', '模拟便利店', '日用品', 49.2],
  ['17:44:22', '文化休闲', '模拟星河书店', '阅读', 68],
  ['15:03:42', '餐饮美食', '模拟街角咖啡', '燕麦拿铁', 18],
];
const longBill = [billColumns, ...Array.from({ length: 105 }, (_, i) => {
  const day = new Date(Date.UTC(2026, 10, 30 - Math.floor(i / 3))).toISOString().slice(0, 10);
  const [time, category, name, desc, amount] = samples[i % samples.length];
  const refund = i === 6;
  return [day + ' ' + time, category, name, 'fixture', desc, refund ? '收入' : '支出',
    amount, '余额', refund ? '退款成功' : '交易成功', refund ? 'outside_refund' : 'fixture' + i,
    'merchant-fixture-' + i, ''].join(',');
}), '2026-11-29 20:29:02,日用百货,模拟便利店,fixture,日用品,收入,10,余额,退款成功,fixture3_partial,fixture-refund,'].join('\r\n');

module.exports = { selectBillFile, expectSingleRefundPreview, billDictionaries, longBill, longMerchant, billColumns };
