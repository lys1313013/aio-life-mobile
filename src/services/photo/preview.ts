import { getCurrentInstance, inject, onUnmounted, provide, ref, shallowRef, watch } from 'vue';
import { onHide } from '@dcloudio/uni-app';
import type { ModalAnchor } from '../modal-motion.ts';
import { session } from '../session.ts';

export type PhotoPreview = {
  source: string;
  label: string;
  originId: string;
  locate: () => Promise<ModalAnchor | null>;
};

// 在缩略图所属组件内测量，关闭时重测，避免跨组件查询失败或转屏后回到旧坐标。
function usePhotoLocator() {
  const instance = getCurrentInstance();
  return (originId: string) => new Promise<ModalAnchor | null>(resolve => {
    if (!instance?.proxy || !originId) return resolve(null);
    uni.createSelectorQuery().in(instance.proxy).select('#' + originId).boundingClientRect(rect => {
      if (!rect || Array.isArray(rect) || !rect.width || !rect.height) return resolve(null);
      resolve({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });
    }).exec();
  });
}

// 一页只有一个看图层，放在滚动区和业务弹窗外。离页、切换账号时立即撤下。
export function usePhotoPreview(ignoreClick?: () => boolean) {
  const locatePhoto = usePhotoLocator();
  const preview = shallowRef<PhotoPreview | null>(null);
  const viewer = ref<{ close: () => void } | null>(null);
  const liftedPhoto = ref('');
  function openPhoto(source: string, label: string, originId = '', locate = locatePhoto) {
    if (!source || preview.value || ignoreClick?.()) return;
    preview.value = { source, label, originId, locate: () => locate(originId) };
  }
  function clearPreview() {
    preview.value = null;
    liftedPhoto.value = '';
  }
  function backFromPhoto() {
    if (!preview.value) return false;
    if (viewer.value) viewer.value.close();
    else clearPreview();
    return true;
  }
  onHide(clearPreview);
  watch(() => session.token, clearPreview, { flush: 'sync' });
  const state = { preview, viewer, liftedPhoto, openPhoto, clearPreview, backFromPhoto, locatePhoto };
  provide('photo-preview', state);
  return state;
}

export function injectPhotoPreview() {
  return inject<ReturnType<typeof usePhotoPreview>>('photo-preview')!;
}

// 同一附件可同时出现在正文、评论等多个位置，仅隐藏和回收触发预览的那一张。
export function usePhotoOrigin() {
  const { preview, liftedPhoto, openPhoto, clearPreview } = injectPhotoPreview();
  const prefix = 'photo-' + getCurrentInstance()!.uid + '-';
  const locate = usePhotoLocator();
  function photoId(key = '') { return prefix + key; }
  function showPhoto(source: string, label: string, key = '') {
    openPhoto(source, label, photoId(key), locate);
  }
  function discardPhoto(key = '') {
    if (preview.value?.originId === photoId(key)) clearPreview();
  }
  onUnmounted(() => {
    if (preview.value?.originId.startsWith(prefix)) clearPreview();
  });
  return { photoId, liftedPhoto, showPhoto, discardPhoto, locatePhoto: locate };
}
