/**
 * .apkg 生成（Anki 2.1 兼容，legacy schema 11 + SQLite）。
 *
 * 布局（与 genanki 一致，Anki 全版本可导入）：
 *   collection.anki2   SQLite 库：col / notes / cards / revlog / graves
 *   media              JSON 清单：{"0": "dicplus-bargain-brE.mp3", ...}
 *   0, 1, 2 …          音频等媒体，文件名按清单编号存放
 *
 * 设计取舍：
 *  - 不写 meta 文件：Anki 会走 legacy 路径，用 col.ver=11 判版本并自动升级，
 *    兼容性最好；第三方生成器（genanki）同样如此。
 *  - 一道 JSON 卡 = 一条 note = 一张 card，各自独立调度。
 *  - guid 由「词头+义项+题型」派生，重复导入是更新而非新增。
 *  - 三种题型各一个 note type（模型）：题面差异是结构差异，不该靠模板里的
 *    条件与「是否显示词头」的开关字段模拟。见 docs/anki-export.md。
 *  - 已有复习进度按 Anki 的 cards/revlog 语义写入，导入后接着原来的进度走。
 */

import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { extname, isAbsolute, join } from 'node:path';
import { readFile, rm } from 'node:fs/promises';
import { zipSync, unzipSync } from './zip.js';
import { cardKey } from '../deck.js';
import { interferenceTextFor } from '../core/contrast.js';

const DEFAULT_DECK_ID = 1721000000001;
const DEFAULT_MODEL_ID = 1721000000002;
const FIELD_SEP = '\x1f';
const DAY = 86400000;

/** 题型顺序即模板/模型顺序，ord 由此确定 */
export const CARD_TYPES = Object.freeze(['recall', 'collocation', 'production']);

const sha1 = (s) => createHash('sha1').update(s, 'utf8').digest('hex');
const stripHtml = (s) => String(s ?? '').replace(/<[^>]*>/g, '');

/** Anki 的 csum：排序字段去 HTML 后 sha1 的前 8 位十六进制，按整数存 */
function fieldChecksum(text) {
  return parseInt(sha1(stripHtml(text)).slice(0, 8), 16);
}

/** 稳定 note id：同一词头+义项+题型永远得到同一 id */
function stableId(seed) {
  return parseInt(sha1(seed).slice(0, 12), 16);
}

const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const TYPE_LABEL = { recall: '主动回忆', collocation: '搭配填空', production: '产出造句' };

// ---------------------------------------------------------------- 模型定义

/**
 * 字段表。三种题型共用同一套字段，模型只差模板。
 *
 * 没有 ShowWord：拆模板之后「正面是否显示词头」由模板决定，
 * 不再需要一个开关字段。FrontWord 仍然始终存词头——`sfld`（排序字段）
 * 必须与模型声明的 `sortf` 一致，留空会让 Anki 按空值排序。
 */
export const MODEL_FIELDS = [
  'FrontWord',
  'Phonetic',
  'Prompt',
  'Answer',
  'Detail',
  'Distractors',
  'Grading',
  'Source',
  'Audio',
];

/** 字段下标，避免模板/写入两边各写一份魔法数字 */
const F = Object.freeze(
  Object.fromEntries(MODEL_FIELDS.map((name, i) => [name, i])),
);

/** 题型 → 模型 id。稳定派生，重复导入时同一张卡仍落在同一个模型里。 */
export function modelIdFor(type) {
  const ord = CARD_TYPES.indexOf(type);
  if (ord < 0) throw new RangeError(`未知题型：${type}`);
  return DEFAULT_MODEL_ID + ord;
}

const CSS = `
.card { font-family: "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
        font-size: 18px; line-height: 1.6; color: #1b1b1f; text-align: left;
        max-width: 720px; margin: 0 auto; padding: 12px 4px; }
.nightMode .card { color: #e6e6e6; }
.dp-hw { font-size: 30px; font-weight: 700; letter-spacing: .2px; }
.dp-ipa { font-size: 17px; font-weight: 400; color: #6b6b76; margin-left: .5em; }
.dp-audio { margin-top: 6px; }
.dp-q { margin-top: 12px; font-size: 19px; }
.dp-ans { margin-top: 14px; font-size: 24px; font-weight: 700; color: #0b6e4f; }
.nightMode .dp-ans { color: #4ade80; }
.dp-detail { margin-top: 10px; color: #3c3c46; }
.nightMode .dp-detail { color: #b9b9c4; }
.dp-dist { margin-top: 14px; padding: 10px 12px; border-left: 3px solid #d9a441;
           background: #fdf7e8; border-radius: 4px; font-size: 15px; }
.nightMode .dp-dist { background: #2a2519; }
.dp-dist b { color: #8a5a00; }
.nightMode .dp-dist b { color: #e8b64c; }
.dp-grade { margin-top: 10px; font-size: 14px; color: #6b6b76; }
.dp-src { margin-top: 16px; font-size: 12px; color: #9a9aa6; }
hr#answer { border: 0; border-top: 1px solid #ddd; margin: 16px 0; }
`;

