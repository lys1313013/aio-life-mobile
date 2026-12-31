function filterDevices(items, { keyword = '', startDate, endDate, minPrice, maxPrice, type, status }) {
  const term = keyword.toLowerCase();
  return items.filter(item =>
    (!type || item.type === type) &&
    (!status || item.status === status) &&
    (!startDate || item.purchaseDate >= startDate) &&
    (!endDate || item.purchaseDate <= endDate) &&
    (minPrice == null || (item.purchasePrice != null && item.purchasePrice >= Number(minPrice))) &&
    (maxPrice == null || (item.purchasePrice != null && item.purchasePrice <= Number(maxPrice))) &&
    [item.name, item.spec, item.remark].some(value => (value || '').toLowerCase().includes(term)),
  );
}

function deviceStatistics(items, keyword = '', range = {}) {
  const typeIds = [...new Set(items.map(item => item.type).filter(Boolean))];
  const matched = filterDevices(items, { ...range, keyword });
  return ['', ...typeIds].map(type => {
    const rows = type ? matched.filter(item => item.type === type) : matched;
    const countStatus = status => rows.filter(item => item.status === status).length;
    const total = (known, calculate) => rows.length && !known.length
      ? null
      : Number(known.reduce((sum, item) => sum + calculate(item), 0).toFixed(2));
    const priced = rows.filter(item => item.purchasePrice != null);
    return {
      type,
      count: rows.length,
      amount: total(priced, item => Number(item.purchasePrice)),
      dailyCost: total(priced.filter(item => item.purchaseDate), item => {
        const date = item.endDate || new Date().toISOString().slice(0, 10);
        const days = (Date.parse(date) - Date.parse(item.purchaseDate)) / 86_400_000;
        return Number(item.purchasePrice) / Math.max(1, days);
      }),
      usingCount: countStatus('1'),
      idleCount: countStatus('4'),
      damagedCount: countStatus('2'),
      givenCount: countStatus('3'),
    };
  });
}

module.exports = { deviceStatistics, filterDevices };
