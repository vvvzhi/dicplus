import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEntries, loadCards, saveCard, joinDeck } from '../src/deck.js';
import { buildMessages, extractJson, ROLES } from '../src/generate.js';
import { createCard } from '../src/fsrs.js';

test('deck：目录不存在时返回空集合', async () => {
  assert.deepEqual(await loadEntries(join(tmpdir(), 'definitely-missing-dir-xyz')), []);
  assert.equal((await loadCards(join(tmpdir(), 'definitely-missing-dir-xyz'))).size, 0);
});

test('deck：保存后可读回', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-'));
  try {
    const card = createCard({ initial_stability: 2, initial_difficulty: 5 });
    const file = await saveCard(dir, 'bargain', card);
    assert.match(file, /bargain\.json$/);

    const map = await loadCards(dir);
    assert.equal(map.size, 1);
    assert.equal(map.get('bargain').stability, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('joinDeck：无卡时填 null', () => {
  const out = joinDeck([{ headword: 'a' }, { headword: 'b' }], new Map([['a', { stability: 1 }]]));
  assert.equal(out[0].card.stability, 1);
  assert.equal(out[1].card, null);
});

test('buildMessages：system 含主提示词与对应子提示词', async () => {
  const msgs = await buildMessages('entry', { word: 'bargain' });
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0].role, 'system');
  assert.match(msgs[0].content, /词典编纂学/);
  assert.match(msgs[0].content, /词条生成器/);
  assert.ok(!msgs[0].content.includes('近义辨析专家'), '不应混入其它角色的子提示词');
});

test('buildMessages：entry 角色附带 schema，user 含输入', async () => {
  const msgs = await buildMessages('entry', { word: 'bargain', target_cefr: 'B1' });
  assert.match(msgs[1].content, /"word": "bargain"/);
  assert.match(msgs[1].content, /entry\.schema\.json|"\$schema"/);
});

test('buildMessages：cards 角色不附带 schema', async () => {
  const msgs = await buildMessages('cards', { headword: 'bargain' });
  assert.ok(!msgs[1].content.includes('$schema'));
});

test('buildMessages：未知角色抛错', async () => {
  await assert.rejects(() => buildMessages('nope', {}), /未知角色/);
});

test('ROLES 覆盖四个子提示词', () => {
  assert.deepEqual(Object.keys(ROLES).sort(), ['cards', 'contrast', 'entry', 'review']);
});

test('extractJson：容忍代码围栏与噪声', () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('好的：\n{"a":{"b":2}}\n以上。'), { a: { b: 2 } });
});

test('extractJson：无 JSON 时抛错', () => {
  assert.throws(() => extractJson('完全没有内容'), /找不到 JSON/);
});
