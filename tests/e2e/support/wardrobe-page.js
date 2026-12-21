// 按真实 GET 参数生成模拟分页结果，季节计数不受当前选中季节限制。
function wardrobePage(rows, request) {
  const params = new URL(request.url()).searchParams;
  const page = Number(params.get('page')), size = Number(params.get('pageSize'));
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(size) || size < 1 || size > 200) {
    throw Error('衣物分页参数异常');
  }
  const category = params.get('categoryId'), keyword = params.get('keyword')?.toLowerCase();
  const seasons = params.getAll('season'), sort = params.get('sort');
  const base = rows.filter(row => (!category || category === row.categoryId) &&
    (!keyword || [row.name, row.color, row.brand].some(value => value?.toLowerCase().includes(keyword))));
  const seasonCount = Object.fromEntries(['春', '夏', '秋', '冬'].map(value =>
    [value, base.filter(row => row.season?.includes(value)).length]));
  const matched = base.filter(row => !seasons.length || seasons.some(value => row.season?.includes(value)));
  if (sort) {
    if (!/^(RATING|PRICE)_(ASC|DESC)$/.test(sort)) throw Error('衣物排序参数异常');
    const value = row => sort.startsWith('PRICE') ? row.purchasePrice : row.rating || null;
    matched.sort((a, b) => {
      const left = value(a), right = value(b);
      if (left == null || right == null) return Number(left == null) - Number(right == null);
      return sort.endsWith('ASC') ? left - right : right - left;
    });
  }
  matched.sort((a, b) => Number(b.isPinned === 1) - Number(a.isPinned === 1));
  const totalValue = matched.reduce((sum, row) => sum + Math.round((row.purchasePrice ?? 0) * 100), 0) / 100;
  const usedCategoryIds = page === 1 ? [...new Set(rows.map(row => row.categoryId).filter(Boolean))] : null;
  return { usedCategoryIds, items: matched.slice((page - 1) * size, page * size), total: matched.length, totalValue, seasonCount };
}
module.exports = { wardrobePage };
