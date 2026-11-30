/**
 * 词条校验：结构校验（走 schema）+ 词典学/记忆学质量规则。
 *
 * 设计原则：errors 阻断入库，warnings 只提示。
 * 结构由 schema/entry.schema.json 单点定义，这里**不再重复校验类型与枚举**，
 * 只做 schema 表达不了的跨字段规则（循环释义、谐音必须低可靠、种子自洽等）。
 * 质量规则对应 prompts/ 里的硬约束，改提示词时请同步改这里。
 */

import { entrySchema, cardsSchema, validateAgainstSchema } from './schema.js';
import { CARD_TYPES } from './core/cardTypes.js';

const DIFFICULTY_KEYS = ['frequency', 'concreteness', 'spelling', 'semantic_transparency', 'interference', 'polysemy'];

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

/**
 * 在 definition_en 中查找被释词或其同根词（循环释义）。
 * 验收里这是**一票否决**，普通校验里只是 warning，所以抽成独立函数供两处共用。
 * @returns {string|null} 命中的词，没有则 null
 */
export function detectCircular(definitionEn, headword) {
  if (!isNonEmptyStr(definitionEn) || !isNonEmptyStr(headword)) return null;
  const hw = headword.trim().toLowerCase();
  const defWords = words(definitionEn);

  // 短语词头（carry out）整串命中才算循环释义。
  // 单字比对对它完全失效：`w === hw` 永远不成立（w 是单个词），
  // 而 `stem('carry out')` 还是 'carry out'，跟任何单词都对不上——
  // 于是释义里原样抄一遍短语也查不出来。
  const hwWords = words(hw);
  if (hwWords.length > 1) {
    return containsPhrase(defWords, hwWords) ? hw : null;
  }

  const root = stem(hw);
  return defWords.find((w) => w === hw || (root.length >= 4 && stem(w) === root)) ?? null;
}

/**
 * 答案里的功能词。短语动词的答案是多词的（deal with / put off / carry out），
 * 若把整串当一个词去比对，`stem('deal with')` 得到「deal wit」，永远匹配不上，
 * 泄露检测会静默失效。所以按词切开，但跳过这些在题干里必然出现的词。
 */
const FUNCTION_WORDS = new Set([
  'a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'by', 'for', 'with', 'from',
  'up', 'down', 'off', 'out', 'over', 'back', 'away', 'through', 'into', 'about',
  'as', 'and', 'or', 'one', 'ones', 'it', 'this', 'that', 'sb', 'sth',
  'something', 'somebody', 'be', 'is', 'are', 'was', 'were', 'been', 'being',
  'do', 'does', 'did', 'done', 'have', 'has', 'had',
]);

/**
 * 题干是否泄露答案（recall 卡的主动回忆会失效）。
 *
 * 单字答案按词干比对；短语答案逐词比对，只跳过功能词——
 * 这样 `deal with` 会因题干出现「deal」而命中，`put off` 会因「put」而命中。
 *
 * `extraForms` 与 `answerMentionsHeadword` 同理：规则还原不到 `ran` / `went`
 * 这类不规则形式，题干里写「He ran ...」就不会被认出是泄露。
 *
 * @param {string} prompt
 * @param {string} answer
 * @param {string[]} [extraForms]
 * @returns {string|null} 泄露的词
 */
export function detectAnswerLeak(prompt, answer, extraForms = []) {
  if (!isNonEmptyStr(prompt) || !isNonEmptyStr(answer)) return null;
  const promptWords = words(prompt);

  // 多词形式按整串找；代词把短语劈开时（bring it up）退回可分离匹配。
  const leakedPhrase = (Array.isArray(extraForms) ? extraForms : [])
    .filter(isNonEmptyStr)
    .map((f) => f.trim().toLowerCase())
    .find((f) => {
      const ws = words(f);
      return ws.length > 1 && matchesPhraseForm(promptWords, ws);
    });
  if (leakedPhrase) return leakedPhrase;

  const extra = new Set(
    (Array.isArray(extraForms) ? extraForms : [])
      .filter(isNonEmptyStr)
      .flatMap((f) => [f.trim().toLowerCase(), ...formKeys(f)]),
  );
  const tokens = words(answer).filter((w) => w.length >= 2 && !FUNCTION_WORDS.has(w));
  for (const t of tokens) {
    const root = stem(t);
    const hit = promptWords.find((w) => {
      if (extra.has(w)) return true;
      return w === t || (root.length >= 4 && stem(w) === root);
    });
    if (hit) return hit;
  }
  return null;
}

