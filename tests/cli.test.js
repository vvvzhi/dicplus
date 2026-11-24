import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'src', 'cli.js');

const load = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url), 'utf8'));

/** 跑 CLI，返回 {code, out} */
function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd: ROOT });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, out }));
  });
}

/** 造一个临时数据目录 */
async function withDirs(fn) {
  const root = await mkdtemp(join(tmpdir(), 'dicplus-cli-'));
  const dirs = {
    root,
    entries: join(root, 'entries'),
    cardsets: join(root, 'cardsets'),
  };
  try {
    await mkdir(dirs.entries, { recursive: true });
    await mkdir(dirs.cardsets, { recursive: true });
    return await fn(dirs);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('validate：单个文件仍然可用', async () => {
  const r = await run(['validate', 'examples/bargain.entry.json']);
  assert.equal(r.code, 0);
  assert.match(r.out, /bargain/);
});

test('validate：接受目录，展开其中的 .json', async () => {
  const entry = await load('../examples/bargain.entry.json');
  const cards = await load('../examples/bargain.cards.json');

  await withDirs(async ({ entries, cardsets }) => {
    await writeFile(join(entries, 'bargain.entry.json'), JSON.stringify(entry), 'utf8');
    await writeFile(join(cardsets, 'bargain.cards.json'), JSON.stringify(cards), 'utf8');

    const r = await run(['validate', entries, cardsets]);
    assert.equal(r.code, 0, r.out);
    // 两个文件都要被校验到
    assert.match(r.out, /bargain\.entry\.json/);
    assert.match(r.out, /bargain\.cards\.json/);
    assert.match(r.out, /4 条|2 条/);
  });
});

test('validate：目录里的坏文件会被抓到（不再只看第一个）', async () => {
  const entry = await load('../examples/bargain.entry.json');
  const bad = structuredClone(entry);
  bad.headword = 'deal';
  delete bad.semantic_field;

  await withDirs(async ({ entries }) => {
    await writeFile(join(entries, 'a-good.entry.json'), JSON.stringify(entry), 'utf8');
    await writeFile(join(entries, 'z-bad.entry.json'), JSON.stringify(bad), 'utf8');

    const r = await run(['validate', entries]);
    assert.equal(r.code, 1);
    assert.match(r.out, /deal/);
    assert.match(r.out, /semantic_field/);
  });
});

test('validate：词条与题库分目录也能交叉比对', async () => {
  const entry = await load('../examples/bargain.entry.json');
  const cards = await load('../examples/bargain.cards.json');
  cards.headword = 'other-word'; // 与词条不一致

  await withDirs(async ({ entries, cardsets }) => {
    await writeFile(join(entries, 'bargain.entry.json'), JSON.stringify(entry), 'utf8');
    await writeFile(join(cardsets, 'bargain.cards.json'), JSON.stringify(cards), 'utf8');

    const r = await run(['validate', entries, cardsets]);
    assert.equal(r.code, 1);
    assert.match(r.out, /与词条不一致/);
  });
});

test('validate：路径不存在时报错且退出 1', async () => {
  const r = await run(['validate', 'definitely-not-here-xyz']);
  assert.equal(r.code, 1);
  assert.match(r.out, /找不到/);
});

test('validate：空目录给出明确提示', async () => {
  await withDirs(async ({ entries }) => {
    const r = await run(['validate', entries]);
    assert.equal(r.code, 1);
    assert.match(r.out, /没有任何 \.json/);
  });
});

test('validate：文件与目录可以混用', async () => {
  const cards = await load('../examples/bargain.cards.json');
  await withDirs(async ({ cardsets }) => {
    await writeFile(join(cardsets, 'bargain.cards.json'), JSON.stringify(cards), 'utf8');
    const r = await run(['validate', 'examples/bargain.entry.json', cardsets]);
    assert.equal(r.code, 0, r.out);
    // 混用时词条在参数里，题库仍应能交叉比对上
    assert.ok(!/与词条不一致/.test(r.out));
  });
});

// ---------------- study --all-new

/** examples/ 下只有 bargain 一个词，2 张可学新卡（production 未解锁） */
const studyArgs = (stateDir, extra) => [
  'study',
  '--entries',
  'examples',
  '--cards',
  'examples',
  '--state',
  stateDir,
  '--dry-run',
  ...extra,
];

test('study：默认 --max-new 10 会截断并报超量', async () => {
  await withDirs(async ({ root }) => {
    const state = join(root, 'state');
    const r = await run(studyArgs(state, ['--max-new', '1']));
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /入选 1/);
    assert.match(r.out, /超量 1/);
  });
});

test('study：--all-new 收全部新卡，不再有超量', async () => {
  await withDirs(async ({ root }) => {
    const state = join(root, 'state');
    const r = await run(studyArgs(state, ['--all-new']));
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /入选 2/);
    assert.ok(!/超量/.test(r.out), '--all-new 下不该出现超量');
  });
});

test('study：--all-new 与 --max-new 同时给 → 退出 1 并说明原因', async () => {
  await withDirs(async ({ root }) => {
    const state = join(root, 'state');
    const r = await run(studyArgs(state, ['--all-new', '--max-new', '5']));
    assert.equal(r.code, 1);
    assert.match(r.out, /不能同时用/);
  });
});
