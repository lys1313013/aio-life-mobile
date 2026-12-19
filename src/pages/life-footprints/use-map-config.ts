import { ref, watch } from 'vue';
import { onHide, onUnload } from '@dcloudio/uni-app';
import { session } from '../../services/session.ts';
import { getFootprintMapConfig } from './api.ts';
import type { MapConfig } from './model.ts';

// 地图配置只控制 H5 底图和地址服务，读取足迹、编辑已有记录不必等它返回。
export function useMapConfig() {
  const config = ref<MapConfig | null>(null);
  const loading = ref(false);
  const error = ref('');
  let revision = 0;

  function suspend() {
    revision++;
    loading.value = false;
  }
  function reset() {
    suspend();
    config.value = null;
    error.value = '';
  }
  onHide(suspend);
  onUnload(reset);
  watch(() => session.token, reset, { flush: 'sync' });

  async function load() {
    if (loading.value || !session.token) return;
    const current = ++revision;
    loading.value = true;
    error.value = '';
    try {
      const result = await getFootprintMapConfig();
      if (revision === current) config.value = result;
    } catch (failure) {
      if (revision === current) error.value = failure.message || '地图配置读取失败';
    } finally {
      if (revision === current) loading.value = false;
    }
  }
  return { config, loading, error, load, reset };
}
