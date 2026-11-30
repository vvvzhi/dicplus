import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { vetoes, checklist, accept, summarize, passes } from '../src/core/acceptance.js';
import { validateEntry } from '../src/validate.js';
import { evaluateList } from '../tools/sample.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = async (p) => JSON.parse((await readFile(join(ROOT, p), 'utf8')).replace(/^\uFEFF/, ''));

const baseEntry = async () => load('examples/bargain.entry.json');

test('acceptance：健康词条通过，无否决', async () => {
  const r = accept(await baseEntry());
  assert.equal(r.ok, true);
  assert.deepEqual(r.veto, []);
  assert.equal(r.errors, 0);
});

test('acceptance：循环释义判否决', async () => {
  const e = await baseEntry();
  e.senses[0].definition_en = 'a bargain you get at a good price';
  const r = accept(e);
  assert.equal(r.ok, false);
  assert.ok(r.veto.some((v) => v.kind === '循环释义'));
});

test('acceptance：等义词无 note 判否决（假对等）', async () => {
  const e = await baseEntry();
  e.senses[0].translation_type = '等义词';
  delete e.senses[0].note;
  const r = accept(e);
  assert.ok(r.veto.some((v) => v.kind === '假对等'));
});

test('acceptance：词源理据无来源判否决（伪数据）', async () => {
  const e = await baseEntry();
  e.memory.mnemonic = { text: '来自古英语', strategy: '词源理据', reliability: '高' };
  e.meta.sources = [];
  const r = accept(e);
  assert.ok(r.veto.some((v) => v.kind === '伪数据'));
});

test('acceptance：结构错误进 errors 而不是否决', async () => {
  const e = await baseEntry();
  delete e.semantic_field;
  const r = accept(e);
  assert.ok(r.errors > 0);
  assert.deepEqual(r.veto, [], '结构问题不是验收否决，两者不能混为一谈');
});

test('acceptance：L1 首屏块数与 validateEntry 同口径', async () => {
  const e = await baseEntry();
  const r = accept(e);
  const expected = [
    e.headword,
    e.phonetics?.brE,
    e.senses?.[0]?.definition_zh,
    e.senses?.[0]?.examples?.[0]?.en,
    e.senses?.[0]?.chunks?.[0],
    e.memory?.core_image,
  ].filter((v) => typeof v === 'string' && v.trim()).length;
  assert.equal(r.l1Blocks, expected);
  assert.equal(r.l1Over, expected > 7);
});

test('acceptance：checklist 读取 validateEntry 的 warning 语义', async () => {
  const e = await baseEntry();
  e.memory.srs_seed.initial_stability = 30;
  e.memory.srs_seed.initial_difficulty = 9;
  const result = validateEntry(e);
  const c = checklist(e, result);
  assert.equal(c.seedDrift, true);
});

test('acceptance：summarize 汇总否决/错误/提示', async () => {
  const good = accept(await baseEntry());
  const bad = await baseEntry();
  bad.senses[0].definition_en = 'a bargain again';
  const s = summarize([good, accept(bad)]);
  assert.equal(s.veto, 1);
  assert.equal(s.failed, 1);
  assert.equal(passes([good]), true);
  assert.equal(passes([good, accept(bad)]), false);
});

test('acceptance 与 sample.evaluateList 判定一致（同一套规则）', async () => {
  const base = await baseEntry();
  const words = ['bargain', 'deal', 'discount'];
  const list = { path: 'tools/fake.json', words: words.map((w) => ({ word: w, dimension: 'd', note: 'n' })) };
  const entries = words.map((w) => ({
    file: `${w}.entry.json`,
    doc: { ...structuredClone(base), headword: w },
  }));

  const report = evaluateList({ list, entries });
  assert.equal(report.written, 3);
  assert.equal(report.veto, 0);
  assert.equal(report.errors, 0);

  for (const d of report.details) {
    const single = accept(entries.find((e) => e.doc.headword === d.word).doc);
    assert.equal(d.ok, single.ok);
    assert.equal(d.l1Blocks, single.l1Blocks);
    assert.deepEqual(d.veto, single.veto);
  }
});
