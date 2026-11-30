import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildApkg,
  buildNotes,
  buildModels,
  noteFromCard,
  inspectApkg,
  readMediaMap,
  summarizeApkg,
  scheduleFor,
  historyFor,
  revlogKindOf,
  revlogFactorOf,
  modelIdFor,
  mediaFilename,
  MODEL_FIELDS,
  CARD_TYPES,
} from '../src/anki/apkg.js';
import { cardKey } from '../src/deck.js';

const load = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url), 'utf8'));
const entry = await load('../examples/bargain.entry.json');
const cardsDoc = await load('../examples/bargain.cards.json');

const NOW = new Date('2026-11-23T09:00:00Z');
const DAY = 86400000;

// ---------------------------------------------------------------- note 层

test('note 字段数与模型字段数一致', () => {
  const notes = buildNotes(entry, cardsDoc);
  assert.equal(notes.length, 3);
  for (const n of notes) assert.equal(n.fields.length, MODEL_FIELDS.length);
});

test('字段表不再有 ShowWord 开关', () => {
  assert.ok(!MODEL_FIELDS.includes('ShowWord'), '显示与否应由模板决定，不该留开关字段');
  assert.ok(MODEL_FIELDS.includes('Audio'), '音频字段必须存在，否则媒体无处引用');
});

test('主动回忆卡正面不出现词头（词头就是答案）', () => {
  const recall = buildNotes(entry, cardsDoc).find((n) => n.type === 'recall');
  const qfmt = buildModels(NOW)[String(modelIdFor('recall'))].tmpls[0].qfmt;
  assert.ok(!qfmt.includes('FrontWord'), '主动回忆的模板不该渲染词头');
  assert.equal(recall.fields[MODEL_FIELDS.indexOf('FrontWord')], 'bargain', '字段仍存词头，供排序');
});

test('搭配/产出卡正面有词头与音标', () => {
  const notes = buildNotes(entry, cardsDoc);
  for (const type of ['collocation', 'production']) {
    const n = notes.find((x) => x.type === type);
    assert.equal(n.fields[MODEL_FIELDS.indexOf('FrontWord')], 'bargain');
    assert.match(n.fields[MODEL_FIELDS.indexOf('Phonetic')], /bɑː/);
    const qfmt = buildModels(NOW)[String(modelIdFor(type))].tmpls[0].qfmt;
    assert.ok(qfmt.includes('{{FrontWord}}'), `${type} 的模板必须渲染词头`);
  }
});

test('文字字段做了 HTML 转义', () => {
  const evil = structuredClone(cardsDoc);
  evil.cards[0].prompt = '<script>alert(1)</script> & "quoted"';
  const n = noteFromCard(entry, { ...evil.cards[0], sense_id: 's1' });
  const prompt = n.fields[MODEL_FIELDS.indexOf('Prompt')];
  assert.ok(prompt.includes('&lt;script&gt;'));
  assert.ok(!prompt.includes('<script>'));
  assert.ok(prompt.includes('&amp;'));
});

test('干扰项渲染含 why_wrong', () => {
  const n = buildNotes(entry, cardsDoc)[0];
  const dist = n.fields[MODEL_FIELDS.indexOf('Distractors')];
  assert.match(dist, /干扰项/);
  assert.match(dist, /discount/);
  assert.match(dist, /折扣/);
});

test('易错提示按义项取，不会串到别的义项', () => {
  const multi = structuredClone(entry);
  multi.senses.push({ ...multi.senses[0], id: 's2' });
  multi.memory.contrast = [
    { with: 'deal', sense_id: 's2', distinction: '协议', l1_interference: 's2 专属提示' },
  ];
  const html = noteFromCard(multi, { type: 'recall', prompt: 'p', answer: 'a', sense_id: 's2' })
    .fields[MODEL_FIELDS.indexOf('Detail')];
  assert.match(html, /s2 专属提示/);
});

