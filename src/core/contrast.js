/**
 * 义项级易错提示的选取：`memory.contrast[].l1_interference` 该显示哪一条。
 *
 * 这个选择有两个调用方，而且它们**必须给出同一个答案**：
 *  - `src/ui.js: renderAnswer`   终端里学完一张卡看到的「易错」
 *  - `src/anki/apkg.js: renderDetail`  导出后学习者在 Anki 里每天看到的「易错」
 *
 * 两处各写一份就会分叉，而分叉的后果不是「显示得不够好」，是**显示别人的错**：
 * `break` 有五个义项（弄碎 / 抛锚 / 暂停 / 违反 / 休息），若「暂停」的卡上挂着
 * 「*The window is break.*」这条拼写错误，学生记下的是另一个义项的错误。
 * 这种错在数据上完全合法，校验器抓不到，只有一次真跑才能看见——所以规则收在一处。
 *
 * 选取顺序（唯一正确顺序，不可对调）：
 *  1. 标了 `sense_id` 且等于当前义项 → 专属条目，永远优先；
 *  2. 没标 `sense_id` → 兜底条目，只在整个词都成立时才用（拼写、屈折这类）；
 *  3. 都没有 → 不显示，宁可空着，也不拿别的义项的错顶上。
 *
 * 第 1 条压过第 2 条是关键：`find((c) => !c.sense_id || c.sense_id === senseId)`
 * 会把兜底条目排到专属条目前面（短路求值先命中 `!c.sense_id`），
 * 于是标了 `sense_id` 的专属条目反而永远用不上。
 */

const isNonEmptyStr = (v) => typeof v === 'string' && v.trim().length > 0;

/**
 * 取某个义项该显示的负迁移提示。
 *
 * @param {object} entry             词条
 * @param {string|null} [senseId]    当前义项；缺省时退回首个义项
 * @returns {object|null}            命中的 contrast 条目，没有则 null
 */
export function interferenceFor(entry, senseId) {
  const contrast = Array.isArray(entry?.memory?.contrast) ? entry.memory.contrast : [];
  if (contrast.length === 0) return null;

  const id = isNonEmptyStr(senseId) ? senseId : entry?.senses?.[0]?.id ?? null;

  // 1) 当前义项的专属条目
  if (isNonEmptyStr(id)) {
    const own = contrast.find((c) => isNonEmptyStr(c?.l1_interference) && c.sense_id === id);
    if (own) return own;
  }

  // 2) 对整个词都成立的兜底条目（拼写、屈折、词形）
  const shared = contrast.find((c) => isNonEmptyStr(c?.l1_interference) && !isNonEmptyStr(c?.sense_id));
  if (shared) return shared;

  // 3) 没有专属、也没有兜底：不拿别的义项的错顶上
  return null;
}

/**
 * 同上，但只返回那句话，供渲染层直接拼接。
 *
 * @param {object} entry
 * @param {string|null} [senseId]
 * @returns {string|null}
 */
export function interferenceTextFor(entry, senseId) {
  const hit = interferenceFor(entry, senseId);
  return isNonEmptyStr(hit?.l1_interference) ? hit.l1_interference : null;
}
