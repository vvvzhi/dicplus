import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateEntry } from '../src/validate.js';
import { renderL1, renderL2, anchorOf } from '../src/render.js';
import { renderAnswer, memoryAnchor } from '../src/ui.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = async (p) => JSON.parse((await readFile(join(ROOT, p), 'utf8')).replace(/^\uFEFF/, ''));

const baseEntry = async () => load('examples/bargain.entry.json');

test('senses[].memory：schema 允许义项级 core_image', async () => {
  const e = await baseEntry();
  e.senses[0].memory = { core_image: '一只手里攥着刚找回来的零钱。' };
  const r = validateEntry(e);
  assert.equal(r.ok, true);
  assert.equal(r.errors.length, 0);
});

test('senses[].memory：义项记忆锚写了一半会警告', async () => {
  const e = await baseEntry();
  // bargain 有两个义项，只给第一个写
  assert.ok(e.senses.length > 1, '用例需要多义词');
  e.senses[0].memory = { core_image: '一只手里攥着刚找回来的零钱。' };
  const r = validateEntry(e);
  assert.ok(
    r.warnings.some((w) => /senses\[\]\.memory/.test(w.path) && /回退到词条级画面/.test(w.msg)),
    JSON.stringify(r.warnings.map((w) => w.path)),
  );
});

test('senses[].memory：全部义项都写则不警告', async () => {
  const e = await baseEntry();
  for (const [i, s] of e.senses.entries()) s.memory = { core_image: `义项画面${i + 1}` };
  const r = validateEntry(e);
  assert.equal(r.warnings.filter((w) => /senses\[\]\.memory/.test(w.path)).length, 0);
});

test('senses[].memory：一条都不写保持旧行为，不产生新 warning', async () => {
  const e = await baseEntry();
  const before = validateEntry(e).warnings.length;
  assert.equal(validateEntry(e).warnings.length, before);
  assert.equal(validateEntry(e).warnings.filter((w) => /senses\[/.test(w.path) && /memory/.test(w.path)).length, 0);
});

test('senses[].memory：义项画面超 25 字给警告', async () => {
  const e = await baseEntry();
  for (const s of e.senses) s.memory = { core_image: '一'.repeat(26) };
  const r = validateEntry(e);
  assert.ok(r.warnings.some((w) => /senses\[0\]\.memory\.core_image/.test(w.path)));
});

test('senses[].memory：义项级谐音必须标低可靠（error）', async () => {
  const e = await baseEntry();
  for (const s of e.senses) s.memory = { core_image: '短画面' };
  e.senses[0].memory.mnemonic = { text: '谐音联想', strategy: '谐音', reliability: '高' };
  const r = validateEntry(e);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((x) => /senses\[0\]\.memory\.mnemonic\.reliability/.test(x.path)));
});

test('senses[].memory：未知字段被 schema 拒绝', async () => {
  const e = await baseEntry();
  e.senses[0].memory = { core_image: '画面', color: 'red' };
  const r = validateEntry(e);
  assert.equal(r.ok, false);
});

test('render：L1 用首义项自己的画面', async () => {
  const e = await baseEntry();
  e.memory.core_image = '词条级画面';
  e.senses[0].memory = { core_image: '义项级画面' };
  assert.match(renderL1(e), /义项级画面/);
  assert.doesNotMatch(renderL1(e), /词条级画面/);
});

test('render：L1 在义项没写时回退词条级画面', async () => {
  const e = await baseEntry();
  e.memory.core_image = '词条级画面';
  assert.match(renderL1(e), /词条级画面/);
});

test('render：L2 只为写了自己画面的义项显示「画面」行', async () => {
  const e = await baseEntry();
  e.memory.core_image = '词条级画面';
  for (const s of e.senses) s.memory = { core_image: `${s.id} 的画面` };
  const l2 = renderL2(e);
  for (const s of e.senses) assert.ok(l2.includes(`${s.id} 的画面`), `${s.id} 的义项画面没渲染`);
});

test('render：L2 不重复展示词条级画面', async () => {
  const e = await baseEntry();
  e.memory.core_image = '词条级画面';
  const l2 = renderL2(e);
  assert.doesNotMatch(l2, /词条级画面/, '义项表里重复词条级画面没有信息量');
});

test('ui.memoryAnchor：义项优先，缺省回退词条级', async () => {
  const e = await baseEntry();
  e.memory.core_image = '词条级';
  assert.equal(memoryAnchor(e, e.senses[0]).core_image, '词条级');
  e.senses[0].memory = { core_image: '义项级' };
  assert.equal(memoryAnchor(e, e.senses[0]).core_image, '义项级');
  assert.equal(memoryAnchor(e, undefined).core_image, '词条级');
});

test('ui.renderAnswer：答案页展示当前义项的画面', async () => {
  const e = await baseEntry();
  e.memory.core_image = '词条级画面';
  e.senses[0].memory = { core_image: '义项一画面' };
  if (e.senses[1]) e.senses[1].memory = { core_image: '义项二画面' };

  const cards = await load('examples/bargain.cards.json');
  const card = cards.cards[0];
  const itemFor = (senseId) => ({
    entry: e,
    questionCard: card,
    type: 'recall',
    sense_id: senseId,
  });

  const a1 = renderAnswer(itemFor('s1'));
  assert.match(a1, /义项一画面/);
  if (e.senses[1]) {
    const a2 = renderAnswer(itemFor(e.senses[1].id));
    assert.match(a2, /义项二画面/);
    assert.doesNotMatch(a2, /义项一画面/);
  }
});

test('真实词条 match：两个义项各自有画面', async () => {
  const e = await load('data/entries/match.entry.json');
  assert.equal(e.senses.length, 2);
  for (const s of e.senses) {
    assert.ok(s.memory?.core_image?.trim(), `${s.id} 缺义项画面`);
  }
  assert.notEqual(e.senses[0].memory.core_image, e.senses[1].memory.core_image);
  assert.equal(validateEntry(e).warnings.filter((w) => /senses\[\]\.memory/.test(w.path)).length, 0);
});
