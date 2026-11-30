/** `study`：交互式学习会话 */

import { validateCardSet } from '../../validate.js';
import { loadEntries, loadCardSets, loadState, joinDeck } from '../../deck.js';
import {
  startSession, current, answer, persistSession, recordAnswer, summary, humanizeMs,
} from '../../session.js';
import { newLeechesInLog } from '../../stats.js';
import { openReader, askCard, clearScreen, groupLocked, EOFError } from '../../ui.js';
import { parseFlags, str, num } from '../args.js';
import { C, siblingHistoryDir } from '../output.js';

export async function cmdStudy(args) {
  const { flags } = parseFlags(args, {
    string: ['--entries', '--cards', '--state', '--history', '--max-new', '--max-review', '--learning-wait'],
  });

  const entriesDir = str(flags, '--entries', 'data/entries');
  const cardsDir = str(flags, '--cards', 'data/cardsets');
  const stateDir = str(flags, '--state', 'data/state');
  // 历史默认放在状态目录的兄弟目录：data/state → data/history，
  // 这样只给一个 --state 就能同时定位两者，用户不必记两个路径。
  // --no-history 关掉记录（例如只想试跑、不想留痕迹）。
  const historyDir =
    flags.get('--no-history') === true
      ? null
      : str(flags, '--history', siblingHistoryDir(stateDir));

  const allNew = flags.get('--all-new') === true;
  if (allNew && flags.has('--max-new')) {
    console.error(C.red('--all-new 与 --max-new 不能同时用：前者是不设上限，后者是设上限。'));
    return 1;
  }
  // Infinity 让 buildQueue 的 slice(0, Infinity) 取全部，backlog 自然为 0
  const maxNew = allNew ? Number.POSITIVE_INFINITY : num(flags, '--max-new', 10);
  const maxReview = num(flags, '--max-review', 60);
  const dryRun = flags.get('--dry-run') === true;

  // 非交互（管道/重定向）时默认压缩学习步骤，否则会真的等满 10 分钟
  const isTTY = Boolean(process.stdin.isTTY);
  const learningWait = str(flags, '--learning-wait', isTTY ? 'honor' : 'compress');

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

      // 每答完一张立刻落盘。会话可能长达几十分钟，中途关窗口 / 断网 / 没电时，
      // 整体落盘会让这些作答全部丢失——而历史是 append-only 的既有承诺，
      // 承诺的前提就是「答完就已经写下去了」。recordAnswer 只追加未写过的部分。
      try {
        const recorded = await recordAnswer(session, stateDir, { historyDir });
        session = recorded.session;
      } catch (e) {
        // 写盘失败不该吞掉这一题：提示后继续，结束时还会再兜底写一次
        console.log(C.yellow(`  写入失败：${e.message}`) + C.dim('（会话继续，结束时重试）'));
      }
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
