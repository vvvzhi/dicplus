/**
 * 参数解析：把 `--flag value` / `--bool` / 位置参数分开。
 *
 * 各命令原来都手写一遍 for 循环。这里统一：给一份「带值的 flag 名单」，
 * 其余以 `-` 开头的当布尔开关，剩下的当位置参数。
 *
 * 带值 flag 没写值时按布尔 true 处理，交由各命令用 `str()` / `num()` 回退到默认值，
 * 与原 CLI 的行为保持一致（不因为拆分而改变报错时机）。
 */

/**
 * @param {string[]} argv
 * @param {{string?: string[], boolean?: string[]}} spec
 * @returns {{flags: Map<string, any>, positional: string[]}}
 */
export function parseFlags(argv, spec = {}) {
  const stringFlags = new Set(spec.string ?? []);
  const boolFlags = new Set(spec.boolean ?? []);
  const flags = new Map();
  const positional = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (stringFlags.has(a)) {
      const v = argv[i + 1];
      if (v !== undefined && !v.startsWith('-')) {
        flags.set(a, v);
        i++;
      } else {
        // 保持旧行为：--flag 没跟值时按开关处理，命令会用默认值兜底
        flags.set(a, true);
      }
    } else if (boolFlags.has(a) || a.startsWith('-')) {
      // 未声明的开关也接受：宁可宽松，也不要静默吞掉后面的位置参数
      flags.set(a, true);
    } else {
      positional.push(a);
    }
  }
  return { flags, positional };
}

/** 取字符串 flag，缺省给默认值 */
export const str = (flags, name, fallback = null) => {
  const v = flags.get(name);
  return typeof v === 'string' ? v : fallback;
};

/** 取布尔 flag */
export const bool = (flags, name) => flags.get(name) === true;

/** 取数字 flag，非法时用默认值 */
export function num(flags, name, fallback) {
  const v = flags.get(name);
  if (v === undefined || v === true) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