test('易错提示：专属优先于通用兜底，且不会串到别的义项', () => {
  const multi = structuredClone(entry);
  multi.senses.push({ ...multi.senses[0], id: 's2' });
  multi.memory.contrast = [
    { with: 'generic', distinction: '通用', l1_interference: '*通用错误*' },
    { with: 'deal', sense_id: 's2', distinction: '协议', l1_interference: '*s2 专属错误*' },
  ];
  const detail = (sid) =>
    noteFromCard(multi, { type: 'recall', prompt: 'p', answer: 'a', sense_id: sid }).fields[
      MODEL_FIELDS.indexOf('Detail')
    ];
  assert.match(detail('s2'), /s2 专属错误/);
  assert.ok(!detail('s2').includes('通用错误'), '专属条目存在时不该显示兜底');
  assert.match(detail('s1'), /通用错误/);
  assert.ok(!detail('s1').includes('s2 专属错误'), 's1 不该看到 s2 的错');
});

test('标签包含题型与 CEFR', () => {
  const tags = buildNotes(entry, cardsDoc).flatMap((n) => n.tags);
  assert.ok(tags.includes('DicPlus'));
  assert.ok(tags.includes('dp::recall'));
  assert.ok(tags.includes('dp::collocation'));
  assert.ok(tags.includes('dp::production'));
  assert.ok(tags.includes('dp::cefr-B1'));
});

test('guid 稳定：同输入两次生成一致且唯一', () => {
  const a = buildNotes(entry, cardsDoc).map((n) => n.guid);
  const b = buildNotes(entry, cardsDoc).map((n) => n.guid);
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, a.length);
});

// ---------------------------------------------------------------- 三个模型

test('三种题型各一个模型，各自一个模板', async () => {
  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW });
  const s = await summarizeApkg(apkg);
  assert.equal(Object.keys(s.models).length, 3, '应拆成 3 个 note type');

  const used = new Set(s.notes.map((n) => n.mid));
  assert.equal(used.size, 3, '三张卡应分别落在三个模型里');

  for (const type of CARD_TYPES) {
    const m = s.models[String(modelIdFor(type))];
    assert.ok(m, `缺少 ${type} 的模型`);
    assert.equal(m.tmpls.length, 1);
    assert.equal(m.tmpls[0].ord, 0);
    assert.equal(m.flds.length, MODEL_FIELDS.length);
    assert.equal(m.sortf, MODEL_FIELDS.indexOf('FrontWord'));
    // req 必须指向真实存在的字段，否则 Anki 拒绝导入
    const [ord, kind, idx] = m.req[0];
    assert.equal(ord, 0);
    assert.equal(kind, 'any');
    for (const i of idx) assert.ok(MODEL_FIELDS[i], `req 字段下标 ${i} 越界`);
  }

  // 模型 id 稳定派生：重复导出不会新建一套模型
  assert.deepEqual(Object.keys(buildModels(NOW)).sort(), Object.keys(s.models).sort());
});

test('modelIdFor 对未知题型报错', () => {
  assert.throws(() => modelIdFor('cloze'), /未知题型/);
});

// ---------------------------------------------------------------- 媒体

test('mediaFilename 稳定且可读', () => {
  assert.equal(mediaFilename('bargain', 'brE', 'audio/bargain-uk.mp3'), 'dicplus-bargain-brE.mp3');
  assert.equal(mediaFilename('give up', 'amE', 'x.ogg'), 'dicplus-give-up-amE.ogg');
  assert.equal(mediaFilename('bargain', 'brE', 'x'), 'dicplus-bargain-brE.mp3', '缺扩展名时退回 mp3');
});

