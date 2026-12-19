import { onUnmounted, ref, watch } from 'vue';
import { authFileUrl } from './attachments.ts';
import { isSharedCoverPath, publicImageUrl } from './image-path.ts';
import { session } from './session.ts';

function revoke(url: string) {
  // #ifdef WEB
  if (url.startsWith('blob:')) URL.revokeObjectURL(url);
  // #endif
}

// 只复用固定附件 ID。共享作品封面的地址不随内容变化，仍按原逻辑下载。
type ImageEntry = {
  id: string;
  users: number;
  request: Promise<string>;
  url: string;
  loaded: boolean;
};
const active = new Map<string, ImageEntry>();
const idle = new Map<string, ImageEntry>();
const maxIdleImages = 32;

function createEntry(id: string): ImageEntry {
  const entry = { id, users: 0, request: authFileUrl(id), url: '', loaded: false };
  entry.request.then(url => {
    if (entry.users) entry.url = url;
    else revoke(url);
  }, () => {
    if (active.get(id) === entry) active.delete(id);
  });
  return entry;
}

function acquire(id: string) {
  const entry = active.get(id) || idle.get(id) || createEntry(id);
  idle.delete(id);
  active.set(id, entry);
  entry.users++;
  return entry;
}

function release(entry: ImageEntry) {
  if (--entry.users) return;
  const valid = active.get(entry.id) === entry;
  if (valid) active.delete(entry.id);
  if (!valid || !entry.loaded) {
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

/** Shared authenticated-image lifecycle; business aspect ratios and server generation states stay in the caller. */
export function useImageSource(input: () => { fileId?: string; url?: string }, reset?: () => void) {
  const source = ref(''), loading = ref(false), failed = ref(false);
  let generation = 0;
  let entry: ImageEntry | undefined;
  function clear() {
    if (entry) release(entry);
    else revoke(source.value);
    entry = undefined;
    source.value = '';
  }
  async function load() {
    const revision = ++generation;
    clear(); failed.value = false; reset?.();
    const { fileId, url } = input();
    const sharedCover = isSharedCoverPath(url) ? url : undefined;
    const needsAuth = !!(fileId || sharedCover);
    const publicUrl = needsAuth ? '' : publicImageUrl(url);
    loading.value = needsAuth ? !!session.token : !!publicUrl;
    if (!loading.value) return;
    try {
      if (fileId && !sharedCover && !isSharedCoverPath(fileId)) {
        const image = acquire(fileId);
        entry = image;
        const resolved = image.url || await image.request;
        if (revision !== generation) return;
        source.value = resolved;
        loading.value = !image.loaded;
        return;
      }
      const resolved = needsAuth ? await authFileUrl(fileId, sharedCover) : publicUrl;
      if (revision !== generation) { revoke(resolved); return; }
      source.value = resolved;
    } catch { if (revision === generation) { loading.value = false; failed.value = true; } }
  }
  function imageLoad() {
    if (entry && source.value) entry.loaded = true;
    loading.value = false;
  }
  function imageError() {
    if (entry && active.get(entry.id) === entry) active.delete(entry.id);
    loading.value = false;
    failed.value = true;
  }
  watch([() => input().fileId, () => input().url, () => session.token], load, { immediate: true });
  onUnmounted(() => { generation++; clear(); });
  return { source, loading, failed, load, imageLoad, imageError };
}