const FMT_WORD = `<div class="dp-hw">{{FrontWord}}<span class="dp-ipa">{{Phonetic}}</span></div>
{{#Audio}}<div class="dp-audio">{{Audio}}</div>{{/Audio}}`;

const FMT_BACK_TAIL = `{{#Detail}}<div class="dp-detail">{{Detail}}</div>{{/Detail}}
{{#Distractors}}<div class="dp-dist">{{Distractors}}</div>{{/Distractors}}
{{#Grading}}<div class="dp-grade">{{Grading}}</div>{{/Grading}}
{{#Source}}<div class="dp-src">{{Source}}</div>{{/Source}}`;

/** 主动回忆：正面只有题目，词头就是答案 */
const RECALL_QFMT = `<div class="dp-q">{{Prompt}}</div>`;

const RECALL_AFMT = `{{FrontSide}}
<hr id="answer">
<div class="dp-ans">{{Answer}}</div>
{{#Audio}}<div class="dp-audio">{{Audio}}</div>{{/Audio}}
${FMT_BACK_TAIL}`;

/** 搭配填空 / 产出造句：正面给词与音标，题目里才有语境 */
const CONTEXT_QFMT = `${FMT_WORD}
<div class="dp-q">{{Prompt}}</div>`;

const CONTEXT_AFMT = `{{FrontSide}}
<hr id="answer">
<div class="dp-ans">{{Answer}}</div>
${FMT_BACK_TAIL}`;

const TMPL = {
  recall: { name: '主动回忆', qfmt: RECALL_QFMT, afmt: RECALL_AFMT },
  collocation: { name: '搭配填空', qfmt: CONTEXT_QFMT, afmt: CONTEXT_AFMT },
  production: { name: '产出造句', qfmt: CONTEXT_QFMT, afmt: CONTEXT_AFMT },
};

function buildModel(type, now = new Date()) {
  const mod = Math.floor(now.getTime() / 1000);
  return {
    id: modelIdFor(type),
    name: `DicPlus 记忆卡 · ${TYPE_LABEL[type]}`,
    type: 0,
    mod,
    usn: 0,
    // 排序字段用 FrontWord：它始终存词头，sfld/csum 因此与 sortf 一致，
    // 词条按字母排序、重复导入也可正确识别。
    sortf: F.FrontWord,
    did: DEFAULT_DECK_ID,
    tmpls: [
      {
        name: TMPL[type].name,
        ord: 0,
        qfmt: TMPL[type].qfmt,
        afmt: TMPL[type].afmt,
        bqfmt: '',
        bafmt: '',
        did: null,
        bfont: '',
        bsize: 0,
      },
    ],
    flds: MODEL_FIELDS.map((name, ord) => ({
      name,
      ord,
      sticky: false,
      rtl: false,
      font: 'Arial',
      size: 20,
      media: [],
    })),
    css: CSS.trim(),
    latexPre: '\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n',
    latexPost: '\\end{document}',
    latexsvg: false,
    // req 的第 3 项是「必须非空的字段下标」。题目是三种题型唯一的共同必填项，
    // 用它生成而不是用 FrontWord——FrontWord 永远非空，失去区分意义。
    req: [[0, 'any', [F.Prompt]]],
    tags: [],
    vers: [],
  };
}

/** 三个模型，按题型索引 */
export function buildModels(now = new Date()) {
  return Object.fromEntries(CARD_TYPES.map((t) => [String(modelIdFor(t)), buildModel(t, now)]));
}

function buildDeck(deckName, now) {
  const mod = Math.floor(now.getTime() / 1000);
  return {
    [String(DEFAULT_DECK_ID)]: {
      id: DEFAULT_DECK_ID,
      name: deckName,
      desc: '记忆导向的英汉双语词典 · 由 DicPlus 生成',
      mod,
      usn: 0,
      collapsed: false,
      browserCollapsed: false,
      newToday: [0, 0],
      revToday: [0, 0],
      lrnToday: [0, 0],
      timeToday: [0, 0],
      conf: 1,
      dyn: 0,
      extendNew: 0,
      extendRev: 0,
    },
  };
}

