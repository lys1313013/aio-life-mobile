import { missingRequired } from '../../../services/form-required.ts';
import type { MovieParseVO, MovieVO } from '../../../services/api-payload.ts';

function coverFiles(fileId: string, title: string) {
  return fileId ? [{ id: fileId, fileName: title + ' 封面' }] : [];
}

export function libraryDraft(detail = {}) {
  const form = {
    title: '', type: 1, status: 'not_started', url: '', fileId: '', coverImgUrl: '',
    totalProgress: 0, currentProgress: 0, startDate: null, finishDate: null, remark: '',
    ...detail,
  };
  return { ...form, original: form, files: coverFiles(form.fileId, form.title) };
}

export function movieDraft(record?: MovieVO) {
  const title = record?.title || '';
  const fileId = record?.fileId || '';
  return {
    id: record?.id || undefined,
    title,
    fileId,
    original: record,
    files: coverFiles(fileId, title),
    coverImgUrl: record?.coverImgUrl || '',
    type: record?.type ?? 1,
    status: record?.status || 'not_started',
    url: record?.url || '',
    director: record?.director || '',
    currentProgress: String(record?.currentProgress ?? ''),
    totalProgress: String(record?.totalProgress ?? ''),
    startDate: record?.startDate || null,
    finishDate: record?.finishDate || null,
    rating: record?.rating ?? null,
    remark: record?.remark || '',
    retryCoverWorkId: record?.retryCoverWorkId || null,
  };
}

// 只合并豆瓣实际返回的影片资料，保留手填信息、个人观影记录和自选封面。
export function applyMovieParse(form: ReturnType<typeof movieDraft>, result: MovieParseVO, url: string) {
  applyLibraryParse(form, {
    url: result.url || url,
    title: result.title || form.title,
    type: result.type ?? form.type,
    director: result.director || form.director,
    totalProgress: String(result.totalProgress ?? form.totalProgress),
    fileId: result.fileId,
    coverImgUrl: result.coverImgUrl,
    retryCoverWorkId: result.retryCoverWorkId,
  });
}

export function applyLibraryParse(form: any, result: any) {
  const fileId = form.fileId || result.fileId || '';
  Object.assign(form, result, {
    id: form.id,
    coverImgUrl: result.coverImgUrl || '',
    fileId,
    files: coverFiles(fileId, result.title || form.title),
  });
}

export function setLibraryCover(form: any, files: any[]) {
  form.files = files.slice(-1);
  form.fileId = form.files.at(-1)?.id || '';
  form.coverImgUrl = '';
}

export function libraryPayload(form: any, movie = false) {
  if (missingRequired('library', form)) {
    const titleLabel = movie ? '片名' : form.type === 2 ? '标题' : '书名';
    throw new Error('请输入' + titleLabel);
  }
  const { files, coverImgUrl, original, ...payload } = form;
  if (!movie) delete payload.type;
  payload.title = form.title.trim();
  payload.fileId = files.at(-1)?.id || null;
  for (const key of ['totalProgress', 'currentProgress']) {
    const value = Number(payload[key] || 0);
    if (!Number.isInteger(value) || value < 0) throw new Error('进度必须为非负整数');
    payload[key] = value;
  }
  if (payload.startDate && payload.finishDate && payload.finishDate < payload.startDate) {
    throw new Error('完成日期不能早于开始日期');
  }
  if (movie && payload.rating != null && payload.rating !== '') {
    const rating = Number(payload.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('评分必须为1至5');
    payload.rating = rating;
  }
  if (!payload.id || !original) return payload;
  const changes: Record<string, any> = { id: payload.id };
  for (const key of ['title', 'status', ...(movie ? ['type'] : [])]) {
    if (payload[key] !== original[key]) changes[key] = payload[key];
  }
  for (const key of ['currentProgress', 'totalProgress']) {
    if (payload[key] !== Number(original[key] ?? 0)) changes[key] = payload[key];
  }
  for (const key of ['fileId', 'url', 'startDate', 'finishDate', 'remark', ...(movie ? ['director', 'rating'] : ['author'])]) {
    const value = payload[key] === '' ? null : payload[key] ?? null;
    const initial = original[key] === '' ? null : original[key] ?? null;
    if (value !== initial) changes[key] = value;
  }
  return changes;
}
