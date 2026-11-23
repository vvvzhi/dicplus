import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderL1, renderL2, renderL3, renderCard } from '../src/render.js';

const entry = JSON.parse(
  await readFile(new URL('../examples/bargain.entry.json', import.meta.url), 'utf8'),
);

test('L1 只含首屏要素，不泄露 L2/L3 内容', () => {
  const out = renderL1(entry);
  assert.match(out, /## bargain/);
  assert.match(out, /ˈbɑː\.ɡɪn/);
  assert.match(out, /买得比原价便宜的东西/);
  assert.ok(!out.includes('下义'), 'L1 不应包含语义网络表');
  assert.ok(!out.includes('中国学习者误用'), 'L1 不应包含辨析表');
});

test('L1 新信息块 ≤7（认知负荷）', () => {
  const out = renderL1(entry);
  const blocks = out.split(/\n\n+/).filter(Boolean);
  assert.ok(blocks.length <= 7, `L1 有 ${blocks.length} 个信息块`);
});

test('L2 渲染全部义项与语义网络', () => {
  const out = renderL2(entry);
  for (const s of entry.senses) {
    assert.ok(out.includes(s.definition_zh), `缺少义项 ${s.id}`);
    assert.ok(out.includes(s.pos));
  }
  assert.match(out, /### 语义网络/);
  assert.match(out, /近义/);
});

test('L2 表格转义竖线，不会破坏 Markdown', () => {
  const e = structuredClone(entry);
  e.memory.network.synonyms = ['a|b'];
  const out = renderL2(e);
  assert.ok(out.includes('a\\|b'));
});

test('L3 渲染锚点、辨析、难度与来源', () => {
  const out = renderL3(entry);
  assert.match(out, /构词分析/);
  assert.match(out, /中国学习者误用/);
  assert.match(out, /难度/);
  assert.match(out, /S₀=1\.98d/);
  assert.match(out, /待核/);
});

test('renderCard 三层齐全且顺序正确', () => {
  const out = renderCard(entry);
  const iL2 = out.indexOf('### 义项');
  const iL3 = out.indexOf('### 记忆深挖');
  assert.ok(out.indexOf('## bargain') < iL2 && iL2 < iL3);
  assert.match(out, /---/);
});

test('空词条不抛错', () => {
  assert.doesNotThrow(() => renderCard({}));
});
