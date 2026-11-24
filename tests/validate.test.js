import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateEntry, expectedSeed, checkContrastSymmetry } from '../src/validate.js';
import { createCard, review } from '../src/fsrs.js';

const load = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url), 'utf8'));

const base = async () => structuredClone(await load('../examples/bargain.entry.json'));

test('示例词条通过校验，且无 error', async () => {
  const r = validateEntry(await base());
  assert.equal(r.ok, true, JSON.stringify(r.errors, null, 2));
});

test('缺少必填字段会报错', async () => {
  const e = await base();
  delete e.memory;
  const r = validateEntry(e);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((x) => x.path === 'memory'));
});

test('词头为空报错', async () => {
  const e = await base();
  e.headword = '  ';
  assert.equal(validateEntry(e).ok, false);
});

test('循环释义给警告', async () => {
  const e = await base();
  e.senses[0].definition_en = 'a bargain is something you bargain for';
  const r = validateEntry(e);
  assert.ok(r.warnings.some((w) => w.path.endsWith('definition_en') && /循环释义/.test(w.msg)));
});

test('屈折变化也算循环释义（bargained → bargain）', async () => {
  const e = await base();
  e.senses[0].definition_en = 'something people bargained over for a long time';
  const r = validateEntry(e);
  assert.ok(r.warnings.some((w) => /循环释义/.test(w.msg)));
});

test('原型义不在首位 → 阻断', async () => {
  const e = await base();
  e.senses[0].is_prototype = false;
  e.senses[1].is_prototype = true;
  const r = validateEntry(e);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((x) => /原型义必须排在首位/.test(x.msg)));
});

test('两个原型义 → 阻断', async () => {
  const e = await base();
  e.senses[1].is_prototype = true;
  const r = validateEntry(e);
  assert.ok(r.errors.some((x) => /只能有一个 is_prototype/.test(x.msg)));
});

test('谐音必须标低可靠', async () => {
  const e = await base();
  e.memory.mnemonic = { text: '巴格因——巴不得把价格因下来', strategy: '谐音', reliability: '高' };
  const r = validateEntry(e);
  assert.ok(r.errors.some((x) => /谐音策略必须标为「低」/.test(x.msg)));
});

test('空泛例句给警告', async () => {
  const e = await base();
  e.senses[0].examples[0] = { en: 'This is a bargain.', zh: '这是个便宜货。' };
  const r = validateEntry(e);
  assert.ok(r.warnings.some((w) => /空泛/.test(w.msg)));
});

test('未翻译的中文译文 → 阻断', async () => {
  const e = await base();
  e.senses[0].examples[0].zh = 'a real bargain';
  const r = validateEntry(e);
  assert.ok(r.errors.some((x) => /不含汉字/.test(x.msg)));
});

test('词块少于 2 条 → 阻断', async () => {
  const e = await base();
  e.senses[0].chunks = ['a real bargain'];
  assert.equal(validateEntry(e).ok, false);
});

test('难度越界 → 阻断', async () => {
  const e = await base();
  e.memory.difficulty.frequency = 7;
  assert.equal(validateEntry(e).ok, false);
});

test('缺少中文负迁移 → 警告而非阻断', async () => {
  const e = await base();
  for (const c of e.memory.contrast) delete c.l1_interference;
  const r = validateEntry(e);
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => /l1_interference/.test(w.msg)));
});

// ---------------------------------------------------------------- 多义词的易错提示必须分义项

test('多义词的负迁移提示一条都没标 sense_id → 警告', async () => {
  // bargain 有 3 个义项、5 条 contrast 全都指向某个具体义项时才算合格。
  // 一条都不标时，答案页会把第一条挂到 s1/s2/s3 三个义项上。
  const e = await base();
  for (const c of e.memory.contrast) delete c.sense_id;
  const r = validateEntry(e);
  assert.equal(r.ok, true, '不该阻断，只是提示');
  assert.ok(
    r.warnings.some((w) => /一条都没标 sense_id/.test(w.msg)),
    JSON.stringify(r.warnings),
  );
});