test('音频打进 media，Audio 字段引用 [sound:...]', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-media-'));
  try {
    await mkdir(join(dir, 'audio'), { recursive: true });
    await writeFile(join(dir, 'audio', 'brE.mp3'), Buffer.from([0xff, 0xfb, 0x01, 0x02]));
    await writeFile(join(dir, 'audio', 'amE.mp3'), Buffer.from([0xff, 0xfb, 0x03, 0x04]));

    const withAudio = structuredClone(entry);
    withAudio.phonetics.audio = { brE: 'audio/brE.mp3', amE: 'audio/amE.mp3' };

    const apkg = await buildApkg([{ entry: withAudio, cards: cardsDoc }], {
      now: NOW,
      mediaDir: dir,
    });
    const { files, archive } = inspectApkg(apkg);
    const map = readMediaMap(archive);

    assert.deepEqual(Object.keys(map).sort(), ['0', '1']);
    assert.deepEqual(Object.values(map).sort(), ['dicplus-bargain-amE.mp3', 'dicplus-bargain-brE.mp3']);
    // ZIP 条目名必须是编号，不是真实文件名——Anki 按编号取文件
    for (const idx of Object.keys(map)) assert.ok(files.includes(idx), `ZIP 里缺编号条目 ${idx}`);
    assert.ok(!files.includes('dicplus-bargain-brE.mp3'), '不能把真实文件名当条目名');
    assert.deepEqual([...archive.get('0')], [0xff, 0xfb, 0x01, 0x02]);

    const s = await summarizeApkg(apkg);
    const audio = s.notes[0].flds.split('\x1f')[MODEL_FIELDS.indexOf('Audio')];
    assert.match(audio, /\[sound:dicplus-bargain-brE\.mp3\]/);
    assert.match(audio, /\[sound:dicplus-bargain-amE\.mp3\]/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('没有音频时不写编号文件，但 media 清单仍存在', async () => {
  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW });
  const { files, archive } = inspectApkg(apkg);
  assert.deepEqual(files.sort(), ['collection.anki2', 'media']);
  assert.deepEqual(readMediaMap(archive), {});
});

test('同一词的三张卡共用一份音频，只打包一次', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-media-'));
  try {
    await writeFile(join(dir, 'brE.mp3'), Buffer.from([1, 2, 3]));
    const withAudio = structuredClone(entry);
    withAudio.phonetics.audio = { brE: 'brE.mp3' };
    const apkg = await buildApkg([{ entry: withAudio, cards: cardsDoc }], { now: NOW, mediaDir: dir });
    const map = readMediaMap(inspectApkg(apkg).archive);
    assert.equal(Object.keys(map).length, 1, '3 张卡引用同一份音频 → 只应登记 1 个文件');
    const s = await summarizeApkg(apkg);
    for (const n of s.notes) {
      assert.equal(
        n.flds.split('\x1f')[MODEL_FIELDS.indexOf('Audio')],
        '[sound:dicplus-bargain-brE.mp3]',
      );
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('音频缺失或为 URL 时告警但不阻断导出', async () => {
  const warns = [];
  const withAudio = structuredClone(entry);
  withAudio.phonetics.audio = {
    brE: 'https://example.com/bargain.mp3',
    amE: 'does-not-exist.mp3',
  };
  const apkg = await buildApkg([{ entry: withAudio, cards: cardsDoc }], {
    now: NOW,
    mediaDir: tmpdir(),
    warn: (m) => warns.push(m),
  });
  assert.equal(warns.length, 2);
  assert.match(warns[0], /URL/);
  assert.match(warns[1], /找不到/);
  assert.equal(readMediaMap(inspectApkg(apkg).archive)['0'], undefined, '不该登记不存在的文件');
  assert.equal((await summarizeApkg(apkg)).noteCount, 3, '文字卡仍然导出');
});

// ---------------------------------------------------------------- 复习进度

test('scheduleFor：无状态即新卡，due 为队列位置', () => {
  const s = scheduleFor(null, 1000, 7);
  assert.deepEqual(
    { type: s.type, queue: s.queue, due: s.due, reps: s.reps },
    { type: 0, queue: 0, due: 7, reps: 0 },
  );
});

test('scheduleFor：复习卡映射为 type=2/queue=2，S/D 写进 data', () => {
  const crtSec = Math.floor(NOW.getTime() / 1000);
  const last = new Date(NOW.getTime() - 3 * DAY);
  const due = new Date(NOW.getTime() + 9 * DAY);
  const s = scheduleFor(
    { state: 'review', stability: 12.34567, difficulty: 4.5678, reps: 5, lapses: 1, lastReview: last, due },
    crtSec,
    1,
  );
  assert.equal(s.type, 2);
  assert.equal(s.queue, 2);
  assert.equal(s.ivl, 12, '间隔按 due - last 反推');
  assert.equal(s.due, 9, 'due 是建库日算起的天数');
  assert.equal(s.reps, 5);
  assert.equal(s.lapses, 1);
  const data = JSON.parse(s.data);
  assert.equal(data.s, 12.3457, '稳定性保留 4 位，与 Anki 一致');
  assert.equal(data.d, 4.568, '难度保留 3 位，与 Anki 一致');
  assert.equal(data.lrt, Math.floor(last.getTime() / 1000));
});

test('historyFor：没有真实评分就不编 revlog', () => {
  const last = new Date(NOW.getTime() - 3 * DAY);
  const base = {
    state: 'review', stability: 8, difficulty: 4, reps: 3, lapses: 0,
    lastReview: last, due: new Date(NOW.getTime() + 5 * DAY),
  };
  assert.deepEqual(historyFor(undefined, base), [], '不知道评了几档就不能写历史');
  assert.deepEqual(historyFor([], base), [], '空历史同样不该编');

  const rows = historyFor(undefined, { ...base, lastGrade: 4 });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].ease, 4);
  assert.equal(rows[0].kind, 1, '复习卡作答前的状态是 review → type=1');
  assert.equal(rows[0].ivl, 8);
  assert.equal(rows[0].factor, revlogFactorOf(4), 'FSRS 难度要压成 0.1–1.1 再乘 1000');
});

test('scheduleFor：复习卡 overdue 时 due 不出现负数', () => {
  const crtSec = Math.floor(NOW.getTime() / 1000);
  const last = new Date(NOW.getTime() - 30 * DAY);
  const due = new Date(NOW.getTime() - 10 * DAY);
  const s = scheduleFor(
    { state: 'review', stability: 5, difficulty: 5, reps: 2, lapses: 0, lastReview: last, due },
    crtSec,
    1,
  );
  assert.equal(s.due, 0, '逾期卡按「今天到期」处理');
});

test('scheduleFor：学习卡映射为 type=1/queue=1，due 是 unix 秒', () => {
  const last = new Date(NOW.getTime() - 60000);
  const due = new Date(NOW.getTime() + 9 * 60000);
  const s = scheduleFor(
    { state: 'learning', step: 0, stability: 2, difficulty: 4, reps: 1, lapses: 0, lastReview: last, due, lastGrade: 3 },
    0,
    1,
  );
  assert.equal(s.type, 1);
  assert.equal(s.queue, 1);
  assert.equal(s.due, Math.floor(due.getTime() / 1000), '学习卡 due 必须是时间戳');
  assert.equal(s.left, 1, '还剩 1 个学习步骤');
  assert.equal(s.ivl, 0, '学习卡的 cells.ivl 恒为 0');
});

test('scheduleFor：重学循环里的卡是 type=3，不是 type=1', () => {
  const last = new Date(NOW.getTime() - 60000);
  const due = new Date(NOW.getTime() + 9 * 60000);
  const s = scheduleFor(
    {
      state: 'learning', relearn: true, step: 0, stability: 2, difficulty: 4,
      reps: 3, lapses: 1, lastReview: last, due, lastGrade: 1,
    },
    0,
    1,
  );
  assert.equal(s.type, 3, 'Anki 用 CardType::Relearn(3) 区分重学');
  assert.equal(s.queue, 1, '重学卡与学习卡同在 queue=1');
});

test('historyFor：学习步骤用负秒数，重学前的记录标 type=2', () => {
  const at = new Date('2026-11-20T00:00:00Z');
  const rows = historyFor(
    [
      {
        at: at.toISOString(), grade: 3,
        stateBefore: null, state: 'learning',
        prevIntervalDays: 0, prevIntervalMinutes: 0,
        intervalDays: 10 / 1440, intervalMinutes: 10,
        difficulty: 4,
      },
      {
        at: new Date(at.getTime() + 600000).toISOString(), grade: 3,
        stateBefore: 'learning', state: 'review',
        prevIntervalDays: 0, prevIntervalMinutes: 10,
        intervalDays: 5, intervalMinutes: null,
        difficulty: 4,
      },
      {
        at: new Date(at.getTime() + 5 * DAY).toISOString(), grade: 1,
        stateBefore: 'review', state: 'learning',
        prevIntervalDays: 5, prevIntervalMinutes: 5 * 1440,
        intervalDays: 10 / 1440, intervalMinutes: 10,
        difficulty: 6,
      },
    ],
    null,
  );

  assert.equal(rows.length, 3);
  assert.equal(rows[0].ivl, -600, '学习步骤写负秒数');
  assert.equal(rows[0].kind, 0, '新卡（作答前没有状态）算学习');
  assert.equal(rows[0].factor, 0, '学习阶段没有 FSRS 难度可写');

  assert.equal(rows[1].ivl, 5, '毕业后写天数');
  assert.equal(rows[1].kind, 0, '作答前还在 learning → 仍算学习记录');
  assert.equal(rows[1].factor, revlogFactorOf(4));

  assert.equal(rows[2].ivl, -600, '遗忘后回到分钟级步骤');
  assert.equal(rows[2].kind, 1, '作答前是 review → 这条是复习记录（type 由前态决定）');
  assert.equal(rows[2].lastIvl, 5, 'lastIvl 是上一次的天级间隔');
});

test('revlogKindOf：新卡首次按 Again 不算重学', () => {
  assert.equal(revlogKindOf(null, false), 0, '新卡第一次作答就是学习');
  assert.equal(revlogKindOf('learning', false), 0, '学习步骤里也是学习');
  assert.equal(revlogKindOf('review', false), 1, '复习卡作答即复习');
  assert.equal(revlogKindOf('learning', true), 2, '重学循环里是重学');
  assert.equal(revlogKindOf('review', true), 1, '前态是 review 时仍按复习算');
});

test('revlogFactorOf：FSRS 难度压到 0.1–1.1 区间', () => {
  assert.equal(revlogFactorOf(1), 100);
  assert.equal(revlogFactorOf(5), 544);
  assert.equal(revlogFactorOf(10), 1100);
  assert.equal(revlogFactorOf(undefined), 0, '没有难度就写 0，与 SM-2 学习记录一致');
  assert.equal(revlogFactorOf(11), 0, '越界同样退化为 0');
});

test('historyFor：把作答耗时写进 revlog.time，并封顶 60 秒', () => {
  const at = new Date('2026-11-20T00:00:00Z');
  const rec = (elapsedMs) => ({
    at: at.toISOString(), grade: 3,
    stateBefore: 'review', state: 'review',
    prevIntervalDays: 2, prevIntervalMinutes: 2 * 1440,
    intervalDays: 5, intervalMinutes: null,
    difficulty: 4, elapsedMs,
  });

  assert.equal(historyFor([rec(3200)], null)[0].time, 3200, '毫秒原样写入');
  assert.equal(historyFor([rec(90000)], null)[0].time, 60000, 'Anki 封顶 60 秒');
  assert.equal(historyFor([rec(null)], null)[0].time, 0, '没有耗时写 0');
  assert.equal(historyFor([rec(-5)], null)[0].time, 0, '负值退化为 0');
  assert.equal(historyFor([rec(12.6)], null)[0].time, 13, '取整到毫秒');
});

test('导出时带上状态：cards 与 revlog 都反映既有进度', async () => {
  const state = new Map([
    [
      cardKey('bargain', 's1', 'recall'),
      {
        state: 'review',
        stability: 10,
        difficulty: 4,
        reps: 4,
        lapses: 0,
        lastGrade: 3,
        lastReview: new Date(NOW.getTime() - 2 * DAY),
        due: new Date(NOW.getTime() + 8 * DAY),
      },
    ],
  ]);

  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW, state });
  const s = await summarizeApkg(apkg);

  const reviewed = s.cards.filter((c) => c.type === 2);
  assert.equal(reviewed.length, 1, '只有带状态的卡是复习卡');
  assert.equal(reviewed[0].ivl, 10);
  assert.equal(reviewed[0].data.s, 10);
  assert.equal(s.revlogCount, 1, '复习历史要写一条 revlog');
  assert.equal(s.revlog[0].type, 1);

  // 复习卡对应的 note 必须是 recall 那张
  const noteNid = s.notes.find((n) => n.tags.includes('dp::recall'));
  assert.ok(noteNid);

  const others = s.cards.filter((c) => c.type === 0);
  assert.equal(others.length, 2, '没状态的卡仍是新卡');
  assert.deepEqual(others.map((c) => c.queue), [0, 0]);
  assert.deepEqual(others.map((c) => c.due), [1, 2], '新卡按队列位置排');
});

