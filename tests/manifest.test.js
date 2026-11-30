import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkManifest } from '../tools/check-manifest.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = async (p) => JSON.parse((await readFile(join(ROOT, p), 'utf8')).replace(/^\uFEFF/, ''));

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

const list = (words) => ({ words: words.map((w) => ({ word: w, dimension: 'd', note: 'n' })) });

// ---------------------------------------------------------------- 真实清单

test('manifest.json 与磁盘一致：无漏登记、批次连续、无重复词', async () => {
  const manifest = await readJson('tools/manifest.json');
  const names = manifest.lists.map((l) => l.file.replace(/^tools\//, ''));
  const docs = new Map();
  for (const name of names) docs.set(name, await readJson(`tools/${name}`));
  assert.deepEqual(checkManifest(manifest, docs), []);
});

test('manifest 覆盖 tools/ 下每一份词表', async () => {
  const { readdir } = await import('node:fs/promises');
  const manifest = await readJson('tools/manifest.json');
  const registered = new Set(manifest.lists.map((l) => l.file.replace(/^tools\//, '')));
  for (const f of await readdir(join(ROOT, 'tools'))) {
    if (!f.endsWith('.json') || f === 'manifest.json') continue;
    const doc = await readJson(`tools/${f}`);
    if (!Array.isArray(doc?.words)) continue;
    assert.ok(registered.has(f), `${f} 是词表但没登记进 manifest.json`);
  }
});

test('manifest：currentBatch 等于最大批次，批次号从 1 连续', async () => {
  const manifest = await readJson('tools/manifest.json');
  const batches = manifest.lists.map((l) => l.batch).sort((a, b) => a - b);
  assert.equal(batches[0], 1);
  assert.equal(manifest.currentBatch, batches.at(-1));
  assert.equal(new Set(batches).size, batches.length, '批次号不应重复');
});

// ---------------------------------------------------------------- 坏数据

const goodManifest = {
  currentBatch: 2,
  lists: [
    { id: 'sample50', file: 'tools/sample50.json', kind: 'acceptance', batch: 1, words: 1, dimensions: ['d'] },
    { id: 'batch2', file: 'tools/batch2.json', kind: 'extension', batch: 2, words: 1, dimensions: ['d'] },
  ],
};

const goodDocs = () =>
  new Map([
    ['sample50.json', list(['bargain'])],
    ['batch2.json', list(['borrow'])],
  ]);

test('checkManifest：健康数据无问题', () => {
  assert.deepEqual(checkManifest(goodManifest, goodDocs()), []);
});

test('checkManifest：漏登记的词表被报出来', () => {
  const docs = goodDocs();
  docs.set('batch3.json', list(['lend']));
  const problems = checkManifest(goodManifest, docs);
  assert.ok(problems.some((p) => p.kind === 'unregistered' && p.msg.includes('batch3.json')));
});

test('checkManifest：清单登记了不存在的文件', () => {
  const manifest = structuredClone(goodManifest);
  manifest.lists.push({ id: 'batch3', file: 'tools/batch3.json', kind: 'extension', batch: 3, words: 1 });
  manifest.currentBatch = 3;
  const problems = checkManifest(manifest, goodDocs());
  assert.ok(problems.some((p) => p.kind === 'missing-file'));
});

test('checkManifest：词数与清单记录不一致（清单过期）', () => {
  const docs = goodDocs();
  docs.set('batch2.json', list(['borrow', 'lend']));
  const problems = checkManifest(goodManifest, docs);
  assert.ok(problems.some((p) => p.kind === 'stale-count' && p.msg.includes('batch2')));
});

test('checkManifest：维度与清单记录不一致（清单过期）', () => {
  const docs = goodDocs();
  docs.set('batch2.json', { words: [{ word: 'borrow', dimension: '新维度', note: 'n' }] });
  const problems = checkManifest(goodManifest, docs);
  assert.ok(problems.some((p) => p.kind === 'stale-dimensions' && p.msg.includes('新维度')));
});

test('checkManifest：清单缺 dimensions 登记', () => {
  const manifest = structuredClone(goodManifest);
  delete manifest.lists[0].dimensions;
  const problems = checkManifest(manifest, goodDocs());
  assert.ok(problems.some((p) => p.kind === 'missing-dimensions' && p.msg.includes('sample50')));
});

test('checkManifest：同一个词出现在两份词表', () => {
  const docs = goodDocs();
  docs.set('batch2.json', list(['bargain']));
  const problems = checkManifest(goodManifest, docs);
  assert.ok(problems.some((p) => p.kind === 'duplicate-word'));
});

test('checkManifest：批次号有空洞', () => {
  const manifest = structuredClone(goodManifest);
  manifest.lists.push({ id: 'batch4', file: 'tools/batch4.json', kind: 'extension', batch: 4, words: 1 });
  manifest.currentBatch = 4;
  const docs = goodDocs();
  docs.set('batch4.json', list(['lend']));
  const problems = checkManifest(manifest, docs);
  assert.ok(problems.some((p) => p.kind === 'gap' && p.msg.includes('2 之后直接是 4')));
});

test('checkManifest：currentBatch 与实际最大批次不符', () => {
  const manifest = structuredClone(goodManifest);
  manifest.currentBatch = 7;
  const problems = checkManifest(manifest, goodDocs());
  assert.ok(problems.some((p) => p.kind === 'current-batch'));
});

test('checkManifest：id 与文件名不一致', () => {
  const manifest = structuredClone(goodManifest);
  manifest.lists[1].file = 'tools/batch9.json';
  const docs = goodDocs();
  docs.set('batch9.json', list(['borrow']));
  docs.delete('batch2.json');
  const problems = checkManifest(manifest, docs);
  assert.ok(problems.some((p) => p.kind === 'id-file'));
});

test('checkManifest：词条缺 dimension / note', () => {
  const docs = goodDocs();
  docs.set('batch2.json', { words: [{ word: 'borrow' }] });
  const problems = checkManifest(goodManifest, docs);
  assert.ok(problems.some((p) => p.kind === 'bad-word' && p.msg.includes('dimension')));
  assert.ok(problems.some((p) => p.kind === 'bad-word' && p.msg.includes('note')));
});

test('checkManifest：清单为空直接判失败', () => {
  const problems = checkManifest({ lists: [] }, new Map());
  assert.equal(problems[0].kind, 'manifest');
});

// ---------------------------------------------------------------- CLI

test('check-manifest CLI：真实仓库通过，退出码 0', async () => {
  const r = await run('tools/check-manifest.js');
  assert.equal(r.code, 0, r.out);
});

test('check-manifest CLI：--json 输出机器可读结果', async () => {
  const r = await run('tools/check-manifest.js', ['--json']);
  assert.equal(r.code, 0);
  const json = JSON.parse(r.out);
  assert.equal(json.ok, true);
  assert.ok(json.lists >= 2);
});

test('sample-all CLI：全部词表 100%，退出码 0', async () => {
  const r = await run('tools/sample-all.js', ['--min-coverage', '100', '--json']);
  assert.equal(r.code, 0, r.out.slice(0, 400));
  const json = JSON.parse(r.out);
  assert.equal(json.failed.length, 0);
  assert.ok(json.lists >= 2);
  for (const rep of json.reports) {
    assert.equal(rep.coverage, 100, `${rep.id} 覆盖率不是 100%`);
    assert.equal(rep.veto, 0);
    assert.equal(rep.errors, 0);
  }
});

test('sample-all CLI：--only 只跑指定词表', async () => {
  const r = await run('tools/sample-all.js', ['--only', 'batch49', '--json']);
  assert.equal(r.code, 0);
  const json = JSON.parse(r.out);
  assert.equal(json.lists, 1);
  assert.equal(json.reports[0].id, 'batch49');
});

test('sample-all CLI：--only 匹配不到时退出 1', async () => {
  const r = await run('tools/sample-all.js', ['--only', 'batch999']);
  assert.equal(r.code, 1);
});

test('批次维度表：生成结果与词表/manifest 同步', async () => {
  const r = await run('tools/gen-batch-table.js', ['--check']);
  assert.equal(r.code, 0, r.out);
});

test('sample-all 与 sample 单份结果一致（同一套规则）', async () => {
  const one = JSON.parse((await run('tools/sample.js', ['--list', 'tools/batch49.json', '--json'])).out);
  const all = JSON.parse((await run('tools/sample-all.js', ['--only', 'batch49', '--json'])).out);
  const rep = all.reports[0];
  assert.equal(rep.total, one.total);
  assert.equal(rep.written, one.written);
  assert.equal(rep.coverage, one.coverage);
  assert.equal(rep.veto, one.veto);
  assert.equal(rep.errors, one.errors);
});
