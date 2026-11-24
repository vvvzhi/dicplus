import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  loadEntries,
  loadCardSets,
  loadState,
  saveState,
  joinDeck,
  cardKey,
} from '../src/deck.js';
import { buildMessages, extractJson, ROLES } from '../src/generate.js';
import { createCard } from '../src/fsrs.js';

test('deck：目录不存在时返回空集合', async () => {
  const missing = join(tmpdir(), 'definitely-missing-dir-xyz');
  assert.deepEqual(await loadEntries(missing), []);
  assert.equal((await loadCardSets(missing)).size, 0);
  assert.equal((await loadState(missing)).size, 0);
});

test('deck：状态按卡保存后可读回', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-'));
  try {
    const key = cardKey('bargain', 's1', 'recall');
    const card = createCard({ initial_stability: 2, initial_difficulty: 5 });
    const file = await saveState(dir, key, card, { headword: 'bargain' });
    assert.match(file, /bargain__s1__recall\.json$/);

    const map = await loadState(dir);
    assert.equal(map.size, 1);
    assert.equal(map.get(key).stability, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('loadCardSets：只认带 cards 的文件，词条不会覆盖同名词库', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-deck-'));
  try {
    const { writeFile } = await import('node:fs/promises');
    // 同一目录下同时放词条与题库（用户很可能这么做）
    await writeFile(
      join(dir, 'bargain.entry.json'),
      JSON.stringify({ headword: 'bargain', senses: [{ id: 's1' }] }),
      'utf8',
    );
    await writeFile(
      join(dir, 'bargain.cards.json'),
      JSON.stringify({ headword: 'bargain', sense_id: 's1', cards: [{ type: 'recall' }] }),
      'utf8',
    );

    const sets = await loadCardSets(dir);
    assert.equal(sets.size, 1);
    assert.ok(Array.isArray(sets.get('bargain').cards), '取到的必须是题库而非词条');
    assert.equal(sets.get('bargain').cards.length, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('joinDeck：词条 × 题库展开成题目卡，各自取状态', () => {
  const entries = [{ headword: 'bargain', senses: [{ id: 's1' }] }];
  const cardSets = new Map([
    [
      'bargain',
      { headword: 'bargain', sense_id: 's1', cards: [{ type: 'recall' }, { type: 'collocation' }] },
    ],
  ]);
  const state = new Map([[cardKey('bargain', 's1', 'recall'), { stability: 1 }]]);

  const items = joinDeck(entries, cardSets, state);
  assert.equal(items.length, 2);
  assert.equal(items[0].key, 'bargain::s1::recall');
  assert.equal(items[0].card.stability, 1);
  assert.equal(items[1].key, 'bargain::s1::collocation');
  assert.equal(items[1].card, null);
  assert.equal(items[1].sense_id, 's1', '应回落到题库默认义项');
});

test('joinDeck：无题库的词条被跳过', () => {
  const items = joinDeck([{ headword: 'orphan', senses: [{ id: 's1' }] }], new Map(), new Map());
  assert.equal(items.length, 0);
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