const CONF = {
  nextPos: 1,
  estTimes: true,
  activeDecks: [DEFAULT_DECK_ID],
  sortType: 'noteFld',
  timeLim: 0,
  sortBackwards: false,
  addToCur: true,
  curDeck: DEFAULT_DECK_ID,
  newBury: true,
  newSpread: 0,
  dueCounts: true,
  curModel: modelIdFor('recall'),
  collapseTime: 1200,
};

const DCONF = {
  1: {
    id: 1,
    name: 'Default',
    mod: 0,
    usn: 0,
    maxTaken: 60,
    autoplay: true,
    timer: 0,
    replayq: true,
    dyn: false,
    new: {
      delays: [1, 10],
      ints: [1, 4, 7],
      initialFactor: 2500,
      order: 1,
      perDay: 20,
      bury: true,
      separate: true,
    },
    rev: {
      perDay: 200,
      ease4: 1.3,
      fuzz: 0.05,
      minSpace: 1,
      ivlFct: 1,
      maxIvl: 36500,
      bury: true,
      hardFactor: 1.2,
    },
    lapse: {
      delays: [10],
      mult: 0,
      minInt: 1,
      leechFails: 8,
      leechAction: 0,
    },
  },
};

// ---------------------------------------------------------------- 内容映射

function renderDistractors(distractors) {
  if (!Array.isArray(distractors) || distractors.length === 0) return '';
  const items = distractors
    .map((d) => {
      const word = escapeHtml(d.word);
      return d.why_wrong
        ? `<div>✗ <b>${word}</b> — ${escapeHtml(d.why_wrong)}</div>`
        : `<div>✗ <b>${word}</b></div>`;
    })
    .join('');
  return `<div>干扰项（为什么错）</div>${items}`;
}

function renderDetail(entry, senseId) {
  const sense = entry?.senses?.find((s) => s.id === senseId) ?? entry?.senses?.[0];
  if (!sense) return '';
  const parts = [`<div>${escapeHtml(sense.pos)} ${escapeHtml(sense.definition_zh)}</div>`];
  const ex = sense.examples?.[0];
  if (ex) parts.push(`<div>例：${escapeHtml(ex.en)}</div><div>　　${escapeHtml(ex.zh)}</div>`);
  if (sense.chunks?.length) {
    parts.push(`<div>搭配：${sense.chunks.map((c) => `<code>${escapeHtml(c)}</code>`).join('、')}</div>`);
  }
  // 只取与本义项相关的易错提示。选取规则收在 src/core/contrast.js，
  // 终端（ui.js）与导出（这里）共用同一条：多义词的负迁移是按义项分开的，
  // 随便取第一条会把「折扣」的坑贴到「协议」的卡上。
  const denote = interferenceTextFor(entry, senseId);
  if (denote) {
    parts.push(`<div>易错：${escapeHtml(denote)}</div>`);
  }
  return parts.join('');
}

function renderGrading(card) {
  const g = card?.grading;
  if (!Array.isArray(g) || g.length === 0) return '';
  return `评分要点：${g.map((x) => escapeHtml(x)).join(' · ')}`;
}

/**
 * 一张 JSON 卡 → 一条 note。
 * Audio 字段留空，等 prepareMedia 填 `[sound:...]`（那时才知道媒体文件名）。
 */
export function noteFromCard(entry, card) {
  const senseId = card.sense_id ?? entry.senses?.[0]?.id ?? 's1';
  const type = card.type ?? 'recall';
  if (!CARD_TYPES.includes(type)) throw new RangeError(`未知题型：${type}`);

  const fields = [];
  fields[F.FrontWord] = escapeHtml(entry.headword);
  fields[F.Phonetic] = escapeHtml(entry.phonetics?.brE ?? '');
  fields[F.Prompt] = escapeHtml(card.prompt ?? '');
  fields[F.Answer] = escapeHtml(card.answer ?? '');
  fields[F.Detail] = renderDetail(entry, senseId);
  fields[F.Distractors] = renderDistractors(card.distractors);
  fields[F.Grading] = renderGrading(card);
  fields[F.Source] = escapeHtml(
    `DicPlus · ${entry.headword} / ${senseId} · ${TYPE_LABEL[type] ?? type}`,
  );
  fields[F.Audio] = '';

  return {
    guid: sha1(`${entry.headword}|${senseId}|${type}`).slice(0, 10),
    mid: modelIdFor(type),
    tags: ['DicPlus', `dp::${type}`, `dp::cefr-${entry.frequency?.cefr ?? 'NA'}`],
    fields,
    sortField: entry.headword,
    type,
    senseId,
    headword: entry.headword,
    /** 待打包的音频路径（相对 mediaDir 或绝对路径） */
    audio: entry.phonetics?.audio ?? {},
    /** 复习状态的键，与 data/state 里的文件名同源 */
    key: cardKey(entry.headword, senseId, type),
  };
}

