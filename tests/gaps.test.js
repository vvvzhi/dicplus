import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanGaps, suggestNext } from '../src/core/gaps.js';
import { loadCorpus, readJsonDir, stripBom, cardSetOf } from '../src/core/corpus.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function run(script, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(ROOT, script), ...args], { cwd: ROOT });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, out }));
  });
}

const entry = (headword, opts = {}) => ({
  headword,
  senses: [{ id: 's1', definition_en: 'a thing', definition_zh: '一个东西' }],
  memory: {
    contrast: opts.contrast ?? [],
    network: opts.network ?? {},
  },
  meta: { sources: opts.sources ?? [] },
});

// ---------------------------------------------------------------- corpus

test('corpus：剥 BOM、按文件名排序、跳过非词条', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-corpus-'));
  try {
    await writeFile(join(dir, 'b.entry.json'), '\uFEFF' + JSON.stringify(entry('bee')), 'utf8');
    await writeFile(join(dir, 'a.entry.json'), JSON.stringify(entry('ant')), 'utf8');
    await writeFile(join(dir, 'junk.json'), JSON.stringify({ hello: 1 }), 'utf8');
    const docs = await readJsonDir(dir);
    assert.deepEqual(docs.map((d) => d.file), ['a.entry.json', 'b.entry.json', 'junk.json']);
    assert.equal(docs[1].doc.headword, 'bee', 'BOM 应被剥掉');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('corpus：缺目录返回空数组而不是抛错', async () => {
  assert.deepEqual(await readJsonDir(join(tmpdir(), 'definitely-no-such-dir-xyz')), []);
});

test('corpus：坏 JSON 的报错带文件名', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-corpus-'));
  try {
    await writeFile(join(dir, 'broken.json'), '{ not json', 'utf8');
    await assert.rejects(() => readJsonDir(dir), /broken\.json/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('corpus：stripBom 只剥开头那一个', () => {
  assert.equal(stripBom('\uFEFFabc'), 'abc');
  assert.equal(stripBom('abc'), 'abc');
  assert.equal(stripBom('\uFEFF\uFEFFabc'), '\uFEFFabc');
});

test('corpus：loadCorpus 建立索引与统计', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-corpus-'));
  try {
    const eDir = join(dir, 'entries');
    const cDir = join(dir, 'cards');
    await mkdir(eDir, { recursive: true });
    await mkdir(cDir, { recursive: true });
    await writeFile(
      join(eDir, 'a.entry.json'),
      JSON.stringify({ ...entry('ant'), senses: [{ id: 's1' }, { id: 's2' }] }),
      'utf8',
    );
    await writeFile(
      join(cDir, 'a.cards.json'),
      JSON.stringify({ headword: 'ant', cards: [{ type: 'recall' }, { type: 'collocation' }] }),
      'utf8',
    );
    const corpus = await loadCorpus({ entriesDir: eDir, cardsDir: cDir });
    assert.equal(corpus.stats.entries, 1);
    assert.equal(corpus.stats.senses, 2);
    assert.equal(corpus.stats.cards, 2);
    assert.ok(corpus.byHeadword.has('ant'));
    assert.ok(corpus.bySense.has('ant::s2'));
    assert.deepEqual(corpus.stats.entriesWithoutCards, []);
    assert.equal(cardSetOf(corpus, 'ANT').headword, 'ant', '查题库应大小写不敏感');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('corpus：有词条没题库 / 有题库没词条都能报出来', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-corpus-'));
  try {
    const eDir = join(dir, 'entries');
    const cDir = join(dir, 'cards');
    await mkdir(eDir, { recursive: true });
    await mkdir(cDir, { recursive: true });
    await writeFile(join(eDir, 'a.entry.json'), JSON.stringify(entry('ant')), 'utf8');
    await writeFile(join(eDir, 'b.entry.json'), JSON.stringify(entry('bee')), 'utf8');
    await writeFile(join(cDir, 'a.cards.json'), JSON.stringify({ headword: 'ant', cards: [{ type: 'recall' }] }), 'utf8');
    await writeFile(join(cDir, 'z.cards.json'), JSON.stringify({ headword: 'zebra', cards: [{ type: 'recall' }] }), 'utf8');
    const corpus = await loadCorpus({ entriesDir: eDir, cardsDir: cDir });
    assert.deepEqual(corpus.stats.entriesWithoutCards, ['bee']);
    assert.deepEqual(corpus.stats.cardSetsWithoutEntry, ['zebra']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- gaps

const fakeCorpus = (entries, cardSets = new Map()) => ({ entries, cardSets });

test('gaps：contrast 引用但未建档 → missing', () => {
  const entries = [entry('tie', { contrast: [{ with: 'fasten' }] })];
  const g = scanGaps(fakeCorpus(entries));
  assert.equal(g.missing.length, 1);
  assert.equal(g.missing[0].word, 'fasten');
  assert.deepEqual(g.missing[0].from, ['tie']);
  assert.equal(g.missing[0].sources.contrast, 1);
});

test('gaps：已建档的词不算缺口', () => {
  const entries = [entry('tie', { contrast: [{ with: 'fasten' }] }), entry('fasten')];
  const g = scanGaps(fakeCorpus(entries));
  assert.equal(g.missing.length, 0);
});

test('gaps：contrast 权重高于 network（硬缺口优先）', () => {
  const entries = [
    entry('a', { contrast: [{ with: 'hard' }] }),
    entry('b', { network: { synonyms: ['soft', 'soft2'] } }),
  ];
  const g = scanGaps(fakeCorpus(entries));
  assert.equal(g.missing[0].word, 'hard', 'contrast 引用应排在 network 前面');
});

test('gaps：一次 contrast 引用压过任意多次 network 引用', () => {
  // 旧实现按加权分排序（contrast 3 / network 1），6 次 network 引用得 6 分，
  // 会压过「1 次 contrast + 3 次 network」（也是 6 分）。
  // 结果就是软缺口被一批批选走，断了辨析链的硬缺口一直排在后面。
  const entries = [
    entry('a', { contrast: [{ with: 'needed' }], network: { synonyms: ['needed'] } }),
    entry('b', { network: { synonyms: ['needed'] } }),
    entry('c', { network: { synonyms: ['needed'] } }),
    entry('d', { network: { synonyms: ['popular'] } }),
    entry('e', { network: { synonyms: ['popular'] } }),
    entry('f', { network: { synonyms: ['popular'] } }),
    entry('g', { network: { synonyms: ['popular'] } }),
    entry('h', { network: { synonyms: ['popular'] } }),
    entry('i', { network: { synonyms: ['popular'] } }),
  ];
  const g = scanGaps(fakeCorpus(entries));
  const order = g.missing.map((m) => m.word);
  assert.deepEqual(order, ['needed', 'popular'], '硬缺口必须永远排在软缺口前，与引用次数无关');

  // 加权分仍然保留，但它只用来展示「这个词有多重」，不再是排序依据。
  // 这里恰好同分：needed = 1×3 + 3×1 = 6，popular = 6×1 = 6，
  // 旧排序在同分时比总引用次数（6 > 4），于是 popular 反而排到了前面。
  const needed = g.missing.find((m) => m.word === 'needed');
  const popular = g.missing.find((m) => m.word === 'popular');
  assert.equal(needed.score, 6);
  assert.equal(popular.score, 6, '两者同分，旧排序只能靠总次数分出高下');
  assert.equal(needed.sources.contrast, 1);
  assert.equal(needed.sources.network, 3);
  assert.equal(needed.count, 4);
  assert.equal(popular.count, 6, 'popular 引用次数更多，旧排序会把它排在前面');
});

test('gaps：同一词多处引用累计次数与来源', () => {
  const entries = [
    entry('a', { contrast: [{ with: 'target' }], network: { synonyms: ['target'] } }),
    entry('b', { contrast: [{ with: 'target' }] }),
  ];
  const g = scanGaps(fakeCorpus(entries));
  const t = g.missing.find((m) => m.word === 'target');
  assert.equal(t.count, 3);
  assert.equal(t.sources.contrast, 2);
  assert.equal(t.sources.network, 1);
  assert.deepEqual(t.from, ['a', 'b']);
  assert.equal(t.score, 2 * 3 + 1);
});

test('gaps：中文概念不算待建英文词头', () => {
  const entries = [entry('ambitious', { contrast: [{ with: '野心' }, { with: 'greedy' }] })];
  const g = scanGaps(fakeCorpus(entries));
  assert.deepEqual(g.missing.map((m) => m.word), ['greedy']);
});

test('gaps：词条自引与超长串被忽略', () => {
  const entries = [
    entry('tie', {
      contrast: [{ with: 'tie' }],
      network: { synonyms: ['x'.repeat(50)] },
    }),
  ];
  assert.equal(scanGaps(fakeCorpus(entries)).missing.length, 0);
});

test('gaps：屈折变体不是待建词头', () => {
  // 辨析里写 shelves / opened / catched 是在讲拼写与变形，不是要建一个叫
  // shelves 的词条。之前每个变体都在缺口列表里留一条永远建不出来的假缺口。
  const entries = [
    entry('shelf', { contrast: [{ with: 'shelves' }] }),
    entry('open', { contrast: [{ with: 'opened' }] }),
    entry('catch', { contrast: [{ with: 'catched' }] }),
    entry('run', { contrast: [{ with: 'running' }] }),
    entry('big', { contrast: [{ with: 'bigger' }] }),
    entry('make', { contrast: [{ with: 'making' }] }),
    entry('wolf', { contrast: [{ with: 'wolves' }] }),
  ];
  const g = scanGaps(fakeCorpus(entries));
  assert.deepEqual(g.missing.map((m) => m.word), [], '全部是屈折变体，不该留缺口');
});

test('gaps：屈折过滤不误吃真正的新词', () => {
  // 宁可漏判也不误删：这些看似词尾变化，实为独立词条。
  const entries = [
    entry('car', { contrast: [{ with: 'carpet' }] }),
    entry('bee', { contrast: [{ with: 'beetle' }] }),
    entry('own', { contrast: [{ with: 'owner' }] }), // owner 未建档，且是独立词
    entry('pot', { contrast: [{ with: 'pots' }] }),
  ];
  const g = scanGaps(fakeCorpus(entries));
  const words = g.missing.map((m) => m.word);
  assert.ok(words.includes('carpet'), 'carpet 与 car 无关，不能被吞掉');
  assert.ok(words.includes('beetle'), 'beetle 与 bee 无关，不能被吞掉');
  assert.ok(!words.includes('pots'), 'pots 是 pot 的复数，应被过滤');
});

test('gaps：pos_forms 里声明过的形式不算缺口', () => {
  const entries = [
    { ...entry('go'), pos_forms: [{ form: 'went', tag: 'past' }] },
    entry('say', { contrast: [{ with: 'went' }] }),
  ];
  const g = scanGaps(fakeCorpus(entries));
  assert.deepEqual(g.missing.map((m) => m.word), []);
});

test('gaps：孤立条目与辨析不对称', () => {
  const entries = [
    entry('a', { contrast: [{ with: 'b' }] }),
    entry('b'),
    entry('c'),
  ];
  const cardSets = new Map([['a', { cards: [] }]]);
  const g = scanGaps(fakeCorpus(entries, cardSets));
  assert.deepEqual(g.orphanEntries, ['b', 'c']);
  assert.equal(g.contrastAsymmetry.length, 1, 'b 没回指 a，应报不对称');
});

test('gaps：suggestNext 给出提示并限量', () => {
  const entries = [];
  for (const w of ['alpha', 'bravo', 'charlie']) entries.push(entry(`h-${w}`, { contrast: [{ with: w }] }));
  const g = scanGaps(fakeCorpus(entries));
  const next = suggestNext(g, 2);
  assert.equal(next.length, 2);
  assert.match(next[0].hint, /引用/);
});

// ---------------------------------------------------------------- CLI

test('gaps CLI：真实仓库可跑，--json 结构完整', async () => {
  const r = await run('tools/gaps.js', ['--json', '--suggest', '5']);
  assert.equal(r.code, 0, r.out.slice(0, 300));
  const json = JSON.parse(r.out);
  assert.ok(json.totalEntries > 0);
  assert.ok(Array.isArray(json.missing));
  assert.equal(json.suggest.length, 5);
  for (const m of json.missing) {
    assert.equal(typeof m.word, 'string');
    assert.ok(!/[\u4e00-\u9fa5]/.test(m.word), `缺口里不该出现中文：${m.word}`);
  }
});

test('gaps CLI：--write-batch 已存在的批次不覆盖', async () => {
  const before = await readFile(join(ROOT, 'tools/batch49.json'), 'utf8');
  const r = await run('tools/gaps.js', ['--write-batch', '49']);
  assert.equal(r.code, 1);
  const after = await readFile(join(ROOT, 'tools/batch49.json'), 'utf8');
  assert.equal(before, after);
});
