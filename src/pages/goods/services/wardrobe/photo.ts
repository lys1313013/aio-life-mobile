import { ref } from 'vue';
import { apiUrl, request } from '../../../../services/api.ts';
import { isAttachmentKey } from '../../../../services/contract.ts';
import { session } from '../../../../services/session.ts';
import { uploadAttachment } from '../../../../services/attachments.ts';

// 以裁剪框的宽、高为单位，预览和导出共用同一张图的位置，屏幕旋转不改变取景。
export type Placement = { left: number; top: number; width: number; height: number };
export const aspect = 3 / 4;

export function placePhoto(ratio: number, zoom: number, x: number, y: number): Placement {
  const width = Math.max(1, ratio / aspect) * zoom;
  const height = Math.max(1, aspect / ratio) * zoom;
  return {
    width, height,
    left: Math.max(1 - width, Math.min(0, (1 - width) / 2 + x)),
    top: Math.max(1 - height, Math.min(0, (1 - height) / 2 + y)),
  };
}

export async function renderPhoto(component: any, id: string, source: string, box: Placement): Promise<string> {
  const context: any = await new Promise((resolve, reject) => uni.createCanvasContextAsync({
    id, component, success: resolve, fail: () => reject(Error('画布初始化失败，请重试')),
  }));
  const ctx = context.getContext('2d');
  if (!ctx) throw Error('画布初始化失败，请重试');
  const image = context.createImage();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(Error('无法读取照片，请重新选择'));
    image.src = source;
  });
  const width = 1200, height = width / aspect;
  ctx.canvas.width = width;
  ctx.canvas.height = height;
  // 透明图片导出为 JPEG 时使用白底。
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, box.left * width, box.top * height, box.width * width, box.height * height);
  const data = context.toDataURL('image/jpeg', 0.92);
  if (!/^data:image\/(jpeg|png);base64,.+/.test(data)) throw Error('照片裁剪失败，请重试');
  return data;
}

let sequence = 0;
export async function prepareCrop(data: string): Promise<string> {
  // #ifdef WEB
  return data;
  // #endif
  // #ifndef WEB
  const name = '/wardrobe-' + Date.now() + '-' + (++sequence) + (data.startsWith('data:image/png') ? '.png' : '.jpg');
  // #ifdef MP-WEIXIN
  const path = uni.env.USER_DATA_PATH + name;
  // #endif
  // #ifdef APP
  const path = uni.env.CACHE_PATH + name;
  // #endif
  await new Promise<void>((resolve, reject) => uni.getFileSystemManager().writeFile({
    filePath: path, data: uni.base64ToArrayBuffer(data.split(',')[1]),
    success: () => resolve(), fail: () => { releasePhoto(path, true); reject(Error('无法生成裁剪照片，请重试')); },
  }));
  return path;
  // #endif
}

export function releasePhoto(path: string, cropped = false) {
  // #ifdef WEB
  if (path.startsWith('blob:')) URL.revokeObjectURL(path);
  // #endif
  // #ifndef WEB
  if (cropped) uni.getFileSystemManager().unlink({ filePath: path, fail: () => {} });
  // #endif
}

type DraftPhoto = {
  path: string; cropped: boolean; owner: string; fileId: string;
  uploading: boolean; error: string; state: 'draft' | 'saving' | 'saved';
};

// 每张照片单独跟踪。换图或退出后仍接收上传结果，拿到文件 ID 才能清理。
export function useDraftPhoto() {
  const photo = ref<DraftPhoto | null>(null);

  function discard(item: DraftPhoto, closingDocument = false) {
    if (!item.fileId || item.state !== 'draft' || item.owner !== session.token) return;
    const path = '/wardrobe/draft-photos/' + item.fileId;
    // #ifdef WEB
    // 关闭标签页或刷新文档时，浏览器可能中止普通请求。页面内返回仍用统一请求。
    if (closingDocument) {
      void fetch(apiUrl(path), {
        method: 'DELETE', keepalive: true, credentials: 'omit', redirect: 'error',
        headers: { Authorization: 'Bearer ' + item.owner },
      }).catch(() => {});
      return;
    }
    // #endif
    void request(path, 'DELETE').catch(() => {
      // 网络中断时，服务端的未绑定附件过期任务仍会回收。
      if (item.owner === session.token) uni.showToast({ title: '照片清理失败，将由系统稍后回收', icon: 'none' });
    });
  }

  function clear(closingDocument = false) {
    const item = photo.value;
    photo.value = null;
    if (!item) return;
    if (!item.uploading) releasePhoto(item.path, item.cropped);
    discard(item, closingDocument);
  }

  async function send() {
    const item = photo.value;
    if (!item || item.uploading || item.fileId || item.owner !== session.token) return;
    item.error = '';
    item.uploading = true;
    try {
      const file = await uploadAttachment('/file/upload', item.path, { bizType: 'wardrobe_item_cover' });
      if (!isAttachmentKey(file.id)) throw Error('照片上传结果异常，请重试');
      item.fileId = file.id;
    } catch (error) {
      item.error = error.name === 'SyntaxError' ? '照片上传失败，请重试' : error.message || '照片上传失败，请重试';
    } finally {
      item.uploading = false;
      if (item !== photo.value) {
        releasePhoto(item.path, item.cropped);
        discard(item);
      }
    }
  }

  function stage(path: string, cropped: boolean) {
    clear();
    photo.value = { path, cropped, owner: session.token, fileId: '', uploading: false, error: '', state: 'draft' };
    void send();
  }

  // 保存响应可能晚于页面卸载。成功移交给衣物，失败且已退出才清理。
  async function commit(write: () => Promise<unknown>) {
    const item = photo.value;
    if (item) item.state = 'saving';
    try {
      await write();
      if (item) item.state = 'saved';
    } catch (error) {
      if (item) {
        item.state = 'draft';
        if (item !== photo.value) discard(item);
      }
      throw error;
    }
  }
  return { photo, stage, clear, send, commit };
}
