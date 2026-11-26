import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'src', 'cli.js');

const load = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url), 'utf8'));

/** 跑 CLI，返回 {code, out} */
function run(args, input = null) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd: ROOT });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, out }));
    if (input !== null) child.stdin.end(input);
    else child.stdin.end();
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

// ---------------- 复习历史

/**
 * 真正跑一次交互式 study（管道喂评分），检查历史文件。
 * 非 TTY 会自动 compress 学习步骤，所以不必真的等 10 分钟。
 */
test('study：逐次作答写进 data/history，毕业前那条也在', async () => {
  await withDirs(async ({ root }) => {
    const state = join(root, 'state');
    const history = join(root, 'history');
    // 3 次 Good：第一步 10 分钟、第二步毕业、collocation 也走一遍
    const r = await run(
      [
        'study', '--entries', 'examples', '--cards', 'examples',
        '--state', state, '--history', history, '--all-new', '--learning-wait', 'compress',
      ],
      '3\n3\n3\n3\n3\n3\n',
    );
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /追加历史/);

    const files = (await readdir(history)).filter((f) => f.endsWith('.jsonl'));
    assert.ok(files.length >= 2, `每张卡一个历史文件，实际：${files.join(',')}`);

    // 取记录最多的那个文件（readdir 按字母序，recall 不一定排第一）
    const all = [];
    for (const f of files) {
      const lines = (await readFile(join(history, f), 'utf8'))
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l));
      all.push(lines);
    }
    const lines = all.sort((a, b) => b.length - a.length)[0];
    assert.ok(lines.length >= 2, '同一张卡的学习步骤与毕业要各留一条');
    for (const rec of lines) {
      assert.ok(rec.key, '每条历史都要带 key');
      assert.ok(Number.isInteger(rec.grade) && rec.grade >= 1 && rec.grade <= 4);
      assert.ok(rec.at, '要记真实时间');
      assert.ok('stateBefore' in rec, '作答前状态必须显式记录（新卡为 null）');
      assert.equal(typeof rec.intervalDays, 'number');
      assert.equal(typeof rec.prevIntervalDays, 'number');
    }
    // 第一条是「新卡第一次作答」：没有上一次间隔，也不算重学
    assert.equal(lines[0].newBefore, true, '第一次作答时还是新卡');
    assert.equal(lines[0].prevIntervalDays, 0);
    assert.equal(lines[0].prevIntervalMinutes, 0);
    assert.equal(lines[0].relearnBefore, false, '新卡不是重学');
    assert.equal(lines[0].state, 'learning', '第一步留 10 分钟');
    // 最后一条必然已经毕业（管道喂了足够多的 Good）
    assert.equal(lines[lines.length - 1].state, 'review');
    assert.ok(lines[lines.length - 1].intervalDays >= 1);
  });
});

test('study：默认历史目录是状态目录的兄弟目录', async () => {
  await withDirs(async ({ root }) => {
    const state = join(root, 'state');
    const r = await run(
      [
        'study', '--entries', 'examples', '--cards', 'examples',
        '--state', state, '--all-new', '--learning-wait', 'compress',
      ],
      '3\n3\n',
    );
    assert.equal(r.code, 0, r.out);
    // --state <root>/state → 历史落在 <root>/history，不用显式给 --history
    const files = (await readdir(join(root, 'history'))).filter((f) => f.endsWith('.jsonl'));
    assert.ok(files.length >= 1);
  });
});