/** 从 entry + cards 文件生成 note 列表 */
export function buildNotes(entry, cardsDoc) {
  const list = Array.isArray(cardsDoc) ? cardsDoc : (cardsDoc?.cards ?? []);
  const senseId = cardsDoc?.sense_id;
  return list.map((card) => noteFromCard(entry, { ...card, sense_id: card.sense_id ?? senseId }));
}

// ---------------------------------------------------------------- 媒体

const AUDIO_LOCALES = ['brE', 'amE'];

/** 媒体文件名：稳定、扁平、可读，且不会因为源目录不同而重名 */
export function mediaFilename(headword, locale, srcPath) {
  const ext = (extname(String(srcPath)) || '.mp3').toLowerCase();
  const slug = String(headword)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `dicplus-${slug}-${locale}${ext}`;
}

/**
 * 收集媒体文件并回填 Audio 字段。
 *
 * 文件名从词头派生，所以两个词条引用同一份音频也只打包一次；
 * 相对路径按 mediaDir 解析；URL 不下载，记为告警（离线导出不该偷偷联网）；
 * 文件缺失只告警，不中断：缺音频不影响文字卡，硬失败反而挡住整库导出。
 *
 * 注意 ZIP 里的条目名是 `0`、`1`…（Anki 约定的编号），真实文件名只出现在
 * `media` 清单里。直接把真实文件名当条目名，Anki 会找不到音频。
 *
 * @param {Array<object>} notes
 * @param {{mediaDir?: string, warn?: (msg: string) => void}} [opts]
 * @returns {Promise<{files: Array<{name: string, data: Buffer}>, mapping: Record<string, string>,
 *                    entryNames: string[]}>}
 */
export async function prepareMedia(notes, opts = {}) {
  const { mediaDir = '.', warn = () => {} } = opts;
  const files = [];
  /** 真实文件名 → 编号（同一份音频被多张卡引用时复用） */
  const indexByName = new Map();
  const entryNames = [];
  const warned = new Set();

  const warnOnce = (key, msg) => {
    if (warned.has(key)) return;
    warned.add(key);
    warn(msg);
  };

  const register = async (headword, locale, src) => {
    const filename = mediaFilename(headword, locale, src);
    const known = indexByName.get(filename);
    if (known !== undefined) return filename;

    if (/^[a-z]+:\/\//i.test(src)) {
      warnOnce(`url|${filename}`, `${headword} 的 ${locale} 音频是 URL，离线导出不下载：${src}`);
      return null;
    }
    const full = isAbsolute(src) ? src : join(mediaDir, src);
    let data;
    try {
      data = await readFile(full);
    } catch {
      warnOnce(`missing|${filename}`, `${headword} 的 ${locale} 音频找不到，已跳过：${full}`);
      return null;
    }
    indexByName.set(filename, files.length);
    files.push({ name: String(indexByName.get(filename)), data });
    entryNames.push(filename);
    return filename;
  };

  for (const note of notes) {
    const tags = [];
    for (const locale of AUDIO_LOCALES) {
      const src = note.audio?.[locale];
      if (!src) continue;
      const filename = await register(note.headword, locale, src);
      if (filename) tags.push(`[sound:${filename}]`);
    }
    if (tags.length > 0) note.fields[F.Audio] = tags.join('');
  }

  const mapping = Object.fromEntries(entryNames.map((name, i) => [String(i), name]));
  return { files, mapping, entryNames };
}

// ---------------------------------------------------------------- 调度映射

/** FSRS 学习步骤：与 src/fsrs.js 的 DEFAULT_LEARNING_STEPS 对齐（单步 10 分钟） */
const LEARNING_STEP_MINUTES = 10;

