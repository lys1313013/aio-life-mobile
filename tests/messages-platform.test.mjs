import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';
import { parse } from '@vue/compiler-sfc';

const require = createRequire(import.meta.url);
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess');
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js');
const read = name => readFile(new URL('../src/pages/messages/' + name, import.meta.url), 'utf8');
const { descriptor } = parse(await read('index.uvue'));
const service = await read('services/messages.ts');
const chat = await read('services/use-chat.ts');
const input = parse(await read('ChatInput.uvue')).descriptor;

function compile(platform, app) {
  const context = initScopedPreContext(platform, {}, app, true).preUVueContext;
  return {
    script: preprocess(descriptor.scriptSetup.content + '\n' + chat, context, { type: 'js' }),
    template: preprocess(descriptor.template.content + '\n' + input.template.content, context, { type: 'html' }),
    service: preprocess(service, context, { type: 'js' }),
  };
}

test('微信消息中心和管理页均不提供按用户 ID 新建消息的入口、弹窗和通知发送调用', () => {
  const wx = compile('mp-weixin');
  assert.doesNotMatch(wx.script + wx.template, /MessageComposer|发送通知|发送消息|接收用户 ID|modal = true/);
  assert.doesNotMatch(wx.service, /adminSendMessage|\/message\/admin\/send/);
  assert.match(wx.template, /按用户 ID 筛选/);
  assert.match(wx.template, /v-if="canReply" class="composer-row"/);
  assert.match(wx.script, /!systemConversation\.value && chatMessages\.value\.some\(item => item\.type === 1\)/);
  assert.match(wx.script, /!canReply\.value\) return/);
});

for (const [platform, app] of [['h5'], ['app', 'app-android'], ['app', 'app-ios']]) {
  test((app || platform) + ' 保留私信和管理员通知入口', () => {
    const client = compile(platform, app);
    assert.match(client.script, /import MessageComposer /);
    assert.match(client.template, /managing \? '发送通知' : '发送消息'/);
    assert.match(client.template, /<MessageComposer /);
    assert.match(client.service, /\/message\/admin\/send/);
  });
}
