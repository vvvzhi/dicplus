/**
 * 终端交互：只负责渲染与读键，不含调度逻辑。
 *
 * 复习协议要求「先回忆 → 后揭示 → 再评分」，所以分两屏：
 *   屏 1  只给题目，按键后揭示
 *   屏 2  给答案与解析，再按 1–4 评分
 *
 * 支持两种输入源：
 *   - TTY：正常逐行读，带提示符
 *   - 非 TTY（管道/重定向）：逐行读，EOF 时抛 EOFError 以便优雅收尾
 */

import { createInterface } from 'node:readline';
import { stdin as input, stdout as output } from 'node:process';

const C = {
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
};

const isNonEmptyStr = (v) => typeof v === 'string' && v.trim().length > 0;

/** 输入流已关闭 */
export class EOFError extends Error {
  constructor() {
    super('输入已结束');
    this.name = 'EOFError';
  }
}

const TYPE_LABEL = { recall: '主动回忆', collocation: '搭配填空', production: '产出造句' };

const htmlToText = (s) =>
  String(s ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/**
 * 取某个义项该用的记忆锚。
 *
 * 义项级 `senses[].memory` 优先，缺省回退到词条级 `memory`。
 * 两条来源都为空时返回空对象，调用方按空处理。
 *
 * @param {object} entry
 * @param {object} [sense]
 * @returns {{core_image?: string, mnemonic?: object}}
 */
export function memoryAnchor(entry, sense) {
  const own = sense?.memory;
  if (isNonEmptyStr(own?.core_image)) return own;
  const shared = entry?.memory;
  return {
    core_image: isNonEmptyStr(shared?.core_image) ? shared.core_image : undefined,
    mnemonic: shared?.mnemonic,
  };
}

/** 渲染一张卡的正面（只有题目） */
export function renderPrompt(item) {
  const { entry, questionCard, type } = item;
  const lines = [];

  if (type !== 'recall') {
    lines.push(C.bold(entry.headword) + '  ' + C.dim(entry.phonetics?.brE ?? ''));
    lines.push('');
  }
  lines.push(C.cyan(TYPE_LABEL[type] ?? type));
  lines.push('');
  lines.push(htmlToText(questionCard.prompt));

  return lines.join('\n');
}

/** 渲染一张卡的背面（答案 + 解析 + 评分提示） */export function renderAnswer(item) {
  const { entry, questionCard, type } = item;
  const senseId = item.sense_id ?? entry.senses?.[0]?.id;
  const sense = entry.senses?.find((s) => s.id === senseId) ?? entry.senses?.[0];

  // 义项级记忆锚优先：多义词的「相配」与「比赛」若共用词条级画面，
  // 学当前义项时看到的是别的义项的画面。没写就回退到词条级，旧数据照常可用。
  const anchor = memoryAnchor(entry, sense);

  const lines = [];
  lines.push(C.green(C.bold(htmlToText(questionCard.answer))));
  lines.push('');

  if (sense) {
    lines.push(`释义  ${sense.pos} ${sense.definition_zh}`);
    const ex = sense.examples?.[0];
    if (ex) {
      lines.push(`例句  ${ex.en}`);
      lines.push(`      ${C.dim(ex.zh)}`);
    }
    if (sense.chunks?.length) {
      lines.push(`搭配  ${sense.chunks.slice(0, 3).join(' / ')}`);
    }
  }

  // 画面放在释义之后、辨析之前：先建立「这个义项长什么样」，再纠错。
  if (anchor.core_image) {
    lines.push('');
    lines.push(C.cyan('画面  ') + anchor.core_image);
  }

  if (type === 'recall') {
    // 只取本义项的易错提示。辨析可以标 sense_id（单义项专属），也可以不标（对该词所有义项都成立）。
    // 不按义项过滤的话，「搬出去」那张卡会挂上「执行」义项的错误，学生看到的是别人的错。
    const senseIdOf = (c) => (isNonEmptyStr(c?.sense_id) ? c.sense_id : null);
    const reflect =
      entry.memory?.contrast?.find((c) => isNonEmptyStr(c?.l1_interference) && senseIdOf(c) === senseId) ??
      entry.memory?.contrast?.find((c) => isNonEmptyStr(c?.l1_interference) && senseIdOf(c) === null);
    if (reflect?.l1_interference) {
      lines.push('');
      lines.push(C.yellow('易错  ') + reflect.l1_interference);
    }
  }

  const distractors = questionCard.distractors ?? [];
  if (distractors.length) {
    lines.push('');
    lines.push(C.yellow('干扰项'));
    for (const d of distractors) {
      lines.push(`  ✗ ${C.bold(d.word)}  ${C.dim(d.why_wrong ?? '')}`);
    }
  }

  if (questionCard.grading?.length) {
    lines.push('');
    lines.push(C.dim('评分要点  ' + questionCard.grading.join(' · ')));
  }

  return lines.join('\n');
}

const GRADE_HINT = '1 Again · 2 Hard · 3 Good · 4 Easy';

/**
 * 读行器：把 rl 包一层，EOF 时抛 EOFError 而不是永远挂起。
 * 这是管道输入能正常收尾的关键——readline 关闭后 question() 永不 resolve。
 */
export function openReader() {
  const rl = createInterface({ input, output, terminal: false, crlfDelay: Infinity });
  const buffered = [];
  const waiters = [];
  let closed = false;

  rl.on('line', (line) => {
    const w = waiters.shift();
    if (w) w.resolve(line);
    else buffered.push(line);
  });
  rl.on('close', () => {
    closed = true;
    while (waiters.length) waiters.shift().reject(new EOFError());
  });

  return {
    async question(promptText = '') {
      if (promptText) output.write(promptText);
      if (buffered.length) return buffered.shift();
      if (closed) throw new EOFError();
      return new Promise((resolve, reject) => waiters.push({ resolve, reject }));
    },
    close() {
      try {
        rl.close();
      } catch {
        /* 已关闭 */
      }
    },
  };
}

/**
 * 单卡交互：先只给题目，按键后揭示，再读评分。
 * @returns {Promise<{grade: number|null, revealedAt?: Date, elapsedMs?: number}>}
 *   grade=null 表示用户结束。elapsedMs 是从题目出现到评分落键的毫秒数，
 *   对应 Anki 的 revlog.time（Anki 自己封顶 60 秒）。
 */
export async function askCard(rl, item) {
  const shownAt = Date.now();
  output.write('\n' + C.dim('─'.repeat(56)) + '\n\n');
  output.write(renderPrompt(item) + '\n\n');

  const first = (await rl.question(C.dim('[Enter] 显示答案  [q] 结束  '))).trim().toLowerCase();
  if (first === 'q') return { grade: null };

  const revealedAt = new Date();
  output.write('\n' + renderAnswer(item) + '\n\n');

  while (true) {
    const raw = (await rl.question(C.dim(GRADE_HINT + '  [q] 结束  > '))).trim().toLowerCase();
    if (raw === 'q') return { grade: null, revealedAt };

    const grade = Number(raw);
    if (Number.isInteger(grade) && grade >= 1 && grade <= 4) {
      return { grade, revealedAt, elapsedMs: Date.now() - shownAt };
    }

    output.write(C.red('  请输入 1–4，或 q 结束\n'));
  }
}

export function clearScreen() {
  output.write('\x1b[2J\x1b[H');
}

/**
 * 把未解锁的卡按原因分组，生成给人看的一行提示。
 *
 * 同一个词可能有多个义项各带一张同题型的卡（如 momentum 的 s1 / s2 都有 production），
 * 只写「词头/题型」会出现两个一模一样的条目，让人误以为是重复数据。
 * 因此仅当同名条目不止一条、且该卡有 sense_id 时，才补上义项标注。
 *
 * @param {Array<{headword?:string, sense_id?:string, type:string, reason:string}>} locked
 * @returns {Array<{reason: string, cards: string}>}
 */
export function groupLocked(locked) {
  const count = new Map();
  for (const l of locked) {
    const base = `${l.headword}/${l.type}`;
    count.set(base, (count.get(base) ?? 0) + 1);
  }

  const byReason = new Map();
  for (const l of locked) {
    const base = `${l.headword}/${l.type}`;
    const label = count.get(base) > 1 && l.sense_id ? `${base}(${l.sense_id})` : base;
    const list = byReason.get(l.reason) ?? [];
    list.push(label);
    byReason.set(l.reason, list);
  }

  return [...byReason].map(([reason, cards]) => ({ reason, cards: cards.join('、') }));
}

export { C };
