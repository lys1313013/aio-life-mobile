import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';
const source = await readFile(new URL('../src/pages/relationship/services/relationship-layout.ts', import.meta.url), 'utf8');
const { code } = await transform(source, { loader: 'ts', format: 'esm' });
const { isOneWayType, relationDirection, isBidirectional } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

test('固定单向类型在详情、保存和图谱中方向一致，其余类型可选', () => {
  for (const relationType of ['父母', '父亲', '母亲', '子女', '老师', '学生', 'mentor', '暗恋']) {
    assert.equal(isOneWayType(relationType), true);
    for (const direction of [undefined, '双向', '单向']) {
      assert.equal(relationDirection(relationType, direction), '单向');
      assert.equal(isBidirectional({ relationType, direction }), false);
    }
  }
  assert.equal(isOneWayType('朋友'), false);
  assert.equal(relationDirection('朋友', undefined), '双向');
  assert.equal(relationDirection('同学', '单向'), '单向');
  assert.equal(isBidirectional({ relationType: '同学', direction: '双向' }), true);
});