test('revlog 主键在时间戳相同的情况下仍唯一', async () => {
  // 三条卡都在同一毫秒复习过：revlog.id 是毫秒时间戳且为主键，必须顺延
  const at = new Date('2026-11-20T00:00:00Z');
  const mk = (type) => ({
    state: 'review', stability: 3, difficulty: 4, reps: 1, lapses: 0,
    lastGrade: 3, lastReview: at, due: new Date(at.getTime() + 3 * DAY),
  });
  const entry2 = structuredClone(entry);
  const cards2 = structuredClone(cardsDoc);
  const state = new Map([
    [cardKey('bargain', 's1', 'recall'), mk('recall')],
    [cardKey('bargain', 's1', 'collocation'), mk('collocation')],
    [cardKey('bargain', 's1', 'production'), mk('production')],
  ]);

  const apkg = await buildApkg([{ entry: entry2, cards: cards2 }], { now: NOW, state });
  const s = await summarizeApkg(apkg);
  assert.equal(s.revlog.length, 3);
  assert.equal(new Set(s.revlog.map((r) => r.id)).size, 3, 'revlog 主键不能撞');
  for (const r of s.revlog) assert.ok(r.id >= at.getTime());
});

// ---------------------------------------------------------------- 库结构

test('buildApkg 产出合法 ZIP，内含 collection.anki2', async () => {
  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW });
  const { files, dbBytes } = inspectApkg(apkg);
  assert.ok(files.includes('collection.anki2'));
  assert.equal(dbBytes.subarray(0, 15).toString('latin1'), 'SQLite format 3');
});

