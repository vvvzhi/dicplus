/**
 * 学习统计：把「状态」与「历史」读成结论。
 *
 * 为什么单独一层：状态回答「每张卡现在什么水平」，历史回答「一路是怎么走过来的」，
 * 但两者都不直接回答学习者真正会问的问题——
 *   「下周会堆多少张？」「我的实际遗忘率是不是比设定高？」「哪些词怎么练都记不住？」
 * 这三个问题的答案必须由跨卡、跨时间的聚合算出来，所以放在这里而不是塞进 session。
 *
 * 全部是纯函数，不读文件、不打印，方便测试。
 */

const DAY = 86400000;

/**
 * 顽固词（leech）阈值。
 *
 * Anki 默认 8，但那是给几万张卡的大库用的。本仓库一个词条只有 1–3 张卡，
 * 同一个义项的同一题型忘到第 4 次，已经足够说明「这个编码没起作用」，
 * 再往后多刷几遍只是重复无效动作。宁可早点把问题交回给内容层。
 */
export const DEFAULT_LEECH_THRESHOLD = 4;

const TYPE_ORDER = ['recall', 'collocation', 'production'];

/** 这张卡是否已进入顽固名单 */
export function isLeech(card, threshold = DEFAULT_LEECH_THRESHOLD) {
  return Number(card?.lapses ?? 0) >= threshold;
}

/**
 * 到期预测：未来 `days` 天每天到期多少张。
 *
 * 逾期卡算进「今天」——它们本来今天就该做，只是被拖到了现在。
 * 新卡（从未作答）不计入：它们没有 due，是「随时可学」而不是「欠着」。
 *
 * @param {Map<string, object>|Array<object>} states key → card，或 card 数组
 * @param {{now?: Date, days?: number}} [opts]
 * @returns {{days:number, buckets:Array<{offset:number,date:Date,count:number}>,
 *            overdue:number, today:number, scheduled:number,
 *            learning:number, reviewing:number}}
 */
export function forecast(states, opts = {}) {
  const { now = new Date(), days = 7 } = opts;
  const cards = states instanceof Map ? [...states.values()] : (states ?? []);

  const buckets = Array.from({ length: days }, (_, offset) => ({
    offset,
    date: new Date(now.getTime() + offset * DAY),
    count: 0,
  }));

  let overdue = 0;
  let scheduled = 0;
  let learning = 0;
  let reviewing = 0;

  for (const card of cards) {
    // 没作答过的卡没有可靠的 due，不算进「欠着的工作量」
    if (!card?.due || !card.lastReview) continue;
    scheduled++;
    if (card.state === 'learning') learning++;
    else reviewing++;

    const ms = new Date(card.due).getTime() - now.getTime();
    if (!Number.isFinite(ms)) continue;
    if (ms < 0) {
      overdue++;
      buckets[0].count++;
      continue;
    }
    const offset = Math.floor(ms / DAY);
    if (offset < days) buckets[offset].count++;
  }

  return {
    days,
    buckets,
    overdue,
    today: buckets[0]?.count ?? 0,
    scheduled,
    learning,
    reviewing,
  };
}

/**
 * 一条历史记录是否算「一次真正的复习提取」。
 *
 * 只取作答前已毕业（state === 'review'）的记录：
 *  - 学习步骤里的作答不是提取练习，几分钟前刚见过，算进保留率会虚高；
 *  - 重学循环里的作答虽然前态也是 learning，但它反映的是遗忘之后的补救，
 *    真正的遗忘事件已经记在「从 review 掉出去」那一条上了。
 */
export function isRetrievalAttempt(record) {
  return record?.stateBefore === 'review';
}

/**
 * 单张卡（或一组记录）的保留率。
 *
 * 用 Anki 的口径：**Again 算遗忘，Hard/Good/Easy 都算想起来了**。
 * 这不是笔误——Hard 意味着「想起来了，但很吃力」，而保留率的定义是
 * 「到点还能不能提取出来」，吃力不影响提取成功。
 *
 * @param {Array<object>} records
 * @returns {{reviews:number, again:number, retention:number|null}}
 */
