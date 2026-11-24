import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectCircular } from '../src/validate.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'tools', 'sample.js');

const load = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url), 'utf8'));

/** 跑抽检脚本，返回 {code, stdout} */
function run(args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], { cwd: ROOT });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, out }));
  });
}

const entry = () => load('../examples/bargain.entry.json');

/** 在临时目录里放若干词条 */
async function withEntries(docs, fn) {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-sample-'));
  try {
    await mkdir(dir, { recursive: true });
    for (const doc of docs) {
      await writeFile(join(dir, `${doc.headword}.entry.json`), JSON.stringify(doc), 'utf8');
    }
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('sample50 词表：恰好 50 个，无重复，维度齐全', async () => {
  const sample = await load('../tools/sample50.json');
  assert.equal(sample.words.length, 50);

  const words = sample.words.map((w) => w.word.toLowerCase());
  assert.equal(new Set(words).size, 50, '词表不应有重复');

  const dims = new Set(sample.words.map((w) => w.dimension));
  assert.equal(dims.size, 10, `应有 10 个维度，实际 ${dims.size}`);

  // 每个维度至少 4 个词，否则统计没有意义
  for (const dim of dims) {
    const n = sample.words.filter((w) => w.dimension === dim).length;
    assert.ok(n >= 4, `维度「${dim}」只有 ${n} 个词`);
  }
});

test('sample50：每个词都有考察说明', async () => {
  const sample = await load('../tools/sample50.json');
  for (const w of sample.words) {
    assert.ok(w.note?.trim(), `${w.word} 缺 note（说明考察点）`);
  }
});

test('sample 脚本：空目录不崩，覆盖率为 0，退出码 0', async () => {
  await withEntries([], async (dir) => {
    const r = await run(['--entries', dir, '--json']);
    assert.equal(r.code, 0);
    const json = JSON.parse(r.out);
    assert.equal(json.total, 50);
    assert.equal(json.written, 0);
    assert.equal(json.coverage, 0);
    assert.equal(json.veto, 0);
  });
});

test('sample 脚本：识别已写词条并统计覆盖率', async () => {
  const base = await entry();
  await withEntries([{ ...base, headword: 'bargain' }], async (dir) => {
    const r = await run(['--entries', dir, '--json']);
    const json = JSON.parse(r.out);
    assert.equal(json.written, 1);
    assert.equal(json.coverage, 2);
    assert.deepEqual(json.details.map((d) => d.word), ['bargain']);
    assert.equal(json.details[0].errors, 0);
    assert.equal(json.details[0].veto.length, 0);
  });
});

test('sample 脚本：不在词表里的词条不计入覆盖率', async () => {
  const base = await entry();
  await withEntries([{ ...base, headword: 'zzz-not-in-sample' }], async (dir) => {
    const r = await run(['--entries', dir, '--json']);
    const json = JSON.parse(r.out);
    assert.equal(json.written, 0);
  });
});

test('sample 脚本：循环释义被判一票否决', async () => {
  const base = await entry();
  const bad = structuredClone(base);
  bad.headword = 'deal';
  bad.senses[0].definition_en = 'a deal that is good for you';

  await withEntries([bad], async (dir) => {
    const r = await run(['--entries', dir, '--json']);
    assert.equal(r.code, 1);
    const json = JSON.parse(r.out);
    assert.equal(json.veto, 1);
    assert.equal(json.details[0].veto[0].kind, '循环释义');
  });
});

test('sample 脚本：假对等（等义词无 note）被判一票否决', async () => {
  const base = await entry();
  const bad = structuredClone(base);
  bad.headword = 'discount';
  bad.senses[0].translation_type = '等义词';
  delete bad.senses[0].note;

  await withEntries([bad], async (dir) => {
    const r = await run(['--entries', dir, '--json']);
    assert.equal(r.code, 1);
    const json = JSON.parse(r.out);
    assert.equal(json.details[0].veto[0].kind, '假对等');
  });
});

test('sample 脚本：伪数据（词源理据无来源）被判一票否决', async () => {
  const base = await entry();
  const bad = structuredClone(base);
  bad.headword = 'sale';
  bad.memory.mnemonic = { text: '来自古英语 sala', strategy: '词源理据', reliability: '高' };
  bad.meta.sources = [];

  await withEntries([bad], async (dir) => {
    const r = await run(['--entries', dir, '--json']);
    assert.equal(r.code, 1);
    const json = JSON.parse(r.out);
    assert.equal(json.details[0].veto[0].kind, '伪数据');
  });
});

test('sample 脚本：结构错误计入 errors 并退出 1', async () => {
  const base = await entry();
  const bad = structuredClone(base);
  bad.headword = 'shelf';
  delete bad.semantic_field;

  await withEntries([bad], async (dir) => {
    const r = await run(['--entries', dir, '--json']);
    assert.equal(r.code, 1);
    const json = JSON.parse(r.out);
    assert.ok(json.errors > 0);
  });
});

test('sample 脚本：L1 超标与种子偏离作为体检项报告', async () => {
  const base = await entry();
  const warn = structuredClone(base);
  warn.headword = 'insight';
  warn.memory.srs_seed.initial_stability = 30;
  warn.memory.srs_seed.initial_difficulty = 9;

  await withEntries([warn], async (dir) => {
    const r = await run(['--entries', dir, '--json']);
    const json = JSON.parse(r.out);
    assert.equal(json.details[0].seedDrift, true);
  });
});

test('sample 脚本：覆盖率低于阈值时退出 1', async () => {
  const base = await entry();
  await withEntries([{ ...base, headword: 'bargain' }], async (dir) => {
    const r = await run(['--entries', dir, '--min-coverage', '50']);
    assert.equal(r.code, 1);
    assert.match(r.out, /低于阈值/);
  });
});

test('sample 脚本：--min-coverage 0 时低覆盖率也可通过', async () => {
  const base = await entry();
  await withEntries([{ ...base, headword: 'bargain' }], async (dir) => {
    const r = await run(['--entries', dir, '--min-coverage', '0']);
    assert.equal(r.code, 0);
  });
});

test('sample 脚本：建议列表给出接下来该写的词', async () => {
  const r = await run(['--entries', join(tmpdir(), 'definitely-missing-xyz')]);
  assert.equal(r.code, 0);
  assert.match(r.out, /建议接下来写/);
  assert.match(r.out, /deal/);
});

test('detectCircular：屈折形式也算循环', () => {
  assert.equal(detectCircular('something you bargained for', 'bargain'), 'bargained');
  assert.equal(detectCircular('a pleasant surprise', 'bargain'), null);
  assert.equal(detectCircular('', 'bargain'), null);
  assert.equal(detectCircular('a deal', ''), null);
});
