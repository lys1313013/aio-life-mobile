import { onUnmounted, ref, watch } from 'vue';
import { authFileUrl } from './attachments.ts';
import { isSharedCoverPath, publicImageUrl } from './image-path.ts';
import { session } from './session.ts';

/** Shared authenticated-image lifecycle; business aspect ratios and server generation states stay in the caller. */
export function useImageSource(input: () => { fileId?: string; url?: string }, reset?: () => void) {
  const source = ref(''), loading = ref(false), failed = ref(false);
  let generation = 0;
  function release(url: string) {
    // #ifdef WEB
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    // #endif
  }
  async function load() {
    const revision = ++generation;
    release(source.value); source.value = ''; failed.value = false; reset?.();
    const { fileId, url } = input();
    const sharedCover = isSharedCoverPath(url) ? url : undefined;
    const needsAuth = !!(fileId || sharedCover);
    const publicUrl = needsAuth ? '' : publicImageUrl(url);
    loading.value = needsAuth ? !!session.token : !!publicUrl;
    if (!loading.value) return;
    try {
      const resolved = needsAuth ? await authFileUrl(fileId, sharedCover) : publicUrl;
      if (revision !== generation) { release(resolved); return; }
      source.value = resolved;
    } catch { if (revision === generation) { loading.value = false; failed.value = true; } }
  }
  function imageLoad() { loading.value = false; }
  function imageError() { loading.value = false; failed.value = true; }
  watch(() => [input().fileId, input().url, session.token], load, { immediate: true });
  onUnmounted(() => { generation++; release(source.value); });
  return { source, loading, failed, load, imageLoad, imageError };
}