export function retentionOf(records) {
  const attempts = (records ?? []).filter(isRetrievalAttempt);
  if (attempts.length === 0) return { reviews: 0, again: 0, retention: null };
  const again = attempts.filter((r) => Number(r.grade) === 1).length;
  return { reviews: attempts.length, again, retention: 1 - again / attempts.length };
}

function typeOfRecord(record, key) {
  if (typeof record?.type === 'string' && record.type) return record.type;
  // 旧记录没有 type 字段时，从状态键里取：headword::sense::type
  const parts = String(record?.key ?? key ?? '').split('::');
  return parts.length >= 3 ? parts[parts.length - 1] : '未知';
}

/**
 * 汇总保留率：总计 + 按题型。
 *
 * 按题型分开是有意义的：production 要现造句，负荷远高于再认，它的保留率
 * 明显更低就说明「解锁门槛」或题目难度需要调整，而混在一起看只会被平均掉。
 *
 * @param {Map<string, object[]>} history key → 记录（按时间升序）
 * @returns {{reviews:number, again:number, retention:number|null,
 *            byType:Array<{type:string,reviews:number,again:number,retention:number|null}>}}
 */
export function retentionStats(history) {
  const overall = { reviews: 0, again: 0 };
  const perType = new Map();

  for (const [key, records] of history?.entries?.() ?? []) {
    for (const r of records ?? []) {
      if (!isRetrievalAttempt(r)) continue;
      const type = typeOfRecord(r, key);
      if (!perType.has(type)) perType.set(type, { reviews: 0, again: 0 });
      const bucket = perType.get(type);
      overall.reviews++;
      bucket.reviews++;
      if (Number(r.grade) === 1) {
        overall.again++;
        bucket.again++;
      }
    }
  }

  const byType = [...perType]
    .map(([type, v]) => ({ type, ...v, retention: v.reviews ? 1 - v.again / v.reviews : null }))
    .sort((a, b) => {
      const ia = TYPE_ORDER.indexOf(a.type);
      const ib = TYPE_ORDER.indexOf(b.type);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.type.localeCompare(b.type);
    });

  return {
    ...overall,
    retention: overall.reviews ? 1 - overall.again / overall.reviews : null,
    byType,
  };
}

/**
 * 顽固词清单：哪些词反复遗忘，以及它当前的记忆锚点是什么。
 *
 * 关键是把「调度问题」翻译回「内容问题」：同一张卡忘到第 4 次，多半不是
 * 练得不够，而是 mnemonic / core_image 没建立起有效连接。所以这里把
 * 该词的记忆策略与可靠性一并列出来——谐音类最常失效。
 *
 * **按词条聚合，不按卡列出。** 同一个词的 recall / collocation / production
 * 共用一套 mnemonic 与 core_image，分三行只是把同一句话抄三遍，
 * 反而看不出「这个词整体没记牢」。
 *
 * @param {Map<string, object>} states key → card
 * @param {Array<object>} entries 词条数组（用于取义项与记忆字段）
 * @param {{threshold?: number}} [opts]
 */