test('导出的库：schema、版本、条数正确', async () => {
  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW });
  const s = await summarizeApkg(apkg);

  for (const t of ['col', 'notes', 'cards', 'revlog', 'graves']) {
    assert.ok(s.tables.includes(t), `缺少表 ${t}`);
  }
  assert.equal(s.ver, 11, 'legacy schema 版本应为 11');
  assert.equal(s.noteCount, 3);
  assert.equal(s.cardCount, 3);
});

test('导出的库：牌组与模型可反序列化', async () => {
  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW, deckName: '测试牌组' });
  const s = await summarizeApkg(apkg);

  const decks = Object.values(s.decks);
  assert.equal(decks.length, 1);
  assert.equal(decks[0].name, '测试牌组');

  for (const m of Object.values(s.models)) {
    assert.ok(m.css.includes('.dp-ans'));
    assert.ok(m.css.includes('.dp-audio'), 'CSS 要有音频样式');
  }
});

test('导出的库：新卡进入学习队列且 due 唯一递增', async () => {
  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW });
  const s = await summarizeApkg(apkg);
  const dues = s.cards.map((c) => c.due);
  assert.deepEqual(dues, [1, 2, 3]);
  for (const c of s.cards) {
    assert.equal(c.type, 0, 'type=0 表示新卡');
    assert.equal(c.queue, 0, 'queue=0 表示新卡队列');
  }
});