test('study：--no-history 不写任何历史文件', async () => {
  await withDirs(async ({ root }) => {
    const state = join(root, 'state');
    const r = await run(
      [
        'study', '--entries', 'examples', '--cards', 'examples',
        '--state', state, '--no-history', '--all-new', '--learning-wait', 'compress',
      ],
      '3\n3\n',
    );
    assert.equal(r.code, 0, r.out);
    assert.ok(!/追加历史/.test(r.out), '关掉后小结里不该再提历史');
    let names = [];
    try {
      names = await readdir(join(root, 'history'));
    } catch {
      /* 目录都不该被创建 */
    }
    assert.deepEqual(names, []);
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
    // 数字刻意不写死：每加一批词都会变，写死只会让人反复改测试而不是看结果。
    // 这里守的是「读到了整库、并且确实报出词条数与卡片数」。
    assert.match(r.out, /整库导出：\d+ 个词条/);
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

test('stats：读状态与历史，三节都输出', async () => {
  await withDirs(async ({ root }) => {
    const state = join(root, 'state');
    const history = join(root, 'history');
    await mkdir(state, { recursive: true });
    await mkdir(history, { recursive: true });

    const now = Date.now();
    const day = 86400000;
    await writeFile(
      join(state, 'bargain__s1__recall.json'),
      JSON.stringify({
        key: 'bargain::s1::recall', headword: 'bargain', type: 'recall', sense_id: 's1',
        card: {
          stability: 5, difficulty: 4, reps: 9, lapses: 5, state: 'review',
          lastReview: new Date(now - day).toISOString(),
          due: new Date(now + 2 * day).toISOString(),
        },
      }),
      'utf8',
    );
    await writeFile(
      join(history, 'bargain__s1__recall.jsonl'),
      [
        { key: 'bargain::s1::recall', at: new Date(now - 8 * day).toISOString(), grade: 1, stateBefore: 'review', state: 'learning', type: 'recall' },
        { key: 'bargain::s1::recall', at: new Date(now - 4 * day).toISOString(), grade: 3, stateBefore: 'review', state: 'review', type: 'recall' },
        { key: 'bargain::s1::recall', at: new Date(now - 2 * day).toISOString(), grade: 1, stateBefore: 'review', state: 'learning', type: 'recall' },
        { key: 'bargain::s1::recall', at: new Date(now - day).toISOString(), grade: 3, stateBefore: 'review', state: 'review', type: 'recall' },
      ].map((r) => JSON.stringify(r)).join('\n') + '\n',
      'utf8',
    );

    const r = await run([
      'stats', '--entries', 'examples', '--state', state, '--history', history, '--days', '5',
    ]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /到期预测/);
    assert.match(r.out, /保留率/);
    assert.match(r.out, /顽固词/);
    // 4 次复习提取、2 次遗忘 → 50%
    assert.match(r.out, /50\.0%/);
    assert.match(r.out, /低于设定/, '50% 明显低于 90% 的目标');
    assert.match(r.out, /bargain/, '顽固词要把词头列出来');
    assert.match(r.out, /遗忘 5 次/);
  });
});

test('stats：--leech 调阈值，空目录也不报错', async () => {
  await withDirs(async ({ root }) => {
    const empty = join(root, 'empty');
    await mkdir(empty, { recursive: true });
    const r = await run(['stats', '--entries', 'examples', '--state', empty, '--no-history']);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /还没有已安排的卡/);
    assert.match(r.out, /没有复习记录/);
    assert.match(r.out, /没有遗忘 4 次以上的卡/);

    const r2 = await run(['stats', '--entries', 'examples', '--state', empty, '--leech', '2']);
    assert.equal(r2.code, 0, r2.out);
    assert.match(r2.out, /没有遗忘 2 次以上的卡/, '阈值要跟着参数走');
  });
});

test('stats：--retention 改变比较基准', async () => {
  await withDirs(async ({ root }) => {
    const state = join(root, 'state');
    const history = join(root, 'history');
    await mkdir(state, { recursive: true });
    await mkdir(history, { recursive: true });
    const now = Date.now();
    const day = 86400000;

    await writeFile(
      join(history, 'x__s1__recall.jsonl'),
      [
        { key: 'x::s1::recall', at: new Date(now - 3 * day).toISOString(), grade: 3, stateBefore: 'review', state: 'review', type: 'recall' },
        { key: 'x::s1::recall', at: new Date(now - day).toISOString(), grade: 3, stateBefore: 'review', state: 'review', type: 'recall' },
      ].map((r) => JSON.stringify(r)).join('\n') + '\n',
      'utf8',
    );

    const hi = await run(['stats', '--entries', 'examples', '--state', state, '--history', history]);
    assert.match(hi.out, /100\.0%/, '两次都答对');
    assert.match(hi.out, /高于设定/, '100% > 90% 默认目标');

    const low = await run([
      'stats', '--entries', 'examples', '--state', state, '--history', history, '--retention', '0.99',
    ]);
    assert.match(low.out, /符合预期/, '99% 的目标下 100% 算符合');
  });
});

test('export：--history 把逐次作答翻成多条 revlog', async () => {
  await withDirs(async ({ root }) => {
    const state = join(root, 'state');
    const history = join(root, 'history');
    await mkdir(state, { recursive: true });
    await mkdir(history, { recursive: true });

    const key = 'bargain::s1::recall';
    await writeFile(
      join(state, 'bargain__s1__recall.json'),
      JSON.stringify({
        key, headword: 'bargain', type: 'recall', sense_id: 's1',
        card: {
          stability: 6, difficulty: 4, reps: 3, lapses: 0,
          state: 'review', lastReview: '2026-11-22T09:00:00Z',
          due: '2026-11-28T09:00:00Z',
        },
      }),
      'utf8',
    );
    const rows = [
      // 学习步骤：10 分钟后
      {
        key, at: '2026-11-21T09:00:00Z', grade: 3, stateBefore: null, state: 'learning',
        newBefore: true, relearnBefore: false, prevIntervalDays: 0, prevIntervalMinutes: 0,
        intervalDays: 10 / 1440, intervalMinutes: 10, difficulty: 4,
      },
      // 毕业：2 天
      {
        key, at: '2026-11-21T09:10:00Z', grade: 3, stateBefore: 'learning', state: 'review',
        newBefore: false, relearnBefore: false, prevIntervalDays: 0, prevIntervalMinutes: 10,
        intervalDays: 2, intervalMinutes: null, difficulty: 4,
      },
      // 复习：6 天
      {
        key, at: '2026-11-22T09:00:00Z', grade: 4, stateBefore: 'review', state: 'review',
        newBefore: false, relearnBefore: false, prevIntervalDays: 2, prevIntervalMinutes: 48 * 60,
        intervalDays: 6, intervalMinutes: null, difficulty: 3.8,
      },
    ];
    await writeFile(
      join(history, 'bargain__s1__recall.jsonl'),
      rows.map((r) => JSON.stringify(r)).join('\n') + '\n',
      'utf8',
    );

    const out = join(root, 'h.apkg');
    const r = await run([
      'export', 'examples/bargain.entry.json', '-o', out,
      '--state', state, '--history', history, '--inspect',
    ]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /历史 3 条/, '三条记录都要读进来');
    assert.match(r.out, /revlog=3/, '每条历史对应一条 revlog');

    // 只读状态不读历史时退化为一 条
    const out2 = join(root, 'h2.apkg');
    const r2 = await run([
      'export', 'examples/bargain.entry.json', '-o', out2,
      '--state', state, '--history', history, '--no-history', '--inspect',
    ]);
    assert.equal(r2.code, 0, r2.out);
    assert.equal((r2.out.match(/revlog=(\d+)/) ?? [])[1], '0',
      '没有 lastGrade 的状态补不出记录，宁可不写');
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