/**
 * 把本地复习状态翻译成 Anki 的 cards 取值。
 *
 * 关键语义（Anki 官方 schema）：
 *  - 复习卡 type=2 / queue=2，`due` 是「自建库日算起的天数」，`ivl` 是天数；
 *  - 学习卡 type=1 / queue=1，`due` 是 unix 秒，`left` 是剩余步骤数；
 *  - 新卡 type=0 / queue=0，`due` 是队列位置。
 *  - FSRS 的 S/D 存在 `cards.data` 的 JSON 里（`s` / `d` / `lrt`），
 *    这是 Anki 自己也用的字段，导入后 FSRS 调度能无缝接上。
 *
 * 这里只产出「当前状态」，不产出历史——revlog 由 historyFor 单独生成。
 *
 * @param {object|null} state data/state 里的 srs card
 * @param {number} crtSec 建库时间（秒），复习卡的 due 以此为原点
 * @param {number} fallbackDue 新卡的队列位置
 */
export function scheduleFor(state, crtSec, fallbackDue) {
  if (!state || !state.lastReview) {
    return { type: 0, queue: 0, due: fallbackDue, ivl: 0, factor: 0, reps: 0, lapses: 0, left: 0, data: '' };
  }

  const last = new Date(state.lastReview);
  const due = new Date(state.due ?? last);
  const reps = Number(state.reps ?? 0);
  const lapses = Number(state.lapses ?? 0);
  const s = Number(state.stability);
  const d = Number(state.difficulty);

  if (state.state === 'review' && s > 0 && d >= 1) {
    const ivl = Math.max(1, Math.round((due.getTime() - last.getTime()) / DAY));
    const dayNum = Math.max(0, Math.round((due.getTime() - crtSec * 1000) / DAY));
    return {
      type: 2,
      queue: 2,
      due: dayNum,
      ivl,
      factor: 2500,
      reps,
      lapses,
      left: 0,
      // Anki 自己也会把 s 保留 4 位、d 保留 3 位
      data: JSON.stringify({
        s: Number(s.toFixed(4)),
        d: Number(d.toFixed(3)),
        lrt: Math.floor(last.getTime() / 1000),
      }),
    };
  }

  // 学习阶段：due 必须是 unix 秒，否则 Anki 会把它当成第 N 天。
  // 重学循环里的卡在 Anki 是 CardType::Relearn(3)，不是 Learn(1)——两者
  // 的队列相同（queue=1），但 type 决定统计口径与「重学」计数。
  return {
    type: state.relearn ? 3 : 1,
    queue: 1,
    due: Math.floor(due.getTime() / 1000),
    ivl: 0,
    factor: 2500,
    reps,
    lapses,
    // 我们只配了一个学习步骤（10 分钟）：学习卡必然还剩这一步要走
    left: 1,
    data: JSON.stringify({ lrt: Math.floor(last.getTime() / 1000) }),
  };
}

/**
 * 把 FSRS 难度换算成 revlog 的 `factor`。
 *
 * Anki 在 FSRS 下的 `factor` 不是 SM-2 的 ease，而是把难度压到 0.1–1.1 再乘 1000：
 *   shifted = (D − 1) / 9 + 0.1
 * 所以 D=5 写 544，D=1 写 100，D=10 写 1100。这样 Anki 能用 `factor <= 100`
 * 之类的判断区分「FSRS 生成的记录」和「SM-2 记录」。
 */
export function revlogFactorOf(difficulty) {
  const d = Number(difficulty);
  if (!Number.isFinite(d) || d < 1 || d > 10) return 0;
  return Math.round(((d - 1) / 9 + 0.1) * 1000);
}

/**
 * revlog.type：由「作答前」的卡状态决定（Anki 用的是 current.revlog_kind()）。
 *
 *   0 学习（新卡 / 学习步骤）　1 复习　2 重学
 *
 * 注意不能用 lapses > 0 判断重学：新卡第一次就按 Again 也会 +lapse，
 * 但它从没毕业过，Anki 那边是学习而不是重学。
 */
export function revlogKindOf(stateBefore, relearning, isNew = false) {
  if (stateBefore === 'review') return 1;
  if (relearning && !isNew) return 2;
  return 0;
}

/**
 * revlog 的间隔字段：正数=天，负数=秒。
 *
 * 天数优先；不足一天就用分钟换算成负秒；都没有就 0（新卡上一次间隔就是 0）。
 */
