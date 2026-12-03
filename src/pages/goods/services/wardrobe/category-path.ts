export function categoryPath(row, categories) {
  const names = [row.name],
    seen = new Set([row.id]);
  let parent = categories.find((value) => value.id === row.parentId);
  while (parent && !seen.has(parent.id)) {
    names.unshift(parent.name);
    seen.add(parent.id);
    parent = categories.find((value) => value.id === parent.parentId);
  }
  return names.join(' / ');
}