export function collectLeeches(states, entries = [], opts = {}) {
  const { threshold = DEFAULT_LEECH_THRESHOLD } = opts;
  const byHeadword = new Map(entries.map((e) => [e?.headword, e]));
  const grouped = new Map();

  for (const [key, card] of states ?? []) {
    if (!isLeech(card, threshold)) continue;
    const [headword, senseId, type] = String(key).split('::');
    const gk = senseId ? `${headword}::${senseId}` : headword;

    if (!grouped.has(gk)) {
      const entry = byHeadword.get(headword);
      const sense = entry?.senses?.find((s) => s.id === senseId);
      grouped.set(gk, {
        key: gk,
        headword,
        sense_id: senseId ?? null,
        /** 顽固的是哪几张卡：一个词可能 recall 记得住、production 记不住 */
        types: [],
        /** 该词所有顽固卡的遗忘次数合计 */
        lapses: 0,
        /** 单卡最高遗忘次数，排序用它（合计会被卡片数量放大） */
        maxLapses: 0,
        reps: 0,
        state: card.state ?? null,
        stability: Number(card.stability ?? 0),
        definition_zh: sense?.definition_zh ?? null,
        strategy: entry?.memory?.mnemonic?.strategy ?? null,
        reliability: entry?.memory?.mnemonic?.reliability ?? null,
        core_image: entry?.memory?.core_image ?? null,
      });
    }

    const g = grouped.get(gk);
    if (type) g.types.push(type);
    g.lapses += Number(card.lapses ?? 0);
    g.maxLapses = Math.max(g.maxLapses, Number(card.lapses ?? 0));
    g.reps += Number(card.reps ?? 0);
    // 多张卡取最弱的那张：稳定性最低的才是瓶颈
    const s = Number(card.stability);
    if (Number.isFinite(s) && (g.stability === 0 || s < g.stability)) g.stability = s;
  }

  const out = [...grouped.values()].map((g) => ({
    ...g,
    types: TYPE_ORDER.filter((t) => g.types.includes(t)).concat(
      g.types.filter((t) => !TYPE_ORDER.includes(t)),
    ),
  }));

  out.sort(
    (a, b) =>
      b.maxLapses - a.maxLapses ||
      b.lapses - a.lapses ||
      String(a.headword).localeCompare(String(b.headword)),
  );
  return out;
}

/**
 * 本次会话里刚跨过阈值、进入顽固名单的卡。
 *
 * 只看「之前低于阈值、现在达到阈值」的：已经顽固的卡每次复习都提醒一遍
 * 会变成噪音，而学习者真正需要知道的是「这张卡刚刚变坏了」。
 *
 * @param {Array<object>} log 会话的逐次作答记录（需含 lapsesBefore / lapses）
 * @param {{threshold?: number}} [opts]
 * @returns {Array<{key:string, headword:string, sense_id:string|null,
 *                  type:string|null, lapses:number}>}
 */
export function newLeechesInLog(log, opts = {}) {
  const { threshold = DEFAULT_LEECH_THRESHOLD } = opts;
  const crossed = new Map();
  for (const e of log ?? []) {
    // 缺 lapsesBefore 的旧记录无法判断「之前几次」，
    // 当成 0 会把早就顽固的卡误报成「刚刚变坏」，宁可不报。
    if (e?.lapsesBefore == null) continue;
    const before = Number(e.lapsesBefore);
    const after = Number(e.lapses ?? before);
    if (before < threshold && after >= threshold) {
      const prev = crossed.get(e.key);
      crossed.set(e.key, {
        key: e.key,
        headword: e.headword ?? String(e.key).split('::')[0],
        sense_id: e.sense_id ?? null,
        type: e.type ?? null,
        // 首次跨过阈值才算「刚刚变坏」，但次数取本次会话里的最新值：
        // 同一张卡在同一会话里又忘一次，说「累计 3 次」就不如实了。
        lapses: Math.max(after, prev?.lapses ?? 0),
      });
    } else if (crossed.has(e.key)) {
      crossed.get(e.key).lapses = Math.max(after, crossed.get(e.key).lapses);
    }
  }
  return [...crossed.values()].map((l) => ({
    ...l,
    label: l.sense_id ? `${l.headword}(${l.sense_id})` : l.headword,
  }));
}

/** 保留率显示成百分比；无样本时给一个占位符而不是 0% */
export function formatPct(ratio, digits = 1) {
  if (ratio == null || !Number.isFinite(ratio)) return '—';
  return `${(ratio * 100).toFixed(digits)}%`;
}
