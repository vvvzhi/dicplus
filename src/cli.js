#!/usr/bin/env node
/**
 * DicPlus CLI
 *
 *   node src/cli.js validate <file.json|目录> [...]
 *   node src/cli.js show <file.json>
 *   node src/cli.js plan <file.json> [--grades 3,3,2,1,3]
 *   node src/cli.js export <entry.json> [cards.json] [-o out.apkg] [--deck 名称] [--inspect]
 *   node src/cli.js study [--entries 目录] [--cards 目录] [--state 目录] [--max-new 10 | --all-new] [--dry-run]
 *   node src/cli.js demo
 */

import { readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { validateEntry, validateMany, validateCardSet, checkContrastSymmetry } from './validate.js';
import { createCard, simulate, retrievability, nextInterval, DEFAULT_DESIRED_RETENTION } from './fsrs.js';
import { renderCard } from './render.js';
import { buildApkg, buildNotes, summarizeApkg } from './anki/apkg.js';
import { loadEntries, loadCardSets, loadState, loadHistory, joinDeck } from './deck.js';
import { startSession, current, answer, persistSession, summary, humanizeMs } from './session.js';
import {
  DEFAULT_LEECH_THRESHOLD,
  newLeechesInLog,
  forecast,
  retentionStats,
  collectLeeches,
  formatPct,
} from './stats.js';
import { openReader, askCard, clearScreen, groupLocked, EOFError } from './ui.js';
import { coverageReport, worstSenses, CARD_TYPES } from './coverage.js';

const C = {
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
};

const GRADE_NAME = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' };

/** 日期显示：学习步骤是分钟级，同一天内必须能区分 */
const fmtDate = (d, withTime = false) =>
  withTime ? d.toISOString().slice(0, 16).replace('T', ' ') : d.toISOString().slice(0, 10);

/** 状态目录的兄弟目录放历史：`data/state` → `data/history`，其它名字加后缀 */
function siblingHistoryDir(stateDir) {
  const sep = stateDir.includes('\\') ? '\\' : '/';
  const parts = stateDir.split(/[\\/]/).filter(Boolean);
  if (parts.length === 0) return 'history';
  if (parts[parts.length - 1] === 'state') {
    parts[parts.length - 1] = 'history';
  } else {
    parts[parts.length - 1] += '-history';
  }
  const joined = parts.join(sep);
  return stateDir.startsWith(sep) ? sep + joined : joined;
}

/** 终端显示宽度：CJK 与全角字符占 2 列 */const displayWidth = (s) =>
  [...String(s)].reduce((w, ch) => w + (/[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) ? 2 : 1), 0);

/** 按显示宽度右填充 */
const padEndW = (s, width) => String(s) + ' '.repeat(Math.max(0, width - displayWidth(s)));

const COLUMNS = [
  { key: 'step', header: '次', width: 5 },
  { key: 'grade', header: '评分', width: 8 },
  { key: 'phase', header: '阶段', width: 11 },
  { key: 'due', header: '到期日', width: 13 },
  { key: 'interval', header: '间隔', width: 11 },
  { key: 'stability', header: 'S(天)', width: 9 },
  { key: 'difficulty', header: 'D', width: 7 },
];

/** 学习期显示分钟，复习期显示天 */
function fmtInterval(s) {
  if (s.state === 'learning' && s.intervalMinutes != null) return `${s.intervalMinutes} 分钟`;
  return `${s.intervalDays} 天`;
}

function printScheduleTable(steps) {
  console.log(COLUMNS.map((c) => padEndW(c.header, c.width)).join(''));
  for (const s of steps) {
    console.log(
      [
        padEndW(s.step, 5),
        padEndW(GRADE_NAME[s.grade], 8),
        padEndW(s.state ?? '-', 11),
        padEndW(fmtDate(s.due, s.state === 'learning'), s.state === 'learning' ? 18 : 13),
        padEndW(fmtInterval(s), 11),
        padEndW(s.stability.toFixed(2), 9),
        padEndW(s.difficulty.toFixed(2), 7),
      ].join(''),
    );
  }
}

async function loadJson(file) {
  // 手工编辑过的词条常常带 BOM（Windows 记事本 / PowerShell 默认行为），
  // 直接 JSON.parse 会报「Unexpected token」，看着像内容坏了。
  const text = (await readFile(resolve(file), 'utf8')).replace(/^\uFEFF/, '');
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${file} 不是合法 JSON：${e.message}`);
  }
}

function printResult(file, result) {
  const name = result.headword ?? file;
  if (result.ok) {
    console.log(`${C.green('✔')} ${C.bold(name)} ${C.dim(`(${file})`)} — ${result.warnings.length} 条提示`);
  } else {
    console.log(`${C.red('✘')} ${C.bold(name)} ${C.dim(`(${file})`)} — ${result.errors.length} 个错误`);
  }
  for (const e of result.errors) console.log(`   ${C.red('error')} ${C.dim(e.path)} ${e.msg ?? e.message}`);
  for (const w of result.warnings) console.log(`   ${C.yellow('warn ')} ${C.dim(w.path)} ${w.msg ?? w.message}`);
}

/** 题库文件（*.cards.json）与词条文件走不同规则 */
const isCardsFile = (file, doc) =>
  /\.cards\.json$/i.test(file) || (Array.isArray(doc?.cards) && !Array.isArray(doc?.senses));

/** 从文件名取词头：`bargain.cards.json` / `bargain.entry.json` / `bargain.json` */
function fileHeadword(file) {
  return file.split(/[\\/]/).pop().replace(/\.(entry|cards)?\.?json$/i, '') || null;
}

/**
 * 展开参数里的目录：`study` 收目录，用户自然会拿目录来 validate。
 * 目录内按文件名排序，保证输出稳定、可 diff。
 */
async function expandTargets(targets) {
  const out = [];
  for (const t of targets) {
    const abs = resolve(t);
    let info;
    try {
      info = await stat(abs);
    } catch {
      throw new Error(`找不到 ${t}`);
    }
    if (!info.isDirectory()) {
      out.push({ file: t, doc: await loadJson(t) });
      continue;
    }
    const names = (await readdir(abs)).filter((n) => n.endsWith('.json')).sort();
    for (const n of names) out.push({ file: join(t, n), doc: await loadJson(join(t, n)) });
  }
  return out;
}

async function cmdValidate(targets) {
  if (targets.length === 0) {
    console.error('用法: node src/cli.js validate <file.json|目录> [...]');
    return 1;
  }

  const loaded = await expandTargets(targets);
  if (loaded.length === 0) {
    console.error('参数里的目录没有任何 .json 文件');
    return 1;
  }

  // 词条与题库分开校验；题库能按 headword 找到词条就做交叉比对。
  // 用 headword 建索引而非按位置配对，这样两者放在不同目录也能交叉校验。
  // 文件名也是线索：题库内部写错 headword 时，靠内容索引就找不到词条，
  // 交叉比对会静默跳过——那正是这条规则要防的错误。
  const entryByHeadword = new Map();
  for (const { file, doc } of loaded) {
    if (!Array.isArray(doc?.senses)) continue;
    for (const key of [doc?.headword, fileHeadword(file)]) {
      if (typeof key === 'string' && key) entryByHeadword.set(key, doc);
    }
  }

  // 题库声明的 headword 与实际文件名不一致时，也要提示
  const results = loaded.map(({ file, doc }) => {
    if (!isCardsFile(file, doc)) return validateEntry(doc);

    const fromName = fileHeadword(file);
    const declared = typeof doc?.headword === 'string' ? doc.headword : null;
    const r = validateCardSet(doc, { entry: entryByHeadword.get(declared) ?? entryByHeadword.get(fromName) });

    if (fromName && declared && fromName !== declared) {
      r.errors.push({
        path: 'headword',
        msg: `与文件名不一致：文件名是「${fromName}」，内容写的是「${declared}」`,
      });
      r.ok = false;
    }
    return r;
  });

  results.forEach((r, i) => printResult(loaded[i].file, r));

  // 跨词条检查：辨析必须双向对称
  const entries = loaded.filter(({ doc }) => Array.isArray(doc?.senses)).map(({ doc }) => doc);
  if (entries.length > 1) {
    const sym = checkContrastSymmetry(entries);
    if (sym.warnings.length > 0) {
      console.log(`\n${C.yellow('辨析不对称')} — 查哪个词看到的两套说法不一致：`);
      for (const w of sym.warnings) {
        console.log(`   ${C.yellow('warn ')} ${C.dim(w.path)} ${w.msg}`);
      }
    }
  }

  if (results.length === 1) return results[0].ok ? 0 : 1;

  const ok = results.every((r) => r.ok);
  const failed = results.filter((r) => !r.ok).length;
  const warningCount = results.reduce((n, r) => n + r.warnings.length, 0);
  console.log(
    `\n${ok ? C.green('全部通过') : C.red('存在错误')}：` +
      `${results.length} 条，失败 ${failed}，提示 ${warningCount}`,
  );
  return ok ? 0 : 1;
}

function cmdDemo() {
  const word = 'bargain';
  const card0 = createCard({ initial_stability: 1.98, initial_difficulty: 3.4 }, new Date('2026-11-23T09:00:00Z'));

  console.log(C.bold(`\n${word} — FSRS 调度演示\n`));
  console.log(C.dim('以「Good, Good, Good, Again, Good」作答：\n'));

  const steps = simulate(card0, [3, 3, 3, 1, 3], { now: new Date('2026-11-23T09:00:00Z') });
  printScheduleTable(steps);

  const R10 = retrievability(10, steps.at(-1).stability);
  console.log(
    `\n${C.dim('可提取性预估：')}10 天后 R ≈ ${(R10 * 100).toFixed(1)}%，` +
      `下次间隔 ≈ ${nextInterval(steps.at(-1).stability)} 天`,
  );
  console.log(C.dim('\n复习协议：先回忆 → 后揭示 → 再评分；答错优先补辨析。\n'));
  return 0;
}

async function cmdShow(file) {
  const entry = await loadJson(file);
  const result = validateEntry(entry);
  printResult(file, result);
  console.log(`\n${renderCard(entry)}\n`);
  return result.ok ? 0 : 1;
}

/**
 * 学习统计
 *   node src/cli.js stats [--entries d] [--state d] [--history d]
 *                         [--days 7] [--leech 4] [--retention 0.9]
 *
 * 三块内容，都来自状态与历史的聚合：
 *   1. 到期预测——未来 N 天每天欠多少张，判断要不要提前补
 *   2. 保留率——答 Again 的比例 vs 设定的 desiredRetention，看参数准不准
 *   3. 顽固词——lapses ≥ 阈值的卡，附上它的记忆策略（多半是编码问题）
 */
async function cmdStats(args) {
  const flags = new Map();
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (['--entries', '--state', '--history', '--days', '--leech', '--retention'].includes(a)) {
      flags.set(a, args[++i]);
    } else if (a.startsWith('-')) {
      flags.set(a, true);
    }
  }

  const entriesDir = flags.get('--entries') ?? 'data/entries';
  const stateDir = flags.get('--state') ?? 'data/state';
  const historyDir =
    flags.get('--no-history') === true
      ? null
      : flags.get('--history') ?? siblingHistoryDir(stateDir);
  const days = Math.max(1, Number(flags.get('--days') ?? 7));
  const leechThreshold = Math.max(1, Number(flags.get('--leech') ?? DEFAULT_LEECH_THRESHOLD));
  const target = Number(flags.get('--retention') ?? DEFAULT_DESIRED_RETENTION);

  const entries = await loadEntries(entriesDir);
  const states = await loadState(stateDir);
  const history = historyDir ? await loadHistory(historyDir) : new Map();

  const forecasted = forecast(states, { days });
  const retention = retentionStats(history);
  const leeches = collectLeeches(states, entries, { threshold: leechThreshold });

  console.log(C.bold('\n学习统计'));
  console.log(
    C.dim(
      `  状态 ${states.size} 张卡 · 历史 ${history.size} 个键` +
        (historyDir ? C.dim(`（${historyDir}）`) : '') +
        ` · 顽固阈值 ${leechThreshold} 次遗忘`,
    ),
  );

  // ---------- 到期预测 ----------
  console.log(C.bold('\n到期预测'));
  if (forecasted.scheduled === 0) {
    console.log(C.dim('  还没有已安排的卡。先跑 study 建立复习节奏。'));
  } else {
    const width = Math.max(...forecasted.buckets.map((b) => b.count), 1);
    for (const b of forecasted.buckets) {
      const label = b.offset === 0 ? '今天' : `+${b.offset} 天`;
      const bar = '█'.repeat(Math.round((b.count / width) * 24));
      console.log(
        `  ${padEndW(label, 7)}${padEndW(String(b.count), 5)}` +
          (b.count ? C.green(bar) : C.dim('·')),
      );
    }
    console.log(
      C.dim(
        `  ${days} 天内 ${forecasted.buckets.reduce((n, b) => n + b.count, 0)} 张` +
          (forecasted.overdue ? `，其中逾期 ${forecasted.overdue} 张` : '') +
          ` · 学习 ${forecasted.learning} / 复习 ${forecasted.reviewing}`,
      ),
    );
  }

  // ---------- 保留率 ----------
  console.log(C.bold('\n保留率'));
  if (retention.reviews === 0) {
    console.log(C.dim('  还没有复习记录（学习步骤不计入）。'));
  } else {
    const gap = retention.retention - target;
    const verdict =
      Math.abs(gap) <= 0.05
        ? C.green('符合预期')
        : gap < 0
          ? C.yellow('低于设定')
          : C.cyan('高于设定');
    console.log(
      `  ${C.bold(formatPct(retention.retention))} ${verdict}` +
        C.dim(`　${retention.reviews} 次复习提取，遗忘 ${retention.again} 次 · 目标 ${formatPct(target, 0)}`),
    );
    for (const t of retention.byType) {
      console.log(
        `  ${C.dim(padEndW(t.type, 13))}${padEndW(formatPct(t.retention), 8)}` +
          C.dim(`${t.reviews} 次，遗忘 ${t.again}`),
      );
    }
    if (gap < -0.05) {
      console.log(
        C.dim('  → 实际遗忘比设定多。要么把目标保留率调高，要么检查这些卡是否编码太弱（见下方顽固词）。'),
      );
    } else if (gap > 0.05) {
      console.log(C.dim('  → 记得比设定牢，间隔可以放长：调低目标保留率反而省时间。'));
    }
  }

  // ---------- 顽固词 ----------
  console.log(C.bold('\n顽固词'));
  if (leeches.length === 0) {
    console.log(C.dim(`  没有遗忘 ${leechThreshold} 次以上的卡。`));
  } else {
    for (const l of leeches) {
      const label = l.sense_id ? `${l.headword}(${l.sense_id})` : l.headword;
      console.log(
        `  ${C.yellow('!')} ${C.bold(padEndW(label, 22))}${padEndW(l.types.join('/') || '—', 30)}` +
          C.yellow(`遗忘 ${l.maxLapses} 次`) +
          C.dim(`　S=${l.stability.toFixed(2)}d`),
      );
      if (l.definition_zh) console.log(`    ${C.dim(l.definition_zh)}`);
      if (l.strategy) {
        const weak = l.reliability === '低';
        console.log(
          `    ${C.dim('记忆策略')} ${weak ? C.yellow(l.strategy) : l.strategy}` +
            C.dim(`（可靠性 ${l.reliability ?? '未标'}）`) +
            (weak ? C.yellow('  ← 谐音/无锚点最常失效，优先换编码') : ''),
        );
      }
    }
    console.log(
      C.dim(
        `\n  顽固不是练得不够：同一张卡忘到 ${leechThreshold} 次，多半是 mnemonic / core_image 没建立连接。` +
          `\n  用 node src/cli.js show <词条> 重看三层卡，换锚点比多刷几遍有效。`,
      ),
    );
  }

  console.log('');
  return 0;
}

/**
 * 题库覆盖度
 *   node src/cli.js coverage [--entries 目录] [--cards 目录] [--top 20] [--missing collocation]
 *
 * 只报告，不校验、不阻断。缺卡若走 warning，前两批 85 个义项会一起告警，
 * 「0 warning」这条门槛就失去意义了——所以缺口单独成表，什么时候补由报告说了算。
 */
async function cmdCoverage(args) {
  const flags = new Map();
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (['--entries', '--cards', '--top', '--missing'].includes(a)) flags.set(a, args[++i]);
    else if (a.startsWith('-')) flags.set(a, true);
  }

  const entriesDir = flags.get('--entries') ?? 'data/entries';
  const cardsDir = flags.get('--cards') ?? 'data/cardsets';
  const top = Math.max(1, Number(flags.get('--top') ?? 15));
  const only = typeof flags.get('--missing') === 'string' ? flags.get('--missing') : null;

  if (only && !CARD_TYPES.includes(only)) {
    console.error(C.red(`--missing 只接受 ${CARD_TYPES.join(' / ')}`));
    return 1;
  }

  const entries = await loadEntries(entriesDir);
  const cardSets = await loadCardSets(cardsDir);
  const report = coverageReport(entries, cardSets);

  console.log(C.bold('\n题库覆盖度'));
  console.log(
    C.dim(
      `  ${entries.length} 个词条 · ${report.totalSenses} 个义项` +
        ` · 三态齐全 ${report.completeSenses} 个（${formatPct(report.completeSenses / Math.max(1, report.totalSenses), 0)}）`,
    ),
  );

  console.log(C.bold('\n按题型'));
  for (const t of CARD_TYPES) {
    const { have, total } = report.byType[t];
    const pct = total === 0 ? 0 : have / total;
    const bar = '█'.repeat(Math.round(pct * 24));
    console.log(
      `  ${padEndW(t, 14)}${padEndW(`${have}/${total}`, 9)}` +
        C.green(bar) + C.dim('·'.repeat(24 - Math.round(pct * 24))) +
        `  ${formatPct(pct, 0)}`,
    );
  }

  const gaps = worstSenses(report, { limit: Infinity }).filter((r) => !only || r.missing.includes(only));
  console.log(C.bold(`\n缺口最大的义项${only ? `（缺 ${only}）` : ''}`));
  if (gaps.length === 0) {
    console.log(C.green('  没有缺口。'));
  } else {
    for (const g of gaps.slice(0, top)) {
      console.log(
        `  ${C.bold(padEndW(g.headword, 22))}${padEndW(g.sense, 6)}` +
          C.yellow(`缺 ${g.missing.join(' / ')}`),
      );
    }
    if (gaps.length > top) {
      console.log(C.dim(`  ……另有 ${gaps.length - top} 个，加 --top 显示更多。`));
    }
    console.log(
      C.dim(
        '\n  缺 production 的义项多半是「只学认、不用产出」的旧数据；缺 collocation 的义项' +
          '\n  是搭配这一层没考过。补齐顺序建议：先补缺两格以上的，再补新批次。',
      ),
    );
  }

  console.log('');
  return 0;
}

/**
 * 学习会话
 *   node src/cli.js study [--entries 目录] [--cards 目录] [--state 目录]
 *                         [--history 目录 | --no-history]
 *                         [--max-new 10 | --all-new] [--learning-wait honor|compress]
 *                         [--dry-run]
 *
 * 目录约定见 src/deck.js。--dry-run 只打印队列，不进入交互、不写状态。
 * --all-new 取消新卡上限（把库里所有新卡一次排进来），仍受 --max-review 约束。
 * 每次作答都会追加到历史（默认在状态目录的兄弟目录），导出 Anki 时据此写 revlog。
 */
async function cmdStudy(args) {
  const flags = new Map();
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (
      a === '--entries' ||
      a === '--cards' ||
      a === '--state' ||
      a === '--history' ||
      a === '--max-new' ||
      a === '--max-review' ||
      a === '--learning-wait'
    ) {
      flags.set(a, args[++i]);
    } else if (a.startsWith('-')) {
      flags.set(a, true);
    }
  }

  const entriesDir = flags.get('--entries') ?? 'data/entries';
  const cardsDir = flags.get('--cards') ?? 'data/cardsets';
  const stateDir = flags.get('--state') ?? 'data/state';
  // 历史默认放在状态目录的兄弟目录：data/state → data/history，
  // 这样只给一个 --state 就能同时定位两者，用户不必记两个路径。
  // --no-history 关掉记录（例如只想试跑、不想留痕迹）。
  const historyDir =
    flags.get('--no-history') === true
      ? null
      : flags.get('--history') ?? siblingHistoryDir(stateDir);

  const allNew = flags.get('--all-new') === true;
  if (allNew && flags.has('--max-new')) {
    console.error(C.red('--all-new 与 --max-new 不能同时用：前者是不设上限，后者是设上限。'));
    return 1;
  }
  // Infinity 让 buildQueue 的 slice(0, Infinity) 取全部，backlog 自然为 0
  const maxNew = allNew ? Number.POSITIVE_INFINITY : Number(flags.get('--max-new') ?? 10);
  const maxReview = Number(flags.get('--max-review') ?? 60);
  const dryRun = flags.get('--dry-run') === true;

  // 非交互（管道/重定向）时默认压缩学习步骤，否则会真的等满 10 分钟
  const isTTY = Boolean(process.stdin.isTTY);
  const learningWait = flags.get('--learning-wait') ?? (isTTY ? 'honor' : 'compress');

  const entries = await loadEntries(entriesDir);
  const cardSets = await loadCardSets(cardsDir);
  const state = await loadState(stateDir);

  if (entries.length === 0) {
    console.error(C.red(`目录 ${entriesDir} 下没有词条。`));
    console.error(C.dim('先放入 *.entry.json 与对应 *.cards.json，或用 --entries 指定目录。'));
    return 1;
  }

  const items = joinDeck(entries, cardSets, state);
  if (items.length === 0) {
    console.error(C.red(`没有可学的题目卡。检查 ${cardsDir} 是否有对应词条的题库。`));
    return 1;
  }

  // 题库有结构错误就别开始：否则状态会按错误的 key 落盘，事后再改很麻烦
  for (const entry of entries) {
    const set = cardSets.get(entry.headword);
    if (!set) continue;
    const r = validateCardSet(set, { entry });
    if (!r.ok) {
      console.error(C.red(`\n题库 ${entry.headword}.cards.json 有问题，已中止：`));
      for (const e of r.errors) console.error(`   ${C.red('error')} ${C.dim(e.path)} ${e.msg ?? e.message}`);
      return 1;
    }
    for (const w of r.warnings) {
      console.log(`   ${C.yellow('warn ')} ${C.dim(`${entry.headword}: ${w.path}`)} ${w.msg ?? w.message}`);
    }
  }

  const now = new Date();
  let session = startSession(items, { now, maxNew, maxReview, learningWait });
  const total = session.queue.length;

  console.log(
    C.bold('\n今日队列') +
      C.dim(
        `  复习 ${session.stats.review} · 新卡 ${session.stats.new} · 入选 ${session.stats.selected}` +
          (session.stats.backlog ? ` · 超量 ${session.stats.backlog}` : '') +
          (session.stats.locked ? ` · 未解锁 ${session.stats.locked}` : ''),
      ),
  );

  // 未解锁的卡要说明原因，否则用户会以为题库丢了
  for (const { reason, cards } of groupLocked(session.locked)) {
    console.log(C.dim(`  未解锁 ${cards}：${reason}`));
  }

  if (total === 0) {
    console.log(C.green('\n今天没有到期的卡。') + C.dim(' 明天再来。\n'));
    return 0;
  }

  if (dryRun) {
    console.log('');
    for (const it of session.queue) {
      const st = it.resolved.state ?? 'new';
      console.log(
        `  ${C.dim(String(session.queue.indexOf(it) + 1).padStart(2))}  ` +
          `${it.entry.headword.padEnd(14)} ${(it.type ?? '').padEnd(12)} ${C.dim(st)}`,
      );
    }
    console.log(C.dim('\n(--dry-run 未进入交互，未写入状态)\n'));
    return 0;
  }

  const rl = openReader();
  const startedAt = Date.now();
  let cancelled = false;

  try {
    while (true) {
      const { item, waitingMs } = current(session, new Date());

      if (!item) {
        if (waitingMs > 0) {
          // 学习步骤的卡还没到期：等一小会再看，不空转
          console.log(C.dim(`\n下一张还有 ${humanizeMs(waitingMs)} 到期，等待中…`));
          await new Promise((r) => setTimeout(r, Math.min(waitingMs, 30000)));
          continue;
        }
        break;
      }
      clearScreen();
      console.log(
        C.dim(`剩余 ${session.queue.length - session.cursor} 张　已答 ${session.log.length} 张`),
      );

      const { grade, elapsedMs } = await askCard(rl, item);
      if (grade === null) {
        cancelled = true;
        break;
      }
      session = answer(session, grade, { now: new Date(), elapsedMs });
    }
  } catch (e) {
    if (e instanceof EOFError) {
      cancelled = true;
    } else {
      throw e;
    }
  } finally {
    rl.close();
  }

  const { keys: written, history: historyCount } = await persistSession(session, stateDir, {
    historyDir,
  });
  const s = summary(session);
  const elapsed = Math.round((Date.now() - startedAt) / 1000);

  console.log('\n' + C.bold('本次小结'));
  console.log(
    `  作答 ${s.answered} 次 / ${s.uniqueCards} 张卡　用时 ${Math.floor(elapsed / 60)}分${elapsed % 60}秒` +
      (cancelled ? C.yellow('　（提前结束）') : ''),
  );
  console.log(
    `  Again ${s.byGrade[1]} · Hard ${s.byGrade[2]} · Good ${s.byGrade[3]} · Easy ${s.byGrade[4]}` +
      (s.accuracy === null ? '' : `　正确率 ${(s.accuracy * 100).toFixed(0)}%`),
  );
  console.log(
    `  毕业 ${s.graduated} 张　重学 ${s.relearned} 张　写入状态 ${written.length} 条` +
      (historyDir ? `　追加历史 ${historyCount} 条` : ''),
  );

  // 刚跨过顽固阈值的卡：这是唯一值得当场说的一句，
  // 已经顽固的卡不再重复提醒，否则每次会话都在报同一批。
  const fresh = newLeechesInLog(session.log);
  if (fresh.length) {
    console.log('');
    for (const l of fresh) {
      console.log(
        C.yellow(`  ${l.label} ${l.type ?? ''} 累计遗忘 ${l.lapses} 次`) +
          C.dim('　→ 换锚点比多刷有效，见 stats 的顽固词一节'),
      );
    }
  }
  console.log('');

  return 0;
}

async function cmdPlan(file, gradeArg) {
  const entry = await loadJson(file);
  const result = validateEntry(entry);
  printResult(file, result);
  if (!result.ok) return 1;

  const seed = entry.memory.srs_seed;
  const grades = (gradeArg ?? '3,3,3,1,3')
    .split(',')
    .map((g) => Number(g.trim()))
    .filter((g) => Number.isInteger(g) && g >= 1 && g <= 4);

  if (grades.length === 0) {
    console.error('--grades 需为 1–4 的逗号分隔整数');
    return 1;
  }

  const card0 = createCard(seed, new Date('2026-11-23T09:00:00Z'));
  console.log(C.bold(`\n${entry.headword} — 学习计划预览\n`));
  printScheduleTable(simulate(card0, grades, { now: new Date('2026-11-23T09:00:00Z') }));
  console.log('');
  return 0;
}

/**
 * 导出 .apkg
 *   node src/cli.js export <entry.json> [cards.json] [-o out.apkg] [--deck 名称]
 *                           [--state 目录] [--media 目录] [--no-progress] [--inspect]
 *   node src/cli.js export --all [-o out.apkg] [--entries d] [--cards d] [--state d]
 *
 * 与 study 共用 data/entries、data/cardsets、data/state：导出的卡直接接着
 * 本地练习的进度走，不是从零开始的一堆新卡。
 */
async function cmdExport(args) {
  const positional = [];
  const flags = new Map();
  const STRING_FLAGS = new Set([
    '-o', '--deck', '--state', '--history', '--media', '--entries', '--cards',
  ]);

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (STRING_FLAGS.has(a)) {
      flags.set(a, args[++i]);
    } else if (a.startsWith('-')) {
      flags.set(a, true);
    } else {
      positional.push(a);
    }
  }

  const outFile = flags.get('-o') ?? 'dicplus.apkg';
  const deckName = flags.get('--deck') ?? 'DicPlus · 英汉记忆词典';
  const inspect = flags.get('--inspect') === true;
  const stateDir = flags.get('--state') ?? 'data/state';
  const historyDir =
    flags.get('--no-history') === true
      ? null
      : flags.get('--history') ?? siblingHistoryDir(stateDir);
  const mediaDir = flags.get('--media') ?? '.';
  const exportAll = flags.get('--all') === true;
  const withProgress = flags.get('--no-progress') !== true;
  const usage =
    '用法: node src/cli.js export <entry.json> [cards.json] [-o out.apkg] [--deck 名称]\n' +
    '         [--state data/state] [--history data/history] [--media 目录]\n' +
    '         [--no-progress | --no-history] [--inspect]\n' +
    '       node src/cli.js export --all [-o out.apkg] [--entries d] [--cards d]';

  if (!exportAll && positional.length === 0) {
    console.error(usage);
    return 1;
  }
  if (exportAll && positional.length > 0) {
    console.error(C.red('--all 与单个词条文件不能同时用。'));
    return 1;
  }

  const warns = [];
  const warn = (m) => warns.push(m);

  /** @type {Array<{entry: object, cards: object}>} */
  const items = [];

  if (exportAll) {
    const entries = await loadEntries(flags.get('--entries') ?? 'data/entries');
    const cardSets = await loadCardSets(flags.get('--cards') ?? 'data/cardsets');
    if (entries.length === 0) {
      console.error(C.red('没有找到词条；先确认 data/entries 下有 *.entry.json。'));
      return 1;
    }
    for (const entry of entries) {
      const cards = cardSets.get(entry.headword);
      if (!cards) {
        warn(`${entry.headword} 有词条但没有题库，已跳过`);
        continue;
      }
      const verdict = validateEntry(entry);
      if (!verdict.ok) {
        console.error(`${C.red('✘')} ${C.bold(entry.headword)} 未通过校验，已跳过导出。`);
        return 1;
      }
      items.push({ entry, cards });
    }
    console.log(
      C.dim(`整库导出：${items.length} 个词条，来自 ${flags.get('--entries') ?? 'data/entries'}`),
    );
  } else {
    const entryFile = positional[0];
    const cardsFile = positional[1] ?? entryFile.replace(/\.entry\.json$/, '.cards.json');

    const entry = await loadJson(entryFile);
    const verdict = validateEntry(entry);
    printResult(entryFile, verdict);
    if (!verdict.ok) {
      console.error(C.red('词条未通过校验，已中止导出。'));
      return 1;
    }
    items.push({ entry, cards: await loadJson(cardsFile) });
  }

  // 复习进度：缺目录就等于全新导出，不该报错。
  // 历史与状态分开读：历史给完整 revlog，状态给「当前」的 S/D/due。
  const state = withProgress ? await loadState(stateDir) : null;
  const history = withProgress && historyDir ? await loadHistory(historyDir) : null;
  const noteCount = items.reduce((n, it) => n + buildNotes(it.entry, it.cards).length, 0);

  const apkg = await buildApkg(items, { deckName, state, history, mediaDir, warn });
  await writeFile(outFile, apkg);

  const resumed = [...(state?.values() ?? [])].filter((c) => c?.lastReview).length;
  const historyRows = [...(history?.values() ?? [])].reduce((n, l) => n + l.length, 0);
  console.log(
    `${C.green('✔')} 已导出 ${C.bold(outFile)} ` +
      C.dim(
        `(${noteCount} 张卡 · ${(apkg.length / 1024).toFixed(1)} KB · 牌组「${deckName}」` +
          ` · 带进度 ${Math.min(resumed, noteCount)} 张 · 历史 ${historyRows} 条)`,
      ),
  );

  for (const w of warns) console.log(`   ${C.yellow('warn ')} ${w}`);

  if (inspect) {
    const s = await summarizeApkg(apkg);
    const mediaCount = Object.keys(s.media).length;
    console.log(
      C.dim(
        `\n自检：tables=${s.tables.join(',')}  ver=${s.ver}  notes=${s.noteCount}  cards=${s.cardCount}` +
          `  models=${Object.keys(s.models).length}  media=${mediaCount}  revlog=${s.revlogCount}`,
      ),
    );
    for (const n of s.notes.slice(0, 20)) {
      const [, , prompt, answer] = n.flds.split('\x1f');
      const tag = n.tags.includes('dp::recall')
        ? 'recall'
        : n.tags.includes('dp::collocation')
          ? 'colloc'
          : 'prod';
      const prog = n.type === 2 ? `ivl=${s.cards.find((c) => c.nid === n.nid)?.ivl ?? '?'}d` : '新卡';
      console.log(`  ${C.dim(tag.padEnd(7))} ${C.bold(n.sfld || '—')}  ${prompt.slice(0, 22)}…  → ${answer}  ${C.dim(prog)}`);
    }
    if (s.notes.length > 20) console.log(C.dim(`  … 另有 ${s.notes.length - 20} 张`));
  }

  return 0;
}

const [cmd, ...rest] = process.argv.slice(2);

try {
  let code = 1;
  if (cmd === 'validate') code = await cmdValidate(rest);
  else if (cmd === 'demo') code = cmdDemo();
  else if (cmd === 'show') {
    if (!rest[0]) console.error('用法: node src/cli.js show <file.json>');
    else code = await cmdShow(rest[0]);
  }
  else if (cmd === 'plan') {
    const file = rest[0];
    const gi = rest.indexOf('--grades');
    const grades = gi >= 0 ? rest[gi + 1] : undefined;
    if (!file) {
      console.error('用法: node src/cli.js plan <file.json> [--grades 3,3,1,3]');
    } else {
      code = await cmdPlan(file, grades);
    }
  } else if (cmd === 'export') {
    code = await cmdExport(rest);
  } else if (cmd === 'study') {
    code = await cmdStudy(rest);
  } else if (cmd === 'stats') {
    code = await cmdStats(rest);
  } else if (cmd === 'coverage') {
    code = await cmdCoverage(rest);
  } else {
    console.log(
      'DicPlus CLI\n' +
        '  用法:\n' +
        '    validate <file|目录...>                  校验词条/题库，目录取其下 .json\n' +
        '    show <file>                              渲染三层卡片\n' +
        '    plan <file> [--grades 1,2,3,4]           调度预览\n' +
        '    study [--entries d] [--cards d] [--state d] [--max-new n | --all-new] [--dry-run]\n' +
        '    stats [--state d] [--history d] [--days 7] [--leech 4] [--retention 0.9]\n' +
        '    coverage [--entries d] [--cards d] [--top 15] [--missing 题型]   题库覆盖度（只报告）\n' +
        '    export <entry> [cards] [-o out.apkg] [--deck 名称] [--inspect]\n' +
        '    demo                                     FSRS 演示',
    );
    code = cmd ? 1 : 0;
  }
  process.exit(code);
} catch (e) {
  console.error(C.red(`错误: ${e.message}`));
  process.exit(1);
}
