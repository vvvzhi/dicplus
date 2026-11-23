#!/usr/bin/env node
/**
 * DicPlus CLI
 *
 *   node src/cli.js validate <file.json> [more.json...]
 *   node src/cli.js demo
 *   node src/cli.js plan <file.json> [--grades 3,3,2,1,3]
 */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { validateEntry, validateMany } from './validate.js';
import { createCard, review, simulate, retrievability, nextInterval } from './fsrs.js';
import { renderCard } from './render.js';
import { buildApkg, buildNotes, summarizeApkg } from './anki/apkg.js';
import { writeFile } from 'node:fs/promises';

const C = {
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
};

const GRADE_NAME = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' };
const fmtDate = (d) => d.toISOString().slice(0, 10);

/** 终端显示宽度：CJK 与全角字符占 2 列 */
const displayWidth = (s) =>
  [...String(s)].reduce((w, ch) => w + (/[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) ? 2 : 1), 0);

/** 按显示宽度右填充 */
const padEndW = (s, width) => String(s) + ' '.repeat(Math.max(0, width - displayWidth(s)));

const COLUMNS = [
  { key: 'step', header: '次', width: 5 },
  { key: 'grade', header: '评分', width: 8 },
  { key: 'due', header: '到期日', width: 13 },
  { key: 'interval', header: '间隔(天)', width: 10 },
  { key: 'stability', header: 'S(天)', width: 9 },
  { key: 'difficulty', header: 'D', width: 7 },
];

function printScheduleTable(steps) {
  console.log(COLUMNS.map((c) => padEndW(c.header, c.width)).join(''));
  for (const s of steps) {
    console.log(
      [
        padEndW(s.step, 5),
        padEndW(GRADE_NAME[s.grade], 8),
        padEndW(fmtDate(s.due), 13),
        padEndW(s.intervalDays, 10),
        padEndW(s.stability.toFixed(2), 9),
        padEndW(s.difficulty.toFixed(2), 7),
      ].join(''),
    );
  }
}

async function loadJson(file) {
  const text = await readFile(resolve(file), 'utf8');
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
  for (const e of result.errors) console.log(`   ${C.red('error')} ${C.dim(e.path)} ${e.msg}`);
  for (const w of result.warnings) console.log(`   ${C.yellow('warn ')} ${C.dim(w.path)} ${w.msg}`);
}

async function cmdValidate(files) {
  if (files.length === 0) {
    console.error('用法: node src/cli.js validate <file.json> [...]');
    return 1;
  }
  const entries = [];
  for (const f of files) entries.push(await loadJson(f));

  if (entries.length === 1) {
    const result = validateEntry(entries[0]);
    printResult(files[0], result);
    return result.ok ? 0 : 1;
  }

  const summary = validateMany(entries);
  summary.results.forEach((r, i) => printResult(files[i], r));
  console.log(
    `\n${summary.ok ? C.green('全部通过') : C.red('存在错误')}：` +
      `${summary.total} 条，失败 ${summary.failed}，提示 ${summary.warningCount}`,
  );
  return summary.ok ? 0 : 1;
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
 *   node src/cli.js export <entry.json> [cards.json] [-o out.apkg] [--deck 名称] [--inspect]
 */
async function cmdExport(args) {
  const positional = [];
  const flags = new Map();

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-o' || a === '--deck') {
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

  if (positional.length === 0) {
    console.error(
      '用法: node src/cli.js export <entry.json> [cards.json] [-o out.apkg] [--deck 名称] [--inspect]',
    );
    return 1;
  }

  const entryFile = positional[0];
  const cardsFile = positional[1] ?? entryFile.replace(/\.entry\.json$/, '.cards.json');

  const entry = await loadJson(entryFile);
  const verdict = validateEntry(entry);
  printResult(entryFile, verdict);
  if (!verdict.ok) {
    console.error(C.red('词条未通过校验，已中止导出。'));
    return 1;
  }

  const cardsDoc = await loadJson(cardsFile);
  const items = [{ entry, cards: cardsDoc }];

  const noteCount = buildNotes(entry, cardsDoc).length;
  const apkg = await buildApkg(items, { deckName });
  await writeFile(outFile, apkg);

  console.log(
    `${C.green('✔')} 已导出 ${C.bold(outFile)} ` +
      C.dim(`(${noteCount} 张卡 · ${(apkg.length / 1024).toFixed(1)} KB · 牌组「${deckName}」)`),
  );

  if (inspect) {
    const s = await summarizeApkg(apkg);
    console.log(
      C.dim(`\n自检：tables=${s.tables.join(',')}  ver=${s.ver}  notes=${s.noteCount}  cards=${s.cardCount}`),
    );
    for (const n of s.notes) {
      const [, , prompt, answer] = n.flds.split('\x1f');
      console.log(`  ${C.bold(n.sfld || '—')}  ${prompt.slice(0, 26)}…  → ${answer}`);
    }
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
  } else {
    console.log(
      'DicPlus CLI\n' +
        '  用法:\n' +
        '    validate <file...>                       校验词条\n' +
        '    show <file>                              渲染三层卡片\n' +
        '    plan <file> [--grades 1,2,3,4]           调度预览\n' +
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
