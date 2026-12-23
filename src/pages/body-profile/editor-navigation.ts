import { pushPage } from '../../services/page-push.ts'
import { session } from '../../services/session.ts';
import type { BodyProfile } from './model.ts';

const editorUrl = '/pages/body-profile/edit';
export const bodyProfileUrl = '/pages/body-profile/index';

type EditorSource = {
  token: string;
  key: string;
  profile: BodyProfile;
  acceptProfile: (profile: BodyProfile) => void;
};

// 只跨本次页面跳转交接当前数据，避免把身体数据写入 URL 或本地存储。
let pending: EditorSource | null = null;

export function openBodyEditor(
  key: string,
  profile: BodyProfile,
  acceptProfile: (profile: BodyProfile) => void,
  onFailure: () => void,
) {
  const token = session.token;
  const source: EditorSource = {
    token,
    key,
    profile: { ...profile },
    acceptProfile(data) { if (session.token === token) acceptProfile(data); },
  };
  const started = pushPage({
    prepare: () => { pending = source; },
    url: editorUrl + '?field=' + encodeURIComponent(key),
    fail: () => {
      if (pending === source) pending = null;
      onFailure();
      uni.showToast({ title: '无法打开编辑页，请重试', icon: 'none' });
    },
  });
  if (!started) onFailure();
}

export function takeBodyEditorSource(key: string) {
  const source = pending;
  pending = null;
  return source?.token === session.token && source.key === key ? source : null;
}
