/** `export`：单个词条或整库导出 .apkg */

import { writeFile } from 'node:fs/promises';
import { buildApkg, buildNotes, summarizeApkg } from '../../anki/apkg.js';
import { validateEntry } from '../../validate.js';
import { loadEntries, loadCardSets, loadState, loadHistory } from '../../deck.js';
import { CARD_TYPES } from '../../core/cardTypes.js';
import { parseFlags, str } from '../args.js';
import { C, siblingHistoryDir } from '../output.js';
import { loadJson, printResult } from '../common.js';

export async function cmdExport(args) {
  const { flags, positional } = parseFlags(args, {
    string: ['-o', '--deck', '--state', '--history', '--media', '--entries', '--cards'],
  });

  const outFile = str(flags, '-o', 'dicplus.apkg');
  const deckName = str(flags, '--deck', 'DicPlus · 英汉记忆词典');
  const inspect = flags.get('--inspect') === true;
  const stateDir = str(flags, '--state', 'data/state');
  const historyDir =
    flags.get('--no-history') === true
      ? null
      : str(flags, '--history', siblingHistoryDir(stateDir));
  const mediaDir = str(flags, '--media', '.');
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
    const entries = await loadEntries(str(flags, '--entries', 'data/entries'));
    const cardSets = await loadCardSets(str(flags, '--cards', 'data/cardsets'));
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
      C.dim(`整库导出：${items.length} 个词条，来自 ${str(flags, '--entries', 'data/entries')}`),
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
      const tag = n.tags.includes(`dp::${CARD_TYPES[0]}`)
        ? CARD_TYPES[0]
        : n.tags.includes(`dp::${CARD_TYPES[1]}`)
          ? 'colloc'
          : 'prod';
      const prog = n.type === 2 ? `ivl=${s.cards.find((c) => c.nid === n.nid)?.ivl ?? '?'}d` : '新卡';
      console.log(`  ${C.dim(tag.padEnd(7))} ${C.bold(n.sfld || '—')}  ${prompt.slice(0, 22)}…  → ${answer}  ${C.dim(prog)}`);
    }
    if (s.notes.length > 20) console.log(C.dim(`  … 另有 ${s.notes.length - 20} 张`));
  }

  return 0;
}
