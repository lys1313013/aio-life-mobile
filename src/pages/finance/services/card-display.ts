// 与 Web 的 bank-card/model.ts 保持一致：未自定义时按银行代码选择卡面色。
export const cardColors = ['#334766', '#38605C', '#685174', '#87534F', '#716348', '#414854'];
export function bankCardColor(card: Record<string, any>, banks: any[]) {
  if (card.coverColor) return card.coverColor;
  const code = banks.find((item) => String(item.id) === String(card.bankId))?.code || card.bankCode || '';
  const hash = [...String(code)].reduce((total, char) => total + (char.codePointAt(0) || 0), 0);
  return cardColors[hash % cardColors.length];
}

export const statusMap: Record<string, string> = {
  normal: '正常',
  frozen: '冻结',
  lost: '挂失',
  closed: '已注销',
};

// 只释放列表和模板选择器自行下载的卡面，编辑器预览由 useImageSource 管理。
export function releaseCardImage(url?: string) {
  // #ifdef WEB
  if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
  // #endif
}