test('只有形态/拼写类通用条目、义项无专属提示 → 警告', async () => {
  const e = await base();
  // 模拟 break 的现状：s1 有专属提示，s2/s3 只剩「broken / broke」这种对全词都成立的通用条目
  e.memory.contrast = [
    { with: 'discount', sense_id: 's1', distinction: 'd', l1_interference: '*错* → 对' },
    { with: 'bargains', distinction: '复数形式', l1_interference: '*two bargain* → two bargains' },
  ];
  const r = validateEntry(e);
  assert.ok(
    r.warnings.some((w) => /没有专属的负迁移提示/.test(w.msg) && /s2/.test(w.msg)),
    JSON.stringify(r.warnings),
  );
});

test('每个义项都有专属提示 → 不提示', async () => {
  const e = await base();
  e.memory.contrast = [
    { with: 'discount', sense_id: 's1', distinction: 'd', l1_interference: '*错1* → 对1' },
    { with: 'haggle', sense_id: 's2', distinction: 'd', l1_interference: '*错2* → 对2' },
    { with: 'deal', sense_id: 's3', distinction: 'd', l1_interference: '*错3* → 对3' },
  ];
  const r = validateEntry(e);
  assert.ok(!r.warnings.some((w) => /sense_id|专属的负迁移/.test(w.msg)), JSON.stringify(r.warnings));
});

test('单义词不要求标 sense_id', async () => {
  const e = await base();
  e.senses = [e.senses[0]];
  e.memory.contrast = [{ with: 'discount', distinction: 'd', l1_interference: '*错* → 对' }];
  const r = validateEntry(e);
  assert.ok(!r.warnings.some((w) => /sense_id/.test(w.msg)), JSON.stringify(r.warnings));
});

test('真实数据：每个多义词的每个义项都有专属负迁移提示', async () => {
  // 这条防的是「机制写了但数据没落实」：src/ui.js 的义项过滤早就实现了，
  // 但 50 词里曾有 19 个多义词一条 sense_id 都没标，63 张 recall 卡显示同一条错误。
  const fs = await import('node:fs');
  const dir = new URL('../data/entries/', import.meta.url);
  const bad = [];
  for (const f of fs.readdirSync(dir)) {
    const e = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
    if ((e.senses ?? []).length < 2) continue;
    const tagged = new Set(
      (e.memory?.contrast ?? []).filter((c) => c.sense_id && c.l1_interference).map((c) => c.sense_id),
    );
    for (const s of e.senses) {
      if (!tagged.has(s.id)) bad.push(`${e.headword}/${s.id}`);
    }
  }
  assert.deepEqual(bad, [], `这些义项在答案页拿不到专属易错提示：${bad.join('、')}`);
});

test('srs_seed 与 difficulty 严重偏离 → 警告', async () => {
  const e = await base();
  e.memory.srs_seed.initial_stability = 30;
  e.memory.srs_seed.initial_difficulty = 9;
  const r = validateEntry(e);
  assert.ok(r.warnings.some((w) => /偏离较大/.test(w.msg)));
});

test('expectedSeed 公式与示例一致', async () => {
  const e = await base();
  const expected = expectedSeed(e.memory.difficulty);
  assert.ok(Math.abs(expected.initial_stability - 1.98) < 0.05);
  assert.ok(Math.abs(expected.initial_difficulty - 3.4) < 0.05);
});

test('示例词条的 srs_seed 可直接建卡并复习', async () => {
  const e = await base();
  const card = createCard(e.memory.srs_seed, new Date('2026-11-23T09:00:00Z'));
  const { card: next, outcome } = review(card, 3, { now: new Date('2026-11-23T09:00:00Z') });
  assert.equal(outcome.grade, 3);
  assert.ok(next.stability > 0);
  assert.ok(next.due > new Date('2026-11-23T09:00:00Z'));
});

test('非法语域 → 阻断', async () => {
  const e = await base();
  e.senses[0].register = ['网络流行语'];
  assert.equal(validateEntry(e).ok, false);
});

// ---------------------------------------------------------------- 辨析对称性

const mkContrast = (withWords) => withWords.map((w) => ({ with: w, distinction: '不同', l1_interference: '*错* → 对' }));
const mkEntry = (headword, withWords) => ({
  headword,
  senses: [{ id: 's1' }],
  memory: { contrast: mkContrast(withWords) },
});