function revlogInterval(days, minutes) {
  const d = Number(days);
  const m = Number(minutes);
  if (Number.isFinite(d) && d >= 1) return Math.round(d);
  if (Number.isFinite(m) && m > 0) return -Math.max(60, Math.round(m * 60));
  if (Number.isFinite(d) && d > 0) return -Math.max(1, Math.round(d * 86400));
  return 0;
}

/** Anki 的 revlog.time 单位是毫秒，且自己封顶 60 秒 */
const REVLOG_MAX_MS = 60000;

/**
 * 作答耗时。缺失时写 0（与 Anki 对「没记时间」的处理一致），
 * 超过 60 秒的截断到 60 秒——否则统计里的平均耗时会失真。
 */
function revlogTime(ms) {
  const v = Number(ms);
  if (!Number.isFinite(v) || v <= 0) return 0;
  return Math.min(REVLOG_MAX_MS, Math.round(v));
}

/**
 * 生成一张卡的 revlog 行。
 *
 * 数据来源优先级：
 *  1. `data/history` 的逐次记录——这才是完整曲线；
 *  2. 没有历史时，用状态里的 `lastGrade` 补一条；
 *  3. 都没有就不写 —— 编一条假评分会被 Anki 拿去算 retention
 *     并反过来优化 FSRS 参数，比少一条记录危害大得多。
 *
 * @param {Array<object>|undefined} records 该 key 的历史记录（按时间升序）
 * @param {object|null} state
 * @returns {Array<{at: Date, ease: number, ivl: number, lastIvl: number,
 *                  factor: number, kind: number, time: number}>}
 */
export function historyFor(records, state) {
  if (Array.isArray(records) && records.length > 0) {
    const rows = [];
    for (const r of records) {
      const at = new Date(r.at);
      const ease = Number(r.grade);
      if (Number.isNaN(at.getTime())) continue;
      if (!Number.isInteger(ease) || ease < 1 || ease > 4) continue;

      const after = r.state ?? 'learning';
      const before = r.stateBefore ?? null;

      rows.push({
        at,
        ease,
        ivl: revlogInterval(r.intervalDays, after === 'learning' ? r.intervalMinutes : null),
        lastIvl: revlogInterval(
          r.prevIntervalDays,
          before === 'learning' ? r.prevIntervalMinutes : null,
        ),
        factor: after === 'review' ? revlogFactorOf(r.difficulty) : 0,
        kind: revlogKindOf(before, r.relearnBefore ?? r.relearn ?? false, r.newBefore === true),
        time: revlogTime(r.elapsedMs),
      });
    }
    return rows;
  }

  const grade = Number(state?.lastGrade ?? state?.grade);
  if (!Number.isInteger(grade) || grade < 1 || grade > 4 || !state?.lastReview) return [];

  const last = new Date(state.lastReview);
  if (Number.isNaN(last.getTime())) return [];
  const due = new Date(state.due ?? last);
  const spanMs = Math.max(0, due.getTime() - last.getTime());

  if (state.state === 'review') {
    return [{
      at: last,
      ease: grade,
      ivl: Math.max(1, Math.round(spanMs / DAY)),
      // 只有一次作答可考时拿不到「上一次间隔」，留 0 比猜一个更安全
      lastIvl: 0,
      factor: revlogFactorOf(state.difficulty),
      kind: 1,
      // 状态里不存耗时（那是历史的职责），退化补录时只能写 0
      time: 0,
    }];
  }

  return [{
    at: last,
    ease: grade,
    ivl: -Math.max(60, Math.round(spanMs / 60000) * 60),
    lastIvl: 0,
    factor: 0,
    kind: revlogKindOf(null, Boolean(state.relearn)),
    time: 0,
  }];
}

// ---------------------------------------------------------------- SQLite

