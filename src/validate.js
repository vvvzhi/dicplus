/**
 * 词条校验：结构校验 + 词典学/记忆学质量规则。
 *
 * 设计原则：errors 阻断入库，warnings 只提示。
 * 质量规则对应 prompts/ 里的硬约束，改提示词时请同步改这里。
 */

const POS = ['n.', 'v.', 'adj.', 'adv.', 'prep.', 'conj.', 'pron.', 'det.', 'num.', 'int.', 'phrase', 'prefix', 'suffix'];
const REGISTERS = ['正式', '口语', '俚', '古', '贬', '褒', '术语', '禁忌', '中性'];
const BANDS = ['top1000', 'top3000', 'top6000', 'top10000', 'beyond'];
const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const MNEMONIC_STRATEGIES = ['词源理据', '构词分析', '语义联想', '谐音'];
const RELIABILITY = ['高', '中', '低'];
const TRANSLATION_TYPES = ['等义词', '近义词', '无对应词'];
const DIFFICULTY_KEYS = ['frequency', 'concreteness', 'spelling', 'semantic_transparency', 'interference', 'polysemy'];
const TRANSITIVITY = ['及物', '不及物', '及物/不及物', '系动词', 'n/a'];
const COUNTABILITY = ['可数', '不可数', '可数/不可数', 'n/a'];

