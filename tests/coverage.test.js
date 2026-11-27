import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { coverageOf, coverageReport, worstSenses, CARD_TYPES } from '../src/coverage.js';

/** 造一个最简词条 */
const entry = (headword, senseIds) => ({
  headword,
  senses: senseIds.map((id) => ({ id })),
});

/** 造一份题库：cards 是 [senseId|null, type] 的列表，null 表示用默认义项 */
const cards = (headword, list, defaultSense = undefined) => ({
  headword,
  ...(defaultSense ? { sense_id: defaultSense } : {}),
  cards: list.map(([sense, type]) => ({ type, ...(sense ? { sense_id: sense } : {}) })),
});

test('coverageOf：三态齐全的义项 missing 为空', () => {
  const r = coverageOf(
    entry('must', ['s1']),
    cards('must', [
      ['s1', 'recall'],
      ['s1', 'collocation'],
      ['s1', 'production'],
    ]),
  );
  assert.deepEqual(r.senses[0].missing, []);
  assert.equal(r.complete, 1);
  assert.equal(r.total, 1);
});

test('coverageOf：缺的题型按固定顺序列出', () => {
  const r = coverageOf(entry('break', ['s2']), cards('break', [['s2', 'recall']]));
  assert.deepEqual(r.senses[0].types, ['recall']);
  assert.deepEqual(r.senses[0].missing, ['collocation', 'production']);
});

test('coverageOf：题库缺失时视为全部未覆盖', () => {
  const r = coverageOf(entry('run', ['s1', 's2']), undefined);
  assert.equal(r.total, 2);
  assert.equal(r.complete, 0);
  for (const s of r.senses) assert.deepEqual(s.missing, CARD_TYPES);
});

test('coverageOf：卡片可继承题库默认 sense_id', () => {
  const r = coverageOf(
    entry('if', ['s1']),
    cards('if', [[null, 'recall'], [null, 'production']], 's1'),
  );
  assert.deepEqual(r.senses[0].types, ['recall', 'production']);
  assert.deepEqual(r.senses[0].missing, ['collocation']);
});

test('coverageOf：没有 sense_id 也没有默认值的卡不计入任何义项', () => {
  const r = coverageOf(entry('if', ['s1']), cards('if', [[null, 'recall']]));
  assert.deepEqual(r.senses[0].types, []);
});

test('coverageOf：重复题型只算一次', () => {
  const r = coverageOf(
    entry('few', ['s1']),
    cards('few', [['s1', 'recall'], ['s1', 'recall']]),
  );
  assert.deepEqual(r.senses[0].types, ['recall']);
});

test('coverageReport：按题型汇总的总数正确', () => {
  const report = coverageReport(
    [entry('a', ['s1', 's2']), entry('b', ['s1'])],
    new Map([
      ['a', cards('a', [['s1', 'recall'], ['s1', 'collocation'], ['s2', 'recall']])],
      ['b', cards('b', [['s1', 'recall']])],
    ]),
  );
  assert.equal(report.totalSenses, 3);
  assert.deepEqual(report.byType.recall, { have: 3, total: 3 });
  assert.deepEqual(report.byType.collocation, { have: 1, total: 3 });
  assert.deepEqual(report.byType.production, { have: 0, total: 3 });
  assert.equal(report.completeSenses, 0);
});

test('worstSenses：缺得多的排前面，同数按词头排序', () => {
  const report = coverageReport(
    [entry('zeta', ['s1']), entry('alpha', ['s1'])],
    new Map([
      ['zeta', cards('zeta', [['s1', 'recall']])],
      ['alpha', cards('alpha', [['s1', 'recall'], ['s1', 'collocation']])],
    ]),
  );
  const rows = worstSenses(report);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].headword, 'zeta');
  assert.equal(rows[0].count, 2);
  assert.equal(rows[1].headword, 'alpha');
});

test('worstSenses：limit 生效', () => {
  const report = coverageReport(
    [entry('a', ['s1']), entry('b', ['s1'])],
    new Map([['a', cards('a', [])], ['b', cards('b', [])]]),
  );
  assert.equal(worstSenses(report, { limit: 1 }).length, 1);
});

test('worstSenses：齐全的义项不出现', () => {
  const report = coverageReport(
    [entry('a', ['s1'])],
    new Map([
      ['a', cards('a', [['s1', 'recall'], ['s1', 'collocation'], ['s1', 'production']])],
    ]),
  );
  assert.deepEqual(worstSenses(report), []);
});

test('真实数据：三种题型各 100% 覆盖，且没有缺口', async () => {
  // 这一轮把缺口补到零之后，门槛从「recall 必须满覆盖」抬到三态全满：
  // 再加词条却不加卡，测试会直接失败，不必等 coverage 报告凭空回落。
  const dir = 'data/cardsets';
  const files = (await import('node:fs')).readdirSync(dir).filter((f) => f.endsWith('.cards.json'));
  const entries = [];
  const sets = new Map();
  for (const f of files) {
    const set = JSON.parse(await readFile(`${dir}/${f}`, 'utf8'));
    sets.set(set.headword, set);
    const ep = `data/entries/${set.headword}.entry.json`;
    entries.push(JSON.parse(await readFile(ep, 'utf8')));
  }

  const report = coverageReport(entries, sets);
  for (const type of ['recall', 'collocation', 'production']) {
    assert.equal(
      report.byType[type].have,
      report.byType[type].total,
      `${type} 未满覆盖：${report.byType[type].have}/${report.byType[type].total}`,
    );
  }
  assert.equal(report.totalSenses, report.byType.recall.total);
  assert.equal(report.completeSenses, report.totalSenses, '仍有义项三态不齐');
  assert.deepEqual(worstSenses(report), [], '仍有缺口义项');
});

test('真实数据：每条缺口都能定位到存在的词条', async () => {
  const dir = 'data/cardsets';
  const fs = await import('node:fs');
  const entries = [];
  const sets = new Map();
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.cards.json'))) {
    const set = JSON.parse(await readFile(`${dir}/${f}`, 'utf8'));
    sets.set(set.headword, set);
    entries.push(JSON.parse(await readFile(`data/entries/${set.headword}.entry.json`, 'utf8')));
  }
  const rows = worstSenses(coverageReport(entries, sets));
  const byWord = new Map(entries.map((e) => [e.headword, e]));
  for (const r of rows) {
    const e = byWord.get(r.headword);
    assert.ok(e, `缺口里的 ${r.headword} 必须有词条`);
    assert.ok(e.senses.some((s) => s.id === r.sense), `${r.headword}/${r.sense} 必须是真实义项`);
  }
});
