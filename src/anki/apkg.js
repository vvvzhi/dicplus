/**
 * .apkg 生成（Anki 2.1 兼容，legacy schema 11 + SQLite）。
 *
 * 布局（与 genanki 一致，Anki 全版本可导入）：
 *   collection.anki2   SQLite 库：col / notes / cards / revlog / graves
 *
 * 设计取舍：
 *  - 不写 meta 文件：Anki 会走 legacy 路径，用 col.ver=11 判版本并自动升级，
 *    兼容性最好；第三方生成器（genanki）同样如此。
 *  - 一道 JSON 卡 = 一条 note = 一张 card，各自独立调度。
 *  - guid 由「词头+义项+题型」派生，重复导入是更新而非新增。
 */

import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFile, rm } from 'node:fs/promises';
import { zipSync, unzipSync } from './zip.js';

const DEFAULT_DECK_ID = 1721000000001;
const DEFAULT_MODEL_ID = 1721000000002;
const FIELD_SEP = '\x1f';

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

export const MODEL_FIELDS = [
  'FrontWord',
  'Phonetic',
  'Prompt',
  'Answer',
  'Detail',
  'Distractors',
  'Grading',
  'Source',
  'ShowWord',
];

const CSS = `
.card { font-family: "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
        font-size: 18px; line-height: 1.6; color: #1b1b1f; text-align: left;
        max-width: 720px; margin: 0 auto; padding: 12px 4px; }
.nightMode .card { color: #e6e6e6; }
.dp-hw { font-size: 30px; font-weight: 700; letter-spacing: .2px; }
.dp-ipa { font-size: 17px; font-weight: 400; color: #6b6b76; margin-left: .5em; }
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

const QFMT = `
{{#ShowWord}}
<div class="dp-hw">{{FrontWord}}<span class="dp-ipa">{{Phonetic}}</span></div>
{{/ShowWord}}
<div class="dp-q">{{Prompt}}</div>
`;

const AFMT = `
{{FrontSide}}
<hr id="answer">
<div class="dp-ans">{{Answer}}</div>
{{#Detail}}<div class="dp-detail">{{Detail}}</div>{{/Detail}}
{{#Distractors}}<div class="dp-dist">{{Distractors}}</div>{{/Distractors}}
{{#Grading}}<div class="dp-grade">{{Grading}}</div>{{/Grading}}
{{#Source}}<div class="dp-src">{{Source}}</div>{{/Source}}
`;

export function buildModel(now = new Date()) {
  const mod = Math.floor(now.getTime() / 1000);
  return {
    id: DEFAULT_MODEL_ID,
    name: 'DicPlus 记忆卡',
    type: 0,
    mod,
    usn: 0,
    // 排序字段用 FrontWord：它始终存词头（是否显示由 ShowWord 控制），
    // sfld/csum 因此与 sortf 一致，词条按字母排序、重复导入可正确识别。
    sortf: 0,
    did: DEFAULT_DECK_ID,
    tmpls: [
      {
        name: '回忆卡',
        ord: 0,
        qfmt: QFMT.trim(),
        afmt: AFMT.trim(),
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
    req: [[0, 'any', [2]]],
    tags: [],
    vers: [],
  };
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
  curModel: DEFAULT_MODEL_ID,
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
  const contrast = entry?.memory?.contrast ?? [];
  if (contrast[0]?.l1_interference) {
    parts.push(`<div>易错：${escapeHtml(contrast[0].l1_interference)}</div>`);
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
 * 主动回忆卡不显示词头（那就是答案），其余卡显示。
 */
export function noteFromCard(entry, card) {
  const senseId = card.sense_id ?? entry.senses?.[0]?.id ?? 's1';
  const type = card.type ?? 'recall';
  const showWord = type !== 'recall';

  const flds = [
    escapeHtml(entry.headword),
    escapeHtml(entry.phonetics?.brE ?? ''),
    escapeHtml(card.prompt ?? ''),
    escapeHtml(card.answer ?? ''),
    renderDetail(entry, senseId),
    renderDistractors(card.distractors),
    renderGrading(card),
    escapeHtml(`DicPlus · ${entry.headword} / ${senseId} · ${TYPE_LABEL[type] ?? type}`),
    showWord ? '1' : '',
  ];

  return {
    guid: sha1(`${entry.headword}|${senseId}|${type}`).slice(0, 10),
    mid: DEFAULT_MODEL_ID,
    tags: ['DicPlus', `dp::${type}`, `dp::cefr-${entry.frequency?.cefr ?? 'NA'}`],
    fields: flds,
    sortField: entry.headword,
    type,
    senseId,
    headword: entry.headword,
    card,
  };
}

/** 从 entry + cards 文件生成 note 列表 */
export function buildNotes(entry, cardsDoc) {
  const list = Array.isArray(cardsDoc) ? cardsDoc : (cardsDoc?.cards ?? []);
  const senseId = cardsDoc?.sense_id;
  return list.map((card) => noteFromCard(entry, { ...card, sense_id: card.sense_id ?? senseId }));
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
async function buildCollectionBytes(notes, { deckName, now }) {
  const file = join(tmpdir(), `dicplus-${process.pid}-${Date.now()}.anki2`);
  const db = new DatabaseSync(file);

  try {
    db.exec(SCHEMA);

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
      JSON.stringify({ [String(DEFAULT_MODEL_ID)]: buildModel(now) }),
      JSON.stringify(buildDeck(deckName, now)),
      JSON.stringify(DCONF),
    );

    const insertNote = db.prepare(
      `insert into notes (id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data)
       values (?, ?, ?, ?, -1, ?, ?, ?, ?, 0, '')`,
    );
    const insertCard = db.prepare(
      `insert into cards (id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data)
       values (?, ?, ?, 0, ?, -1, 0, 0, ?, 0, 0, 0, 0, 0, 0, 0, 0, '')`,
    );

    notes.forEach((n, i) => {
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
        fieldChecksum(n.fields[0] || n.sortField),
      );
      // 新卡 due = 队列位置，从 1 开始
      insertCard.run(cid, nid, DEFAULT_DECK_ID, nowSec, i + 1);
    });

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
 * @param {{deckName?: string, now?: Date}} [opts]
 * @returns {Promise<Buffer>}
 */
export async function buildApkg(items, opts = {}) {
  const { deckName = 'DicPlus · 英汉记忆词典', now = new Date() } = opts;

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

  const dbBytes = await buildCollectionBytes(notes, { deckName, now });
  return zipSync([{ name: 'collection.anki2', data: dbBytes }], { now });
}

/** 读回 .apkg 做自检（测试与 CLI 共用） */
export function inspectApkg(buffer) {
  const files = unzipSync(buffer);
  const dbBuf = files.get('collection.anki2');
  if (!dbBuf) throw new Error('.apkg 中缺少 collection.anki2');
  return { files: [...files.keys()], dbBytes: dbBuf };
}

/** 在内存中打开导出的库并汇总（需要临时文件，因为 node:sqlite 只接路径） */
export async function summarizeApkg(buffer) {
  const { dbBytes } = inspectApkg(buffer);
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
    const col = db.prepare('select ver, conf, models, decks from col where id = 1').get();
    return {
      tables,
      noteCount,
      cardCount,
      ver: col.ver,
      conf: JSON.parse(col.conf),
      models: JSON.parse(col.models),
      decks: JSON.parse(col.decks),
      notes: db
        .prepare(
          `select n.guid, n.tags, n.flds, n.sfld, n.csum, c.due
             from notes n join cards c on c.nid = n.id
            order by c.due, n.id`,
        )
        .all(),
      cards: db.prepare('select nid, did, due, type, queue from cards order by due').all(),
    };
  } finally {
    db.close();
    await rm(file, { force: true });
  }
}