/** 通用空句/直译腔模式（命中即示例质量警告） */
const GENERIC_EXAMPLE_PATTERNS = [
  /^this is a .{0,12}\.?$/i,
  /^i like .{0,12}\.?$/i,
  /^he is a .{0,12}\.?$/i,
  /^it is very .{0,12}\.?$/i,
];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNonEmptyStr = (v) => typeof v === 'string' && v.trim().length > 0;
const words = (s) => String(s).toLowerCase().match(/[a-z']+/g) ?? [];

/** 粗略词干：去掉常见屈折后缀，用于循环释义检测 */
function stem(word) {
  let w = word.toLowerCase();
  const suffixes = ['ingly', 'edly', 'ations', 'ation', 'ments', 'ment', 'ings', 'ing', 'ies', 'ied', 'es', 'ed', 's', 'ly', 'er', 'est'];
  for (const suf of suffixes) {
    if (w.length > suf.length + 3 && w.endsWith(suf)) {
      w = w.slice(0, -suf.length);
      break;
    }
  }
  return w;
}

function meanDifficulty(difficulty) {
  const values = DIFFICULTY_KEYS.map((k) => Number(difficulty?.[k]));
  if (values.some((v) => !Number.isFinite(v))) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** 与 prompts/10 中 srs_seed 公式保持一致 */
export function expectedSeed(difficulty) {
  const m = meanDifficulty(difficulty);
  if (m === null) return null;
  const d = Math.min(10, Math.max(1, 1 + 0.9 * m));
  const s = Math.min(8, Math.max(0.3, 2.5 * Math.exp(-0.35 * (m - 2))));
  return { initial_difficulty: Number(d.toFixed(2)), initial_stability: Number(s.toFixed(2)) };
}

export function validateEntry(entry) {
  const errors = [];
  const warnings = [];
  const err = (path, msg) => errors.push({ path, msg });
  const warn = (path, msg) => warnings.push({ path, msg });

  // ---------- 结构 ----------
  if (!isObj(entry)) return { ok: false, errors: [{ path: '$', msg: '词条必须是对象' }], warnings };

  for (const key of ['headword', 'phonetics', 'senses', 'memory', 'meta']) {
    if (!(key in entry)) err(key, '缺少必填字段');
  }

  if (!isNonEmptyStr(entry.headword)) err('headword', '词头必须是非空字符串');
  const headword = isNonEmptyStr(entry.headword) ? entry.headword.trim().toLowerCase() : '';

  if (isObj(entry.phonetics)) {
    for (const k of ['brE', 'amE']) {
      if (!isNonEmptyStr(entry.phonetics[k])) err(`phonetics.${k}`, '音标必填');
    }
  }

  if (entry.frequency) {
    if (!BANDS.includes(entry.frequency.band)) err('frequency.band', `非法频段：${entry.frequency.band}`);
    if (!CEFR.includes(entry.frequency.cefr)) err('frequency.cefr', `非法 CEFR：${entry.frequency.cefr}`);
  }

  if (!isObj(entry.meta)) {
    err('meta', '缺失或格式错误');
  } else {
    if (!isNonEmptyStr(entry.meta.version)) err('meta.version', '版本号必填');
    if (entry.meta.language_pair !== 'en-zh') err('meta.language_pair', '必须为 en-zh');
    if (!isNonEmptyStr(entry.meta.generated_by)) err('meta.generated_by', '生成器标识必填');
  }

  // ---------- 义项 ----------
  const senses = Array.isArray(entry.senses) ? entry.senses : [];
  if (senses.length === 0) err('senses', '至少一个义项');

  const seenIds = new Set();
  senses.forEach((s, i) => {
    const p = `senses[${i}]`;
    if (!isObj(s)) return err(p, '义项必须是对象');

    if (!isNonEmptyStr(s.id)) err(`${p}.id`, 'id 必填');
    else if (seenIds.has(s.id)) err(`${p}.id`, `id 重复：${s.id}`);
    else seenIds.add(s.id);

    if (!POS.includes(s.pos)) err(`${p}.pos`, `非法词性：${s.pos}`);
    if (!isNonEmptyStr(s.definition_en)) err(`${p}.definition_en`, '英文释义必填');
    if (!isNonEmptyStr(s.definition_zh)) err(`${p}.definition_zh`, '中文释义必填`');

    if (!Array.isArray(s.register) || s.register.length === 0) {
      err(`${p}.register`, '语域至少一个');
    } else {
      for (const r of s.register) if (!REGISTERS.includes(r)) err(`${p}.register`, `非法语域：${r}`);
    }

    if (s.grammar) {
      if (s.grammar.transitivity && !TRANSITIVITY.includes(s.grammar.transitivity)) {
        err(`${p}.grammar.transitivity`, `非法值：${s.grammar.transitivity}`);
      }
      if (s.grammar.countability && !COUNTABILITY.includes(s.grammar.countability)) {
        err(`${p}.grammar.countability`, `非法值：${s.grammar.countability}`);
      }
    }

    if (s.translation_type && !TRANSLATION_TYPES.includes(s.translation_type)) {
      err(`${p}.translation_type`, `非法值：${s.translation_type}`);
    }

    // 例句
    const examples = Array.isArray(s.examples) ? s.examples : [];
    if (examples.length === 0) err(`${p}.examples`, '至少一条例句');
    examples.forEach((ex, j) => {
      const ep = `${p}.examples[${j}]`;
      if (!isNonEmptyStr(ex?.en)) return err(ep, '英文例句必填');
      if (!isNonEmptyStr(ex?.zh)) err(ep, '中文译文必填');
      if (ex.en.trim().length < 6) err(ep, '例句过短，无法提供语境');
      if (GENERIC_EXAMPLE_PATTERNS.some((re) => re.test(ex.en.trim()))) {
        warn(ep, '例句疑似空泛套话，缺少情境');
      }
      if (!ex.context) warn(ep, '建议补 context 情境说明');
      // 直译腔粗判：中文译文与英文相同且不含汉字
      if (isNonEmptyStr(ex.zh) && !/[\u4e00-\u9fa5]/.test(ex.zh)) {
        err(ep, '中文译文不含汉字，疑似未翻译');
      }
    });

    // 词块
    if (!Array.isArray(s.chunks) || s.chunks.length < 2) {
      err(`${p}.chunks`, '每个义项至少 2 条高频搭配');
    }

    // 循环释义
    if (isNonEmptyStr(s.definition_en) && headword) {
      const root = stem(headword);
      const hit = words(s.definition_en).find((w) => w === headword || (root.length >= 4 && stem(w) === root));
      if (hit) warn(`${p}.definition_en`, `疑似循环释义：释义中出现「${hit}」`);
    }

    // 空转释义
    if (/的过程|的状态|的行为$/.test(s.definition_zh ?? '')) {
      warn(`${p}.definition_zh`, '疑似空转释义（「……的过程/状态」），请给可操作内容');
    }

    // 等义词需谨慎
    if (s.translation_type === '等义词' && !isNonEmptyStr(s.note)) {
      warn(`${p}.translation_type`, '标为「等义词」时建议在 note 说明适用边界');
    }
  });

  // 原型义排序
  const prototypes = senses.filter((s) => s?.is_prototype === true);
  if (prototypes.length > 1) err('senses', '只能有一个 is_prototype');
  if (prototypes.length === 1 && senses[0]?.is_prototype !== true) {
    err('senses[0].is_prototype', '原型义必须排在首位');
  }
  if (prototypes.length === 0) warn('senses', '未标记原型义，建议标注最核心最具体的义项');

  // ---------- 记忆字段 ----------
  const memory = isObj(entry.memory) ? entry.memory : null;
  if (!memory) {
    err('memory', '缺失或格式错误');
  } else {
    if (!isNonEmptyStr(memory.core_image)) err('memory.core_image', '核心画面必填');
    else if ([...memory.core_image].length > 25) warn('memory.core_image', '核心画面建议 ≤25 字');

    const m = memory.mnemonic;
    if (!isObj(m) || !isNonEmptyStr(m.text)) err('memory.mnemonic', '记忆锚点必填');
    else {
      if (!MNEMONIC_STRATEGIES.includes(m.strategy)) err('memory.mnemonic.strategy', `非法策略：${m.strategy}`);
      if (!RELIABILITY.includes(m.reliability)) err('memory.mnemonic.reliability', `非法可靠度：${m.reliability}`);
      if (m.strategy === '谐音' && m.reliability !== '低') {
        err('memory.mnemonic.reliability', '谐音策略必须标为「低」可靠');
      }
      if (m.strategy === '词源理据' && !(entry.meta?.sources?.length > 0)) {
        warn('memory.mnemonic.strategy', '使用「词源理据」但 meta.sources 为空，请确认可核对');
      }
      if (m.text.trim() === '无可靠锚点' && m.reliability !== '低') {
        err('memory.mnemonic.reliability', '无可靠锚点时应标为「低」');
      }
    }

    // 辨析 / 负迁移
    const contrast = Array.isArray(memory.contrast) ? memory.contrast : [];
    if (contrast.length === 0) warn('memory.contrast', '建议至少 1 组易混词辨析');
    if (contrast.length > 0 && !contrast.some((c) => isNonEmptyStr(c?.l1_interference))) {
      warn('memory.contrast', '未包含中文负迁移误用（l1_interference），这是本词典的核心价值之一');
    }
    contrast.forEach((c, i) => {
      const cp = `memory.contrast[${i}]`;
      if (!isNonEmptyStr(c?.with)) err(cp, 'with 必填');
      if (!isNonEmptyStr(c?.distinction)) err(cp, 'distinction 必填');
    });

    // 难度与播种
    const difficulty = memory.difficulty;
    if (!isObj(difficulty)) {
      err('memory.difficulty', '难度必填');
    } else {
      for (const k of DIFFICULTY_KEYS) {
        const v = difficulty[k];
        if (!Number.isInteger(v) || v < 0 || v > 5) err(`memory.difficulty.${k}`, '必须是 0–5 的整数');
      }
      const expected = expectedSeed(difficulty);
      const seed = memory.srs_seed;
      if (!isObj(seed)) {
        err('memory.srs_seed', '调度种子必填');
      } else {
        if (!(Number(seed.initial_stability) > 0)) err('memory.srs_seed.initial_stability', '必须 > 0（天）');
        const d = Number(seed.initial_difficulty);
        if (!(d >= 1 && d <= 10)) err('memory.srs_seed.initial_difficulty', '必须在 [1, 10]');
        if (!isNonEmptyStr(seed.derivation)) err('memory.srs_seed.derivation', '必须写明推导逻辑');
        if (expected) {
          const ds = Math.abs(Number(seed.initial_stability) - expected.initial_stability);
          const dd = Math.abs(d - expected.initial_difficulty);
          if (ds > 0.6 || dd > 0.4) {
            warn(
              'memory.srs_seed',
              `与 difficulty 推导值偏离较大：期望 S0≈${expected.initial_stability}d、D0≈${expected.initial_difficulty}`,
            );
          }
        }
      }
    }
  }

  // ---------- 认知负荷 ----------
  const first = senses[0];
  const l1Blocks = [
    entry.headword,
    entry.phonetics?.brE,
    first?.definition_zh,
    first?.examples?.[0]?.en,
    first?.chunks?.[0],
    memory?.core_image,
  ].filter(isNonEmptyStr);
  if (l1Blocks.length > 7) warn('$', `L1 首屏信息块 ${l1Blocks.length} 个，建议 ≤7`);

  return { ok: errors.length === 0, errors, warnings };
}

/** 汇总多词条校验结果 */
export function validateMany(entries) {
  const results = entries.map((e, i) => ({ index: i, headword: e?.headword ?? null, ...validateEntry(e) }));
  return {
    ok: results.every((r) => r.ok),
    total: results.length,
    failed: results.filter((r) => !r.ok).length,
    warningCount: results.reduce((n, r) => n + r.warnings.length, 0),
    results,
  };
}
