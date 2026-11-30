/**
 * 终端输出的共用件：颜色、显示宽度、表格对齐、日期与间隔格式。
 *
 * 这些原本散在 cli.js 顶部，被 validate / stats / coverage / export 各用一遍。
 * 拆出来之后各命令只关心「打印什么」，不再各自复制一份 ANSI 转义序列。
 * 色板与宽度的实现在 src/terminal.js，与学习界面 ui.js 共用。
 */

import { C, displayWidth, padEndW } from '../terminal.js';

export { C, displayWidth, padEndW };

export const GRADE_NAME = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' };

/** 日期显示：学习步骤是分钟级，同一天内必须能区分 */
export const fmtDate = (d, withTime = false) =>
  withTime ? d.toISOString().slice(0, 16).replace('T', ' ') : d.toISOString().slice(0, 10);

/** 学习期显示分钟，复习期显示天 */
export function fmtInterval(s) {
  if (s.state === 'learning' && s.intervalMinutes != null) return `${s.intervalMinutes} 分钟`;
  return `${s.intervalDays} 天`;
}

/**
 * 状态目录的兄弟目录放历史：`data/state` → `data/history`，其它名字加后缀。
 *
 * 这样只给一个 `--state` 就能同时定位两者，用户不必记两个路径。
 */
export function siblingHistoryDir(stateDir) {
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

const COLUMNS = [
  { key: 'step', header: '次', width: 5 },
  { key: 'grade', header: '评分', width: 8 },
  { key: 'phase', header: '阶段', width: 11 },
  { key: 'due', header: '到期日', width: 13 },
  { key: 'interval', header: '间隔', width: 11 },
  { key: 'stability', header: 'S(天)', width: 9 },
  { key: 'difficulty', header: 'D', width: 7 },
];

/** 打印 FSRS 调度表（plan / demo 共用） */
export function printScheduleTable(steps) {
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