const SCHEMA = `
create table col (
    id integer primary key,
    crt integer not null,
    mod integer not null,
    scm integer not null,
    ver integer not null,
    dty integer not null,
    usn integer not null,
    ls integer not null,
    conf text not null,
    models text not null,
    decks text not null,
    dconf text not null,
    tags text not null
);
create table notes (
    id integer primary key,
    guid text not null,
    mid integer not null,
    mod integer not null,
    usn integer not null,
    tags text not null,
    flds text not null,
    sfld integer not null,
    csum integer not null,
    flags integer not null,
    data text not null
);
create table cards (
    id integer primary key,
    nid integer not null,
    did integer not null,
    ord integer not null,
    mod integer not null,
    usn integer not null,
    type integer not null,
    queue integer not null,
    due integer not null,
    ivl integer not null,
    factor integer not null,
    reps integer not null,
    lapses integer not null,
    left integer not null,
    odue integer not null,
    odid integer not null,
    flags integer not null,
    data text not null
);
create table revlog (
    id integer primary key,
    cid integer not null,
    usn integer not null,
    ease integer not null,
    ivl integer not null,
    lastIvl integer not null,
    factor integer not null,
    time integer not null,
    type integer not null
);
create table graves (
    usn integer not null,
    oid integer not null,
    type integer not null
);
create index ix_notes_usn on notes (usn);
create index ix_cards_usn on cards (usn);
create index ix_revlog_usn on revlog (usn);
create index ix_cards_nid on cards (nid);
create index ix_cards_sched on cards (did, queue, due);
create index ix_revlog_cid on revlog (cid);
create index ix_notes_csum on notes (csum);
`;

/** 写出 SQLite 并读回字节 */
async function buildCollectionBytes(notes, { deckName, now, state, history }) {
  const file = join(tmpdir(), `dicplus-${process.pid}-${Date.now()}.anki2`);
  const db = new DatabaseSync(file);

  try {
    db.exec(SCHEMA);

    // 2403 张卡逐条 insert 在 autocommit 下是 2403 次独立事务，每次都要落盘，
    // 实测整库导出 69 秒、其中 29 秒纯在等 fsync。这里是一次性导出，
    // 写完立刻读成字节、库文件随即删除，不需要崩溃恢复保证，
    // 所以关掉同步并合并成单个事务：同样的 2403 行从 29 秒降到 28 毫秒。
    // 只影响临时库，不影响目标 .apkg 的字节内容。
    db.exec('PRAGMA journal_mode = MEMORY');
    db.exec('PRAGMA synchronous = OFF');
    db.exec('BEGIN');

    const nowMs = now.getTime();
    const nowSec = Math.floor(nowMs / 1000);

    db.prepare(
      `insert into col (id, crt, mod, scm, ver, dty, usn, ls, conf, models, decks, dconf, tags)
       values (1, ?, ?, ?, 11, 0, 0, 0, ?, ?, ?, ?, '{}')`,
    ).run(
      nowSec,
      nowMs,
      nowMs,
      JSON.stringify(CONF),
      JSON.stringify(buildModels(now)),
      JSON.stringify(buildDeck(deckName, now)),
      JSON.stringify(DCONF),
    );

    const insertNote = db.prepare(
      `insert into notes (id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data)
       values (?, ?, ?, ?, -1, ?, ?, ?, ?, 0, '')`,
    );
    const insertCard = db.prepare(
      `insert into cards (id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data)
       values (?, ?, ?, 0, ?, -1, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?)`,
    );
    const insertRevlog = db.prepare(
      `insert into revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type)
       values (?, ?, -1, ?, ?, ?, ?, ?, ?)`,
    );

    let newPos = 0;
    const usedRevlogIds = new Set();

    notes.forEach((n) => {
      const nid = stableId(`note|${n.headword}|${n.senseId}|${n.type}`);
      const cid = stableId(`card|${n.headword}|${n.senseId}|${n.type}`);
      const tags = ` ${n.tags.join(' ')} `;
      insertNote.run(
        nid,
        n.guid,
        n.mid,
        nowSec,
        tags,
        n.fields.join(FIELD_SEP),
        n.sortField,
        fieldChecksum(n.fields[F.FrontWord] || n.sortField),
      );

      const sched = scheduleFor(state?.get(n.key) ?? null, nowSec, newPos + 1);
      if (sched.type === 0) newPos++;
      insertCard.run(
        cid,
        nid,
        DEFAULT_DECK_ID,
        nowSec,
        sched.type,
        sched.queue,
        sched.due,
        sched.ivl,
        sched.factor,
        sched.reps,
        sched.lapses,
        sched.left,
        sched.data,
      );

      for (const r of historyFor(history?.get(n.key), state?.get(n.key) ?? null)) {
        // revlog.id 是毫秒时间戳且为主键：同一毫秒答完两张卡时往后顺延，
        // 只挪几毫秒，Anki 用它算 lrt 时看不出差别。
        let rid = r.at.getTime();
        while (usedRevlogIds.has(rid)) rid++;
        usedRevlogIds.add(rid);
        insertRevlog.run(rid, cid, r.ease, r.ivl, r.lastIvl, r.factor, r.time ?? 0, r.kind);
      }
    });

    db.exec('COMMIT');

    db.close();
    return await readFile(file);
  } finally {
    try {
      db.close();
    } catch {
      /* 已关闭 */
    }
    await rm(file, { force: true });
  }
}

