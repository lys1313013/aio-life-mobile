import { onUnmounted, ref, watch } from 'vue';
import { apiUrl } from './api.ts';
import { authFileUrl, downloadPublicImage, type ImageRequest } from './attachments.ts';
import { isSharedCoverPath, publicImageUrl } from './image-path.ts';
import { unlockNavigationRevision } from './secondary-lock.ts';
import { session } from './session.ts';

// #ifdef MP-WEIXIN
function httpsOrigin(url: string) {
  return /^https:\/\/[^/?#]+/i.exec(url)?.[0].toLowerCase().replace(/:443$/, '');
}
// #endif

function revoke(url: string) {
  // #ifdef WEB
  if (url.startsWith('blob:')) URL.revokeObjectURL(url);
  // #endif
}

type ImageInput = {
  fileId?: string;
  url?: string;
  publicSrc?: string;
  schedule?: ImageRequest['schedule'];
  coverFiles?: Map<string, string> | null;
  // 银行卡离开列表后释放，避免在页面外保留私有卡面。
  cacheIdle?: boolean;
};

type ImageEntry = {
  id: string;
  navigation: number;
  users: number;
  request: Promise<string>;
  url: string;
  loaded: boolean;
};
const active = new Map<string, ImageEntry>();
const idle = new Map<string, ImageEntry>();
const maxIdleImages = 32;

function acquire(id: string, url: string, schedule?: ImageRequest['schedule']) {
  const navigation = unlockNavigationRevision();
  let entry = active.get(id) || idle.get(id);
  if (!entry || (!entry.url && entry.navigation !== navigation)) {
    const item: ImageEntry = { id, navigation, users: 0, request: Promise.resolve(''), url: '', loaded: false };
    active.set(id, item);
    const options = { schedule, active: () => active.get(id) === item };
    item.request = url ? downloadPublicImage(url, options) : authFileUrl(id, null, options);
    item.request.then(source => {
      if (item.users) item.url = source;
      else revoke(source);
    }, () => {
      if (active.get(id) === item) active.delete(id);
    });
    entry = item;
  }
  idle.delete(id);
  active.set(id, entry);
  entry.users++;
  return entry;
}

function release(entry: ImageEntry, cacheIdle: boolean) {
  if (--entry.users) return;
  const valid = active.get(entry.id) === entry;
  if (valid) active.delete(entry.id);
  if (!valid || !entry.loaded || !cacheIdle) {
    revoke(entry.url);
    return;
  }
  // 仅淘汰已离开所有页面的图片，避免回收预览、裁剪或列表仍在使用的 URL。
  idle.set(entry.id, entry);
  if (idle.size > maxIdleImages) {
    const oldest = idle.values().next().value;
    idle.delete(oldest.id);
    revoke(oldest.url);
  }
}

watch(() => session.token, () => {
  active.clear();
  for (const entry of idle.values()) revoke(entry.url);
  idle.clear();
}, { flush: 'sync' });

export function useImageSource(input: () => ImageInput, reset?: () => void) {
  const source = ref(''), loading = ref(false), failed = ref(false), error = ref('');
  let generation = 0;
  let entry: ImageEntry | undefined;
  let cacheIdle = false;
  function clear() {
    if (entry) release(entry, cacheIdle);
    else revoke(source.value);
    entry = undefined;
    source.value = '';
  }
  async function load() {
    const revision = ++generation;
    clear(); failed.value = false; error.value = ''; reset?.();
    const { fileId, url, publicSrc, schedule } = input();
    const sharedCover = isSharedCoverPath(url) ? url : undefined;
    const needsAuth = !!(fileId || sharedCover);
    const publicUrl = needsAuth ? '' : publicSrc || publicImageUrl(url);
    loading.value = needsAuth ? !!session.token : !!publicUrl;
    if (!loading.value) {
      if (!needsAuth && url) { failed.value = true; error.value = '图片地址无效'; }
      return;
    }
    // #ifdef MP-WEIXIN
    // 第三方封面域名可能不在 downloadFile 白名单中。展示交给 image，等 load/error 再结束占位。
    const origin = httpsOrigin(publicUrl);
    if (origin && origin !== httpsOrigin(apiUrl('/'))) {
      source.value = publicUrl;
      return;
    }
    // #endif
    try {
      // 公共地址只合并同时在用的请求，地址不变也可能换图。
      if (publicUrl || (fileId && !sharedCover && !isSharedCoverPath(fileId))) {
        const image = acquire(publicUrl ? 'public:' + publicUrl : fileId!, publicUrl, schedule);
        entry = image;
        cacheIdle = !publicUrl && input().cacheIdle !== false;
        const resolved = image.url || await image.request;
        if (revision !== generation) return;
        source.value = resolved;
        loading.value = !image.loaded;
        return;
      }
      // #ifdef MP-WEIXIN
      const file = sharedCover && !fileId && input().coverFiles?.get(sharedCover);
      if (file) {
        source.value = file;
        loading.value = false;
        return;
      }
      // #endif
      const resolved = await authFileUrl(fileId, sharedCover, { schedule, active: () => revision === generation });
      if (revision !== generation) { revoke(resolved); return; }
      source.value = resolved;
    } catch (reason) {
      if (revision !== generation) return;
      loading.value = false;
      failed.value = true;
      error.value = reason.message || '图片加载失败';
    }
  }
  function imageLoad() {
    if (entry && source.value) entry.loaded = true;
    // #ifdef MP-WEIXIN
    const { coverFiles, fileId, url } = input();
    if (coverFiles && !fileId && url && isSharedCoverPath(url) && source.value) coverFiles.set(url, source.value);
    // #endif
    loading.value = false;
  }
  function imageError() {
    if (entry && active.get(entry.id) === entry) active.delete(entry.id);
    // #ifdef MP-WEIXIN
    const { coverFiles, url } = input();
    if (url && coverFiles?.get(url) === source.value) coverFiles.delete(url);
    // #endif
    clear();
    loading.value = false;
    failed.value = true;
    error.value = '封面加载失败';
  }
  watch([() => input().fileId, () => input().url, () => input().publicSrc, () => session.token], load, { immediate: true });
  onUnmounted(() => { generation++; clear(); });
  return { source, loading, failed, error, load, imageLoad, imageError };
}
