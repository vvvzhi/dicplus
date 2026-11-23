import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  buildApkg,
  buildNotes,
  noteFromCard,
  inspectApkg,
  summarizeApkg,
  MODEL_FIELDS,
} from '../src/anki/apkg.js';

const load = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url), 'utf8'));
const entry = await load('../examples/bargain.entry.json');
const cardsDoc = await load('../examples/bargain.cards.json');

const NOW = new Date('2026-11-23T09:00:00Z');

test('note 字段数与模型字段数一致', () => {
  const notes = buildNotes(entry, cardsDoc);
  assert.equal(notes.length, 3);
  for (const n of notes) assert.equal(n.fields.length, MODEL_FIELDS.length);
});

test('主动回忆卡不显示词头（词头就是答案）', () => {
  const notes = buildNotes(entry, cardsDoc);
  const recall = notes.find((n) => n.type === 'recall');
  assert.equal(recall.fields[0], 'bargain', 'FrontWord 仍存词头，用于排序与查重');
  assert.equal(recall.fields[8], '', 'ShowWord 为空 → 模板不渲染词头');
  assert.equal(recall.fields[3], 'bargain');
});

test('搭配/产出卡显示词头与音标', () => {
  const notes = buildNotes(entry, cardsDoc);
  for (const n of notes.filter((x) => x.type !== 'recall')) {
    assert.equal(n.fields[0], 'bargain');
    assert.match(n.fields[1], /bɑː/);
    assert.equal(n.fields[8], '1', 'ShowWord=1 → 渲染词头');
  }
});

test('文字字段做了 HTML 转义', () => {
  const evil = structuredClone(cardsDoc);
  evil.cards[0].prompt = '<script>alert(1)</script> & "quoted"';
  const n = noteFromCard(entry, { ...evil.cards[0], sense_id: 's1' });
  assert.ok(n.fields[2].includes('&lt;script&gt;'));
  assert.ok(!n.fields[2].includes('<script>'));
  assert.ok(n.fields[2].includes('&amp;'));
});

test('干扰项渲染含 why_wrong', () => {
  const n = buildNotes(entry, cardsDoc)[0];
  assert.match(n.fields[5], /干扰项/);
  assert.match(n.fields[5], /discount/);
  assert.match(n.fields[5], /折扣/);
});

test('标签包含题型与 CEFR', () => {
  const tags = buildNotes(entry, cardsDoc).flatMap((n) => n.tags);
  assert.ok(tags.includes('DicPlus'));
  assert.ok(tags.includes('dp::recall'));
  assert.ok(tags.includes('dp::collocation'));
  assert.ok(tags.includes('dp::production'));
  assert.ok(tags.includes('dp::cefr-B1'));
});

test('guid 稳定：同输入两次生成一致', () => {
  const a = buildNotes(entry, cardsDoc).map((n) => n.guid);
  const b = buildNotes(entry, cardsDoc).map((n) => n.guid);
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, a.length, 'guid 不可重复');
});

test('buildApkg 产出合法 ZIP，内含 collection.anki2', async () => {
  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW });
  const { files, dbBytes } = inspectApkg(apkg);
  assert.deepEqual(files, ['collection.anki2']);
  // SQLite 文件头
  assert.equal(dbBytes.subarray(0, 15).toString('latin1'), 'SQLite format 3');
});

test('导出的库：schema、版本、条数正确', async () => {
  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW });
  const s = await summarizeApkg(apkg);

  for (const t of ['col', 'notes', 'cards', 'revlog', 'graves']) {
    assert.ok(s.tables.includes(t), `缺少表 ${t}`);
  }
  assert.equal(s.ver, 11, 'legacy schema 版本应为 11');
  assert.equal(s.noteCount, 3);
  assert.equal(s.cardCount, 3);
});

test('导出的库：牌组与模型可反序列化', async () => {
  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW, deckName: '测试牌组' });
  const s = await summarizeApkg(apkg);

  const decks = Object.values(s.decks);
  assert.equal(decks.length, 1);
  assert.equal(decks[0].name, '测试牌组');

  const models = Object.values(s.models);
  assert.equal(models.length, 1);
  assert.equal(models[0].flds.length, MODEL_FIELDS.length);
  assert.equal(models[0].tmpls.length, 1);
  assert.ok(models[0].css.includes('.dp-ans'));
  // req 必须指向一个真实存在的模板字段，否则 Anki 会拒绝
  assert.deepEqual(models[0].req[0].slice(0, 2), [0, 'any']);
});

test('导出的库：新卡进入学习队列且 due 唯一递增', async () => {
  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW });
  const s = await summarizeApkg(apkg);
  const dues = s.cards.map((c) => c.due);
  assert.deepEqual(dues, [1, 2, 3]);
  for (const c of s.cards) {
    assert.equal(c.type, 0, 'type=0 表示新卡');
    assert.equal(c.queue, 0, 'queue=0 表示新卡队列');
  }
});

test('导出的库：notes 与 cards 一一对应，tags 带前导/尾随空格', async () => {
  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW });
  const s = await summarizeApkg(apkg);
  assert.equal(s.notes.length, s.cards.length);
  for (const n of s.notes) {
    assert.ok(n.tags.startsWith(' ') && n.tags.endsWith(' '), 'Anki 要求 tags 前后有空格');
    assert.ok(n.flds.split('\x1f').length === MODEL_FIELDS.length);
    assert.ok(n.csum > 0, 'csum 必须非零');
  }
});

test('sfld 为词头，保证按字母排序', async () => {
  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW });
  const s = await summarizeApkg(apkg);
  for (const n of s.notes) assert.equal(n.sfld, 'bargain');

  // 模型声明的排序字段必须真的是 FrontWord，否则 sfld 会被 Anki 视为不一致
  const model = Object.values(s.models)[0];
  assert.equal(model.sortf, 0);
  assert.equal(model.flds[0].name, 'FrontWord');
});

test('空输入抛错', async () => {
  await assert.rejects(() => buildApkg([], { now: NOW }), /没有可导出的卡片/);
  await assert.rejects(() => buildApkg([{ entry, cards: { cards: [] } }], { now: NOW }), /没有可导出的卡片/);
});

test('多词条合并导出：重复词条去重，note 数不翻倍', async () => {
  const apkg = await buildApkg([
    { entry, cards: cardsDoc },
    { entry, cards: cardsDoc },
  ], { now: NOW });
  const s = await summarizeApkg(apkg);
  assert.equal(s.noteCount, 3, '重复词条应去重');
});
