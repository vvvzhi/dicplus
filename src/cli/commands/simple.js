/** `demo` / `show` / `plan`：不写盘、不交互的三个小命令 */

import { createCard, simulate, retrievability, nextInterval } from '../../fsrs.js';
import { validateEntry } from '../../validate.js';
import { renderCard } from '../../render.js';
import { C, printScheduleTable } from '../output.js';
import { loadJson, printResult } from '../common.js';

export function cmdDemo() {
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

export async function cmdShow(file) {
  const entry = await loadJson(file);
  const result = validateEntry(entry);
  printResult(file, result);
  console.log(`\n${renderCard(entry)}\n`);
  return result.ok ? 0 : 1;
}

export async function cmdPlan(file, gradeArg) {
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