/**
 * 词形归一：用于「答案是否真的提到该词」的比对。
 * 容忍常见屈折与拼写交替（shelves↔shelf、carried↔carry、discounted↔discount）。
 */
function formKeys(w) {
  const base = String(w).toLowerCase();
  return new Set([
    base,
    stem(base),
    base.replace(/ied$/, 'y').replace(/ies$/, 'y'),
    base.replace(/ves$/, 'f'),
    base.replace(/ves$/, 'fe'),
    base.replace(/(ing|ed|es|s)$/, ''),
    base.replace(/ly$/, ''),
  ]);
}

/**
 * 答案里是否真的出现了这个词。
 *
 * 每张卡都属于某个词头，状态按 `词头::义项::题型` 落盘。答案里如果没有这个词，
 * 这张卡实际在考别的词，学到的进度却记在这个词名下——状态与内容脱节。
 * 短语词头取实词部分（`deal with` 要求出现 `deal`）。
 *
 * `extraForms` 用来补齐规则还原不到的屈折形式。`formKeys` 只会切后缀，
 * 碰上 `run` → `ran` 这种不规则变化就失效（`stem('ran')` 还是 `ran`），
 * 于是「用 ran 造句」会被误判成「答案没出现 run」。词条自己的 `pos_forms`
 * 已经声明了这些形式，直接传进来即可，不必在代码里维护动词表。
 *
 * @param {string} text
 * @param {string} headword
 * @param {string[]} [extraForms]  该词的已知屈折形式，如 ['ran', 'running']
 */
export function answerMentionsHeadword(text, headword, extraForms = []) {
  if (!isNonEmptyStr(text) || !isNonEmptyStr(headword)) return true;
  const tokens = words(headword).filter((w) => w.length >= 2 && !FUNCTION_WORDS.has(w));
  if (tokens.length === 0) return true;

  const textWords = words(text);

  // 多词形式不能拆成单个词比对：`putting` 的词干是 `putt`，`off` 又是功能词被跳过。
  // 但也不能只认连续整串——代词会把短语劈开（`put it off`）。
  const phraseForms = (Array.isArray(extraForms) ? extraForms : [])
    .filter(isNonEmptyStr)
    .map((f) => words(f))
    .filter((ws) => ws.length > 1);
  if (phraseForms.some((ws) => matchesPhraseForm(textWords, ws))) return true;

  const extra = new Set(
    (Array.isArray(extraForms) ? extraForms : [])
      .filter(isNonEmptyStr)
      .flatMap((f) => [f.trim().toLowerCase(), ...formKeys(f)]),
  );

  return tokens.some((t) => {
    const want = formKeys(t);
    return textWords.some((w) => {
      const lower = w.toLowerCase();
      if (extra.has(lower)) return true;
      for (const k of formKeys(w)) if (want.has(k)) return true;
      return false;
    });
  });
}