test('导出的库：notes 与 cards 一一对应，tags 带前导/尾随空格', async () => {
  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW });
  const s = await summarizeApkg(apkg);
  assert.equal(s.notes.length, s.cards.length);
  for (const n of s.notes) {
    assert.ok(n.tags.startsWith(' ') && n.tags.endsWith(' '), 'Anki 要求 tags 前后有空格');
    assert.equal(n.flds.split('\x1f').length, MODEL_FIELDS.length);
    assert.ok(n.csum > 0, 'csum 必须非零');
  }
});

test('sfld 为词头，保证按字母排序', async () => {
  const apkg = await buildApkg([{ entry, cards: cardsDoc }], { now: NOW });
  const s = await summarizeApkg(apkg);
  for (const n of s.notes) assert.equal(n.sfld, 'bargain');
  for (const m of Object.values(s.models)) {
    assert.equal(m.flds[m.sortf].name, 'FrontWord');
  }
});

test('空输入抛错', async () => {
  await assert.rejects(() => buildApkg([], { now: NOW }), /没有可导出的卡片/);
  await assert.rejects(() => buildApkg([{ entry, cards: { cards: [] } }], { now: NOW }), /没有可导出的卡片/);
});

test('多词条合并导出：重复词条去重，note 数不翻倍', async () => {
  const apkg = await buildApkg([
    { entry, cards: cardsDoc },
    { entry, cards: cardsDoc },
  ], { now: NOW });
  const s = await summarizeApkg(apkg);
  assert.equal(s.noteCount, 3, '重复词条应去重');
});
