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

// ---------------- export

test('export：单个词条能导出，自检显示三个模型', async () => {
  await withDirs(async ({ root }) => {
    const out = join(root, 'one.apkg');
    const r = await run(['export', 'examples/bargain.entry.json', '-o', out, '--inspect']);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /models=3/);
    assert.match(r.out, /notes=3/);
    const buf = await readFile(out);
    assert.equal(buf.subarray(0, 2).toString('latin1'), 'PK', '应为 ZIP');
  });
});

test('export：--all 导出整库，无参数时给出用法', async () => {
  await withDirs(async ({ root }) => {
    const out = join(root, 'all.apkg');
    const r = await run(['export', '--all', '-o', out]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /整库导出：50 个词条/);
    assert.match(r.out, /\d+ 张卡/);

    const empty = await run(['export']);
    assert.equal(empty.code, 1);
    assert.match(empty.out, /用法/);
  });
});

test('export：--all 与单个文件互斥', async () => {
  const r = await run(['export', '--all', 'examples/bargain.entry.json']);
  assert.equal(r.code, 1);
  assert.match(r.out, /不能同时用/);
});

test('export：--state 把既有进度写进 cards，--no-progress 则不写', async () => {
  await withDirs(async ({ root }) => {
    const state = join(root, 'state');
    await mkdir(state, { recursive: true });
    await writeFile(
      join(state, 'bargain__s1__recall.json'),
      JSON.stringify({
        key: 'bargain::s1::recall',
        headword: 'bargain',
        type: 'recall',
        sense_id: 's1',
        card: {
          stability: 12.5,
          difficulty: 4.2,
          reps: 3,
          lapses: 0,
          state: 'review',
          lastReview: '2026-11-20T09:00:00Z',
          due: '2026-11-30T09:00:00Z',
        },
      }),
      'utf8',
    );

    const withState = join(root, 'with.apkg');
    const r1 = await run(['export', 'examples/bargain.entry.json', '-o', withState, '--state', state]);
    assert.equal(r1.code, 0, r1.out);
    assert.match(r1.out, /带进度\s*1\s*张/);

    const without = join(root, 'without.apkg');
    const r2 = await run([
      'export', 'examples/bargain.entry.json', '-o', without, '--state', state, '--no-progress',
    ]);
    assert.equal(r2.code, 0, r2.out);
    assert.match(r2.out, /带进度\s*0\s*张/);
  });
});

test('export：--media 指向缺文件目录时告警但不失败', async () => {
  await withDirs(async ({ root }) => {
    const entry = await load('../examples/bargain.entry.json');
    entry.phonetics.audio = { brE: 'nope.mp3' };
    const file = join(root, 'bargain.entry.json');
    await writeFile(file, JSON.stringify(entry), 'utf8');
    const out = join(root, 'x.apkg');

    const r = await run([
      'export', file, 'examples/bargain.cards.json', '-o', out, '--media', root,
    ]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /warn/);
    assert.match(r.out, /找不到/);
  });
});