// ---------------------------------------------------------------- 导出

/**
 * 生成 .apkg 字节。
 * @param {Array<{entry: object, cards: object}>} items  entry + 对应 JSON 卡片文档
 * @param {{deckName?: string, now?: Date, state?: Map<string, object>,
 *          history?: Map<string, object[]>, mediaDir?: string,
 *          warn?: (msg: string) => void}} [opts]
 * @returns {Promise<Buffer>}
 */
export async function buildApkg(items, opts = {}) {
  const {
    deckName = 'DicPlus · 英汉记忆词典',
    now = new Date(),
    state = null,
    history = null,
    mediaDir = '.',
    warn = () => {},
  } = opts;

  const notes = [];
  const seen = new Set();
  for (const item of items) {
    for (const note of buildNotes(item.entry, item.cards)) {
      // 同一词条重复导入时，guid 相同 → 只保留第一份，避免主键冲突
      if (seen.has(note.guid)) continue;
      seen.add(note.guid);
      notes.push(note);
    }
  }
  if (notes.length === 0) throw new Error('没有可导出的卡片');

  const { files: mediaFiles, mapping } = await prepareMedia(notes, { mediaDir, warn });
  const dbBytes = await buildCollectionBytes(notes, { deckName, now, state, history });

  const entries = [
    { name: 'collection.anki2', data: dbBytes },
    // media 清单必须与编号文件成对出现；没有音频时写空对象，
    // 比「缺文件」更不容易让第三方导入器走异常分支。
    { name: 'media', data: JSON.stringify(mapping) },
    ...mediaFiles,
  ];
  return zipSync(entries, { now });
}

/** 读回 .apkg 做自检（测试与 CLI 共用） */
export function inspectApkg(buffer) {
  const files = unzipSync(buffer);
  const dbBuf = files.get('collection.anki2');
  if (!dbBuf) throw new Error('.apkg 中缺少 collection.anki2');
  return { files: [...files.keys()], dbBytes: dbBuf, archive: files };
}

/** 读回 media 清单（没有则为空对象） */
export function readMediaMap(archive) {
  const buf = archive.get('media');
  if (!buf) return {};
  return JSON.parse(buf.toString('utf8'));
}

/** 在内存中打开导出的库并汇总（需要临时文件，因为 node:sqlite 只接路径） */
export async function summarizeApkg(buffer) {
  const { dbBytes, archive } = inspectApkg(buffer);
  const file = join(tmpdir(), `dicplus-inspect-${process.pid}-${Date.now()}.anki2`);
  const { writeFile } = await import('node:fs/promises');
  await writeFile(file, dbBytes);
  const db = new DatabaseSync(file);
  try {
    const tables = db
      .prepare(`select name from sqlite_master where type='table' order by name`)
      .all()
      .map((r) => r.name);
    const noteCount = db.prepare('select count(*) as c from notes').get().c;
    const cardCount = db.prepare('select count(*) as c from cards').get().c;
    const revlogCount = db.prepare('select count(*) as c from revlog').get().c;
    const col = db.prepare('select ver, conf, models, decks from col where id = 1').get();
    return {
      tables,
      noteCount,
      cardCount,
      revlogCount,
      ver: col.ver,
      conf: JSON.parse(col.conf),
      models: JSON.parse(col.models),
      decks: JSON.parse(col.decks),
      media: readMediaMap(archive),
      notes: db
        .prepare(
          `select n.id as nid, n.guid, n.mid, n.tags, n.flds, n.sfld, n.csum,
                  c.due, c.type, c.queue, c.ord, c.ivl
             from notes n join cards c on c.nid = n.id
            order by c.due, n.id`,
        )
        .all(),
      cards: db
        .prepare(
          `select id, nid, did, ord, type, queue, due, ivl, factor, reps, lapses, left, data
             from cards order by due, id`,
        )
        .all()
        .map((c) => ({ ...c, data: c.data ? JSON.parse(c.data) : null })),
      revlog: db
        .prepare('select id, cid, ease, ivl, lastIvl, factor, type from revlog order by id')
        .all(),
    };
  } finally {
    db.close();
    await rm(file, { force: true });
  }
}