test('对称性：互指的两条词条通过', () => {
  const r = checkContrastSymmetry([
    mkEntry('bargain', ['deal']),
    mkEntry('deal', ['bargain']),
  ]);
  assert.equal(r.warnings.length, 0);
});

test('对称性：单向引用 → 警告，并指出缺的是哪一方', () => {
  const r = checkContrastSymmetry([
    mkEntry('bargain', ['deal']),
    mkEntry('deal', ['solve']),
  ]);
  assert.equal(r.warnings.length, 1);
  assert.equal(r.warnings[0].path, 'deal.memory.contrast');
  assert.match(r.warnings[0].msg, /bargain/);
  assert.match(r.warnings[0].msg, /deal/);
});

test('对称性：对方词条不存在时不报（允许单独写一个词）', () => {
  const r = checkContrastSymmetry([mkEntry('bargain', ['deal', 'sale'])]);
  assert.equal(r.warnings.length, 0, 'deal/sale 还没建档，不该逼着写');
});

test('对称性：忽略大小写与首尾空格', () => {
  const r = checkContrastSymmetry([
    mkEntry('Bargain ', ['Deal']),
    mkEntry('deal', [' bargain']),
  ]);
  assert.equal(r.warnings.length, 0);
});

test('对称性：自指不报', () => {
  const r = checkContrastSymmetry([mkEntry('deal', ['deal'])]);
  assert.equal(r.warnings.length, 0);
});

test('对称性：真实数据 6 对全通', async () => {
  const words = ['bargain', 'deal', 'discount', 'sale'];
  const entries = await Promise.all(words.map((w) => load(`../data/entries/${w}.entry.json`)));
  const r = checkContrastSymmetry(entries);

  assert.deepEqual(r.warnings, [], '近义组 4 词的 6 对必须双向对称');

  // 逐对确认
  for (let i = 0; i < words.length; i++) {
    for (let j = i + 1; j < words.length; j++) {
      const a = entries[i];
      const b = entries[j];
      assert.ok(
        a.memory.contrast.some((c) => c.with === b.headword),
        `${a.headword} 的辨析缺 ${b.headword}`,
      );
      assert.ok(
        b.memory.contrast.some((c) => c.with === a.headword),
        `${b.headword} 的辨析缺 ${a.headword}`,
      );
    }
  }
});

// ---------------- 语域标注

/** 把首个义项的语域与 note 换成指定值 */
const withRegister = async (register, note) => {
  const e = await base();
  e.senses[0].register = register;
  if (note === undefined) delete e.senses[0].note;
  else e.senses[0].note = note;
  return e;
};

test('语域：标「禁忌」但 note 不谈场合 → 警告', async () => {
  const r = validateEntry(await withRegister(['口语', '禁忌'], '语气比 shit 轻一些，用法很灵活。'));
  assert.ok(
    r.warnings.some((w) => w.path.endsWith('note') && /可用场合/.test(w.msg)),
    JSON.stringify(r.warnings),
  );
});

test('语域：标「俚」且 note 交代场合 → 不警告', async () => {
  const r = validateEntry(await withRegister(['口语', '俚'], '口语词，正式报告里改用 make a mistake。'));
  assert.ok(!r.warnings.some((w) => /可用场合/.test(w.msg)), JSON.stringify(r.warnings));
});

test('语域：中性/术语不触发该规则', async () => {
  const r = validateEntry(await withRegister(['中性', '术语'], '随便写点什么。'));
  assert.ok(!r.warnings.some((w) => /可用场合/.test(w.msg)));
});

test('语域：真实俚/禁忌词条必须都已交代场合', async () => {
  const words = ['broke', 'damn', 'screw up', 'bloody'];
  const entries = await Promise.all(words.map((w) => load(`../data/entries/${w}.entry.json`)));
  for (const e of entries) {
    const r = validateEntry(e);
    assert.ok(
      !r.warnings.some((w) => /可用场合/.test(w.msg)),
      `${e.headword} 的俚/禁忌义项未交代使用场合`,
    );
  }
});