/** 文本词序列里是否连续出现某短语 */
function containsPhrase(textWords, phraseWords) {
  if (phraseWords.length === 0) return false;
  for (let i = 0; i + phraseWords.length <= textWords.length; i++) {
    let ok = true;
    for (let j = 0; j < phraseWords.length; j++) {
      if (textWords[i + j] !== phraseWords[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

/** 可分离短语的形式里，哪些词不算「内容」（占了位置但不承载意义） */
const PLACEHOLDERS = new Set(['sb', 'sth', 'a', 'an', 'the']);

/** 文本里是否出现某个词（容忍屈折变化） */
function mentionsWord(textWords, want) {
  const keys = formKeys(want);
  return textWords.some((w) => {
    if (w === want) return true;
    for (const k of formKeys(w)) if (keys.has(k)) return true;
    return false;
  });
}

/**
 * 文本是否用到了某个多词形式。
 *
 * 先试连续整串（`carried out`）；失败再试「可分离」形式：
 * 短语动词的宾语是代词时会把短语劈开（bring it up / put them off），
 * 此时内容词与小品词都不再相邻，整串匹配必然失败。
 *
 * 拆开匹配必须同时要求**内容词**与**小品词**都在场，
 * 不能只要求内容词——否则 `I brought the cake` 会被当成用到了 bring up。
 *
 * @param {string[]} textWords
 * @param {string[]} formWords  形式本身切成的词，如 ['brought','up']
 */
function matchesPhraseForm(textWords, formWords) {
  if (containsPhrase(textWords, formWords)) return true;

  const content = formWords.filter((w) => w.length >= 2 && !FUNCTION_WORDS.has(w));
  if (content.length === 0) return false;
  if (!content.every((c) => mentionsWord(textWords, c))) return false;

  const particles = formWords.filter((w) => FUNCTION_WORDS.has(w) && !PLACEHOLDERS.has(w));
  return particles.every((p) => textWords.includes(p));
}

export function validateEntry(entry) {
  const errors = [];
  const warnings = [];
  const err = (path, msg) => errors.push({ path, msg });
  const warn = (path, msg) => warnings.push({ path, msg });

  // ---------- 结构（schema 是唯一事实源，见 schema/entry.schema.json） ----------
  if (!isObj(entry)) return { ok: false, errors: [{ path: '$', msg: '词条必须是对象' }], warnings };

  for (const e of validateAgainstSchema(entry, entrySchema())) {
    err(e.path, e.message);
  }

  // schema 只约束类型与非空，管不到「纯空白」这类退化输入
  const headword = isNonEmptyStr(entry.headword) ? entry.headword.trim().toLowerCase() : '';
  if (!headword) err('headword', '词头必须是非空字符串');

  if (isObj(entry.phonetics)) {
    for (const k of ['brE', 'amE']) {
      if (!isNonEmptyStr(entry.phonetics[k])) err(`phonetics.${k}`, '音标必填');
    }
  }

  // 语义场：过宽的标签会让交错练习形同虚设
  if (isNonEmptyStr(entry.semantic_field)) {
    const field = entry.semantic_field.trim().toLowerCase();
    const TOO_BROAD = ['general', 'noun', 'verb', 'adjective', 'word', 'english', 'misc', 'other'];
    if (TOO_BROAD.includes(field)) {
      warn('semantic_field', `语义场「${field}」过宽，交错练习将失效，请写具体场域（如 money / bargaining）`);
    } else if (headword && field === headword) {
      warn('semantic_field', '语义场不应等于词头本身，否则每个词都自成一类');
    }
  }

  // ---------- 义项 ----------
  const senses = Array.isArray(entry.senses) ? entry.senses : [];

  const seenIds = new Set();
  senses.forEach((s, i) => {
    const p = `senses[${i}]`;
    if (!isObj(s)) return err(p, '义项必须是对象');

    // 唯一性 schema 表达不了，仍需在此检查
    if (isNonEmptyStr(s.id)) {
      if (seenIds.has(s.id)) err(`${p}.id`, `id 重复：${s.id}`);
      else seenIds.add(s.id);
    }

    // 例句
    const examples = Array.isArray(s.examples) ? s.examples : [];
    examples.forEach((ex, j) => {
      const ep = `${p}.examples[${j}]`;
      if (typeof ex?.en === 'string' && ex.en.trim().length < 6) err(ep, '例句过短，无法提供语境');
      if (typeof ex?.en === 'string' && GENERIC_EXAMPLE_PATTERNS.some((re) => re.test(ex.en.trim()))) {
        warn(ep, '例句疑似空泛套话，缺少情境');
      }
      if (isObj(ex) && !ex.context) warn(ep, '建议补 context 情境说明');
      // 直译腔粗判：中文译文不含汉字
      if (isNonEmptyStr(ex?.zh) && !/[\u4e00-\u9fa5]/.test(ex.zh)) {
        err(ep, '中文译文不含汉字，疑似未翻译');
      }
    });

    // 循环释义
    const circular = detectCircular(s.definition_en, headword);
    if (circular) warn(`${p}.definition_en`, `疑似循环释义：释义中出现「${circular}」`);

    // 空转释义
    if (/的过程|的状态|的行为$/.test(s.definition_zh ?? '')) {
      warn(`${p}.definition_zh`, '疑似空转释义（「……的过程/状态」），请给可操作内容');
    }

    // 等义词需谨慎
    if (s.translation_type === '等义词' && !isNonEmptyStr(s.note)) {
      warn(`${p}.translation_type`, '标为「等义词」时建议在 note 说明适用边界');
    }

    // 语域标注若只是标签而不交代场合，学习者无法判断什么时候能用
    const register = Array.isArray(s.register) ? s.register : [];
    const RISKY = ['俚', '禁忌', '古'];
    const risky = register.filter((r) => RISKY.includes(r));
    if (risky.length > 0 && isNonEmptyStr(s.note)) {
      const explained = /正式|书面|口语|场合|语境|语域|粗|礼貌|冒犯|客户|长辈|媒体|电视|报(告|纸)|学(术|校)|禁用|避免/.test(s.note);
      if (!explained) {
        warn(`${p}.note`, `标了「${risky.join('/')}」但 note 未交代可用场合，学习者无法判断边界`);
      }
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
    if (isObj(m) && isNonEmptyStr(m.text)) {
      // 跨字段规则：strategy 与 reliability 的搭配，schema 表达不了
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
      if (!isNonEmptyStr(c?.sense_id)) return;
      const known = new Set(senses.map((s) => s?.id).filter(isNonEmptyStr));
      if (known.size > 0 && !known.has(c.sense_id)) {
        err(`memory.contrast[${i}].sense_id`, `没有义项「${c.sense_id}」，答案页永远匹配不到这条易错提示`);
      }
    });

    // 多义词的易错提示必须按义项分开。
    //
    // 答案页只展示「当前训练义项」的那条 l1_interference（src/ui.js 的 renderAnswer）。
    // 若一条都没标 sense_id，所有义项就只能共用第一条——学「（活动）暂停」时
    // 屏幕上挂着「车抛锚」的错误，学生记下的是别人的错。数据上不报错，
    // 但这是静默失效，所以在这里拦一道。
    const withL1 = contrast.filter((c) => isNonEmptyStr(c?.l1_interference));
    const ids = senses.map((s) => s?.id).filter(isNonEmptyStr);
    if (senses.length > 1 && withL1.length > 0 && ids.length > 0) {
      if (!withL1.some((c) => isNonEmptyStr(c.sense_id))) {
        warn(
          'memory.contrast',
          `多义词（${senses.length} 个义项）的负迁移提示一条都没标 sense_id，答案页会把同一条提示挂到每个义项上`,
        );
      } else {
        const tagged = new Set(withL1.map((c) => c.sense_id).filter(isNonEmptyStr));
        const bare = withL1.filter((c) => !isNonEmptyStr(c.sense_id));
        const lonely = ids.filter((id) => !tagged.has(id));
        if (lonely.length > 0) {
          // 不标 sense_id 的条目只当兜底（多为拼写、屈折这类对全词都成立的提示），
          // 顶不上「这个义项自己的中文负迁移」。缺了就提示，让作者补一条专属的。
          const fallback = bare.length > 0 ? `，目前只能退回通用条目（${bare.map((c) => c.with).join('/')}）` : '';
          warn(
            'memory.contrast',
            `义项 ${lonely.join('、')} 没有专属的负迁移提示${fallback}`,
          );
        }
      }
    }

    // 难度与播种：两值的自洽关系 schema 表达不了
    const difficulty = isObj(memory.difficulty) ? memory.difficulty : null;
    if (difficulty && isObj(memory.srs_seed)) {
      const expected = expectedSeed(difficulty);
      const seed = memory.srs_seed;
      const ds = Math.abs(Number(seed.initial_stability) - expected.initial_stability);
      const dd = Math.abs(Number(seed.initial_difficulty) - expected.initial_difficulty);
      if (ds > 0.6 || dd > 0.4) {
        warn(
          'memory.srs_seed',
          `与 difficulty 推导值偏离较大：期望 S0≈${expected.initial_stability}d、D0≈${expected.initial_difficulty}`,
        );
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

  // ---------- 义项级记忆锚 ----------
  //
  // 多义词的义项跨度大时（如 match 的「相配 / 比赛」），只靠一个词条级
  // core_image 会让每个义项都看到同一张画面——学到「比赛」还在想「配对」。
  //
  // 只报「写了一半」的情况：现有几百个词条一条都没写过，若对「全都没写」
  // 也报 warning，整库会立刻变成几百条提示，`0 warning` 门槛当场失效。
  // 所以规则是：要么都不写（旧数据，回退词条级画面），要么每个义项都写全。
  {
    const realSenses = senses.filter(isObj);
    const withOwn = realSenses.filter((s) => isNonEmptyStr(s?.memory?.core_image));
    if (withOwn.length > 0 && withOwn.length < realSenses.length) {
      const missing = realSenses
        .filter((s) => !isNonEmptyStr(s?.memory?.core_image))
        .map((s) => s.id)
        .filter(isNonEmptyStr);
      warn(
        'senses[].memory',
        `义项 ${missing.join('、')} 缺自己的 core_image，会回退到词条级画面；义项级记忆锚要么都写，要么都不写`,
      );
    }
    for (const [i, s] of realSenses.entries()) {
      const img = s?.memory?.core_image;
      if (isNonEmptyStr(img) && [...img].length > 25) {
        warn(`senses[${i}].memory.core_image`, '义项画面建议 ≤25 字');
      }
      const m = s?.memory?.mnemonic;
      if (isObj(m) && m.strategy === '谐音' && m.reliability !== '低') {
        err(`senses[${i}].memory.mnemonic.reliability`, '谐音策略必须标为「低」可靠');
      }
    }
  }

  return { ok: errors.length === 0, headword: entry.headword ?? null, errors, warnings };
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

/**
 * 辨析对称性（跨词条，schema 与单条校验都表达不了）。
 *
 * `contrast` 是双向关系：A 说「我和 B 不同」，B 也应当说「我和 A 不同」。
 * 不对称时，学习者查哪个词就得到哪一套说法，甚至查到的那条压根没提对方。
 *
 * 只在**对方词条也存在**时才要求对称——否则写 `bargain` 时得等 `sale` 建档，
 * 无法单独写一个词。缺失的一方给 warning：不影响该词条自身可用，
 * 但返回的 `pairs` 让 CLI 能汇总出「这组还差哪几对」。
 *
 * @param {object[]} entries
 * @returns {{warnings: Array<{path:string,msg:string}>, pairs: Array<{a:string,b:string,missingIn:string[]}>}}
 */
export function checkContrastSymmetry(entries) {
  const warnings = [];
  const pairs = [];

  const byWord = new Map();
  for (const e of entries) {
    if (isNonEmptyStr(e?.headword)) byWord.set(e.headword.trim().toLowerCase(), e);
  }

  for (const [word, entry] of byWord) {
    const contrast = Array.isArray(entry.memory?.contrast) ? entry.memory.contrast : [];
    for (const c of contrast) {
      const other = isNonEmptyStr(c?.with) ? c.with.trim().toLowerCase() : '';
      if (!other || other === word || !byWord.has(other)) continue;

      const back = Array.isArray(byWord.get(other).memory?.contrast) ? byWord.get(other).memory.contrast : [];
      const reciprocal = back.some((b) => isNonEmptyStr(b?.with) && b.with.trim().toLowerCase() === word);
      if (!reciprocal) {
        pairs.push({ a: other, b: word, missingIn: [other] });
        warnings.push({
          path: `${other}.memory.contrast`,
          msg: `「${word}」的辨析里提到了「${other}」，但「${other}」没有回指「${word}」——查哪个词看到的是两套说法`,
        });
      }
    }
  }

  // 同一对词只报一次
  const seen = new Set();
  return {
    warnings: warnings.filter((w) => (seen.has(w.path + w.msg) ? false : (seen.add(w.path + w.msg), true))),
    pairs,
  };
}

// ---------------------------------------------------------------- 题库

/** 需要语义近邻干扰项的题型 */
const NEEDS_DISTRACTORS = CARD_TYPES.slice(0, 2);

/**
 * 词条声明的屈折形式（`pos_forms`），供「答案是否用到词头」的比对使用。
 *
 * 规则化还原覆盖不到不规则变化：`run` → `ran`、`go` → `went`、`child` → `children`。
 * 这些形式本来就写在词条的 `pos_forms` 里，直接取即可——不在校验器里另维护一张表，
 * 否则表和数据会各说各话。
 */
export function headwordForms(entryOrSet) {
  const forms = entryOrSet?.pos_forms;
  if (!Array.isArray(forms)) return [];
  return forms.map((f) => (isNonEmptyStr(f?.form) ? f.form : '')).filter(Boolean);
}

/**
 * 校验题库（`*.cards.json`）。
 *
 * 结构走 schema；这里只做 schema 表达不了的规则：
 *  - (sense_id, type) 唯一——复习状态按这个键落盘，重复会互相覆盖；
 *  - 干扰项不能是答案本身，且必须带 why_wrong；
 *  - recall 的题干不得泄露答案（否则主动回忆失效）；
 *  - production 必须有同义项的 recall 卡作前置，否则永远解锁不了。
 *
 * @param {object} set   题库对象
 * @param {{entry?: object}} [opts]  传入词条时做交叉比对
 */
export function validateCardSet(set, opts = {}) {
  const errors = [];
  const warnings = [];
  const err = (path, msg) => errors.push({ path, msg });
  const warn = (path, msg) => warnings.push({ path, msg });

  if (!isObj(set)) return { ok: false, headword: null, errors: [{ path: '$', msg: '题库必须是对象' }], warnings };

  for (const e of validateAgainstSchema(set, cardsSchema())) {
    err(e.path, e.message);
  }

  const cards = Array.isArray(set.cards) ? set.cards : [];
  const defaultSense = isNonEmptyStr(set.sense_id) ? set.sense_id : null;

  // 交叉比对词条
  const entry = isObj(opts.entry) ? opts.entry : null;
  if (entry) {
    if (isNonEmptyStr(set.headword) && isNonEmptyStr(entry.headword) && set.headword !== entry.headword) {
      err('headword', `与词条不一致：题库为「${set.headword}」，词条为「${entry.headword}」`);
    }
    const senseIds = new Set((entry.senses ?? []).map((s) => s?.id).filter(isNonEmptyStr));
    if (defaultSense && senseIds.size > 0 && !senseIds.has(defaultSense)) {
      err('sense_id', `词条中没有义项「${defaultSense}」`);
    }
  }

  const seen = new Map(); // "sense::type" → 首次出现的下标

  cards.forEach((c, i) => {
    const p = `cards[${i}]`;
    if (!isObj(c)) return err(p, '题目卡必须是对象');

    const type = c.type;
    const sense = isNonEmptyStr(c.sense_id) ? c.sense_id : defaultSense;

    // 状态键唯一性
    if (isNonEmptyStr(type) && sense) {
      const k = `${sense}::${type}`;
      if (seen.has(k)) {
        err(p, `与 cards[${seen.get(k)}] 重复：同一义项「${sense}」的 ${type} 卡只能有一张（否则复习状态互相覆盖）`);
      } else {
        seen.set(k, i);
      }
    }

    const answer = isNonEmptyStr(c.answer) ? c.answer.trim() : '';
    const distractors = Array.isArray(c.distractors) ? c.distractors : [];

    // 答案必须真的用到这个词头，否则这张卡在考别的词（状态却记在这个词名下）。
    // 只查 recall / production：
    //   - recall 的定义就是「中文义项 → 说出英文词」，答案必须是那个词；
    //   - production 是开放造句，句子必须用到它；
    //   - collocation 的挖空可以是任何成分，包括介词（for sale 的 for / on 之分
    //     正是考点），所以不查。
    if (
      answer &&
      (type === 'recall' || type === 'production') &&
      isNonEmptyStr(set.headword) &&
      !answerMentionsHeadword(answer, set.headword, headwordForms(entry ?? set))
    ) {
      warn(
        `${p}.answer`,
        `答案没有出现「${set.headword}」——这张卡实际在考别的词，但进度会记在它名下`,
      );
    }

    if (entry && sense) {
      const senseIds = new Set((entry.senses ?? []).map((s) => s?.id).filter(isNonEmptyStr));
      if (senseIds.size > 0 && !senseIds.has(sense)) {
        err(`${p}.sense_id`, `词条中没有义项「${sense}」`);
      }
    }

    // 干扰项
    if (NEEDS_DISTRACTORS.includes(type)) {
      if (distractors.length < 2) {
        err(`${p}.distractors`, `需要 2–3 个语义近邻干扰项（当前 ${distractors.length} 个）`);
      }
    }

    const seenWords = new Set();
    distractors.forEach((d, j) => {
      const dp = `${p}.distractors[${j}]`;
      if (!isObj(d)) return err(dp, '干扰项必须是对象');
      const w = isNonEmptyStr(d.word) ? d.word.trim() : '';
      if (!w) return;
      if (answer && w.toLowerCase() === answer.toLowerCase()) {
        err(dp, `干扰项不能是答案本身「${w}」`);
      }
      if (seenWords.has(w.toLowerCase())) err(dp, `干扰项重复：${w}`);
      seenWords.add(w.toLowerCase());
      if (isNonEmptyStr(d.why_wrong) && /^(不对|错误|不适用|不行)[。.]?$/.test(d.why_wrong.trim())) {
        warn(dp, 'why_wrong 过于笼统，请说明错在语义还是词性');
      }
    });

    // recall 题干不得泄露答案
    if (type === 'recall') {
      const leaked = detectAnswerLeak(c.prompt, answer, headwordForms(entry ?? set));
      if (leaked) {
        err(`${p}.prompt`, `题干出现答案「${leaked}」，主动回忆失效（改用中文情境或挖空）`);
      }
    }

    // production 是开放题
    if (type === 'production' && distractors.length > 0) {
      warn(`${p}.distractors`, 'production 是开放题，通常不需要干扰项');
    }

    // 题干过长会让单屏负荷超限
    if (isNonEmptyStr(c.prompt) && [...c.prompt].length > 80) {
      warn(`${p}.prompt`, `题干 ${[...c.prompt].length} 字，偏长，建议精简`);
    }

    // grading 过于笼统
    const grading = Array.isArray(c.grading) ? c.grading : [];
    if (grading.length > 0 && grading.every((g) => typeof g === 'string' && [...g].length <= 3)) {
      warn(`${p}.grading`, '评分要点过于笼统，建议写清「看什么」');
    }
  });

  // production 的前置：同义项的 recall 卡
  const typesBySense = new Map();
  for (const c of cards) {
    if (!isObj(c) || !isNonEmptyStr(c.type)) continue;
    const sense = isNonEmptyStr(c.sense_id) ? c.sense_id : defaultSense;
    if (!sense) continue;
    if (!typesBySense.has(sense)) typesBySense.set(sense, new Set());
    typesBySense.get(sense).add(c.type);
  }
  for (const [sense, types] of typesBySense) {
    if (types.has('production') && !types.has('recall')) {
      warn(
        'cards',
        `义项「${sense}」有 production 但没有 recall 卡：production 需 recall 毕业且 S ≥ 1 天才解锁，将永远不出现`,
      );
    }
  }

  // 义项有没有卡，决定了「这个词到底能不能学会」。
  //
  // 词条写了 3 个义项、题库只覆盖 1 个，另外两个永远进不了复习队列——词条看起来完整，
  // 实际上学不到。recall 又是入口：没有 recall 就没有主动回忆这一关，
  // production 也解锁不了（见上一条）。两者都只在有 entry 时才能判。
  if (entry) {
    const entrySenseIds = (entry.senses ?? []).map((s) => s?.id).filter(isNonEmptyStr);
    const noCard = entrySenseIds.filter((id) => !typesBySense.has(id));
    const noRecall = entrySenseIds.filter((id) => typesBySense.has(id) && !typesBySense.get(id).has('recall'));
    if (noCard.length > 0) {
      warn('cards', `义项 ${noCard.join('、')} 没有任何题目卡：写进词条但学不到`);
    }
    if (noRecall.length > 0) {
      warn('cards', `义项 ${noRecall.join('、')} 没有 recall 卡：没有主动回忆这一关，production 也解锁不了`);
    }
  }

  return { ok: errors.length === 0, headword: set.headword ?? null, errors, warnings };
}
