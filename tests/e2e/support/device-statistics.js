function deviceStatistics(items, keyword = '') {
  const term = keyword.toLowerCase();
  const typeIds = [...new Set(items.map(item => item.type).filter(Boolean))];
  const matched = items.filter(item =>
    [item.name, item.spec, item.remark].some(value => (value || '').toLowerCase().includes(term)),
  );
  return ['', ...typeIds].map(type => {
    const rows = type ? matched.filter(item => item.type === type) : matched;
    const countStatus = status => rows.filter(item => item.status === status).length;
    const total = calculate => rows.reduce((sum, item) => sum + calculate(item), 0).toFixed(2);
    return {
      type,
      count: rows.length,
      amount: total(item => Number(item.purchasePrice || 0)),
      dailyCost: total(item => {
        const date = item.endDate || new Date().toISOString().slice(0, 10);
        const days = item.purchaseDate ? (Date.parse(date) - Date.parse(item.purchaseDate)) / 86_400_000 : 1;
        return Number(item.purchasePrice || 0) / Math.max(1, days);
      }),
      usingCount: countStatus('1'),
      idleCount: countStatus('4'),
      damagedCount: countStatus('2'),
      givenCount: countStatus('3'),
    };
  });
}

module.exports = { deviceStatistics };
