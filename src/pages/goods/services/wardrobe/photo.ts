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

export async function uploadPhoto(data: string, current: () => boolean) {
  const fields = { bizType: 'wardrobe_item_cover' };
  // #ifdef WEB
  // H5 的 uploadFile 可直接将 Data URL 转为带正确扩展名的 File。
  return uploadAttachment('/file/upload', data, fields);
  // #endif
  // #ifndef WEB
  const name = '/wardrobe-' + Date.now() + (data.startsWith('data:image/png') ? '.png' : '.jpg');
  // #ifdef MP-WEIXIN
  const path = uni.env.USER_DATA_PATH + name;
  // #endif
  // #ifdef APP
  const path = uni.env.CACHE_PATH + name;
  // #endif
  const fs = uni.getFileSystemManager();
  try {
    await new Promise<void>((resolve, reject) => fs.writeFile({
      filePath: path, data: uni.base64ToArrayBuffer(data.split(',')[1]),
      success: () => resolve(), fail: () => reject(Error('无法生成裁剪照片，请重试')),
    }));
    if (!current()) throw Error('页面已变化，请重新选择');
    return await uploadAttachment('/file/upload', path, fields);
  } finally {
    fs.unlink({ filePath: path, fail: () => {} });
  }
  // #endif
}
