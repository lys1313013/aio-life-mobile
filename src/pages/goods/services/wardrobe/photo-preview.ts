import { getCurrentInstance, ref, shallowRef, watch } from 'vue';
import { onHide } from '@dcloudio/uni-app';
import type { ModalAnchor } from '../../../../services/modal-motion.ts';
import { session } from '../../../../services/session.ts';

export type PhotoPreview = {
  source: string;
  name: string;
  originId: string;
  locate: () => Promise<ModalAnchor | null>;
};

// 两个入口都在页面自己的查询范围内定位。关闭时再测一次，避免转屏后回到旧坐标。
export function usePhotoPreview() {
  const page = getCurrentInstance();
  function locatePhoto(originId: string) {
    return new Promise<ModalAnchor | null>(resolve => {
      if (!page?.proxy) return resolve(null);
      uni.createSelectorQuery().in(page.proxy).select('#' + originId).boundingClientRect(rect => {
        if (!rect || Array.isArray(rect) || !rect.width || !rect.height) return resolve(null);
        resolve({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });
      }).exec();
    });
  }
  const preview = shallowRef<PhotoPreview | null>(null);
  const viewer = ref<{ close: () => void } | null>(null);
  const liftedPhoto = ref('');
  function openPhoto(source: string, name: string, originId: string) {
    if (!source || preview.value) return;
    preview.value = { source, name, originId, locate: () => locatePhoto(originId) };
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
  return { preview, viewer, liftedPhoto, openPhoto, clearPreview, backFromPhoto, locatePhoto };
}
