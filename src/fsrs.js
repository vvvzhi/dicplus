/**
 * FSRS 核心（FSRS-5 公式，默认权重）
 * 只做「可提取性 + 稳定性/难度更新 + 下次间隔」，不含业务逻辑。
 *
 * 约定：
 *  - stability 单位 = 天
 *  - difficulty 范围 = [1, 10]
 *  - grade: 1=Again 2=Hard 3=Good 4=Easy
 */

const DECAY = -0.5;
const FACTOR = 19 / 81;

export const MIN_STABILITY = 0.1;
export const MIN_DIFFICULTY = 1;
export const MAX_DIFFICULTY = 10;
export const DEFAULT_DESIRED_RETENTION = 0.9;

/** 学习阶段的最小单位 */
export const MINUTE = 60000;
/** 毕业后的最小间隔（天） */
export const DEFAULT_GRADUATING_INTERVAL = 1;

/**
 * 学习步骤：首次接触不直接进入天级调度，先走分钟级。
 *
 * 间隔效应里最关键的一次巩固就在首次接触后的十几分钟内；
 * 直接给 1 天间隔会让首日遗忘率显著上升。
 * 默认单步 10 分钟：new --Good--> +10min --Good--> 毕业（≥1 天）。
 */
export const DEFAULT_LEARNING_STEPS = Object.freeze([{ minutes: 10 }]);

/** FSRS-5 默认权重（19 个参数） */
export const DEFAULT_WEIGHTS = Object.freeze([
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046,
  1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315,
  2.9898, 0.51655, 0.6621,
]);

const clampDifficulty = (d) => Math.min(MAX_DIFFICULTY, Math.max(MIN_DIFFICULTY, d));
const clampStability = (s) => Math.max(MIN_STABILITY, s);

function assertGrade(grade) {
  if (!Number.isInteger(grade) || grade < 1 || grade > 4) {
    throw new RangeError(`grade 必须是 1..4 的整数，收到 ${grade}`);
  }
}

/**
 * 可提取性：距上次复习 t 天后，还能回忆起来的概率。
 * R(t, S) = (1 + FACTOR * t / S) ^ DECAY
 */
export function retrievability(elapsedDays, stability) {
  if (!(stability > 0)) throw new RangeError('stability 必须 > 0');
  const t = Math.max(0, elapsedDays);
  return Math.pow(1 + (FACTOR * t) / stability, DECAY);
}

/**
 * 达到目标保留率所需的间隔（天）。
 * I(r, S) = (S / FACTOR) * (r ^ (1 / DECAY) - 1)
 */
export function nextInterval(stability, desiredRetention = DEFAULT_DESIRED_RETENTION) {
  if (!(desiredRetention > 0 && desiredRetention < 1)) {
    throw new RangeError('desiredRetention 必须在 (0, 1) 区间');
  }
  const interval = (stability / FACTOR) * (Math.pow(desiredRetention, 1 / DECAY) - 1);
  return Math.max(1, Math.round(interval)); // 至少 1 天
}

/** 首次评分后的初始稳定性 S0(g) = w[g-1] */
export function initStability(grade, w = DEFAULT_WEIGHTS) {
  assertGrade(grade);
  return clampStability(w[grade - 1]);
}

/** 首次评分后的初始难度 D0(g) = w4 - exp(w5 * (g - 1)) + 1 */
export function initDifficulty(grade, w = DEFAULT_WEIGHTS) {
  assertGrade(grade);
  return clampDifficulty(w[4] - Math.exp(w[5] * (grade - 1)) + 1);
}

/** 难度均值回归：D'' = w7 * D0(4) + (1 - w7) * D' */
function meanReversion(difficulty, w = DEFAULT_WEIGHTS) {
  const d0Easy = initDifficulty(4, w);
  return clampDifficulty(w[7] * d0Easy + (1 - w[7]) * difficulty);
}

/**
 * 首次复习的难度：若有词条先验 D，则从先验出发评级，而非从零开始。
 * 先验 D 编码了「这个词本身有多难」，单靠本次评分无法表达。
 */
export function firstDifficulty(priorDifficulty, grade, w = DEFAULT_WEIGHTS) {
  assertGrade(grade);
  if (priorDifficulty === null || priorDifficulty === undefined) return initDifficulty(grade, w);
  return meanReversion(clampDifficulty(priorDifficulty) - w[6] * (grade - 3), w);
}

/**
 * 首次复习的稳定性：以词条预估 S0 为锚，按评分档同比例缩放。
 *
 *   S0'(g) = S0(g) × (S_prior / S0(Good))
 *
 * 为什么用比例而非直接取 S_prior：
 *  - S_prior 是「按 Good 作答」的预估，比例缩放后各评分档的单调性保持不变；
 *  - 当 S_prior = S0(Good) 时退化为标准 FSRS，不与上游公式冲突。
 */
export function firstStability(priorStability, grade, w = DEFAULT_WEIGHTS) {
  assertGrade(grade);
  const base = initStability(grade, w);
  if (!(priorStability > 0)) return base;
  const anchor = initStability(3, w);
  return clampStability(base * (priorStability / anchor));
}

/** 难度更新：D' = D - w6 * (g - 3)，再做均值回归 */
export function nextDifficulty(difficulty, grade, w = DEFAULT_WEIGHTS) {
  assertGrade(grade);
  const delta = difficulty - w[6] * (grade - 3);
  return meanReversion(delta, w);
}

/**
 * 稳定性更新
 * 通过：S' = S * (1 + e^w8 * (11 - D) * S^-w9 * (e^((1-R)*w10) - 1) * hard * easy)
 * 遗忘：S' = w11 * D^-w12 * ((S + 1)^w13 - 1) * e^(w14 * (1 - R))
 */
export function nextStability(difficulty, stability, recallProbability, grade, w = DEFAULT_WEIGHTS) {
  assertGrade(grade);
  const S = clampStability(stability);
  const D = clampDifficulty(difficulty);
  const R = Math.min(1, Math.max(0, recallProbability));

  if (grade === 1) {
    const sFail =
      w[11] * Math.pow(D, -w[12]) * (Math.pow(S + 1, w[13]) - 1) * Math.exp(w[14] * (1 - R));
    return clampStability(sFail);
  }

  const hardPenalty = grade === 2 ? w[15] : 1;
  const easyBonus = grade === 4 ? w[16] : 1;
  const growth =
    Math.exp(w[8]) *
    (11 - D) *
    Math.pow(S, -w[9]) *
    (Math.exp((1 - R) * w[10]) - 1) *
    hardPenalty *
    easyBonus;

  return clampStability(S * (1 + growth));
}

/** 由词条 `srs_seed` 创建一张新卡 */
export function createCard(seed, now = new Date()) {
  const stability = Number(seed?.initial_stability);
  const difficulty = Number(seed?.initial_difficulty);
  if (!(stability > 0)) throw new RangeError('srs_seed.initial_stability 必须 > 0');
  if (!(difficulty >= MIN_DIFFICULTY && difficulty <= MAX_DIFFICULTY)) {
    throw new RangeError(`srs_seed.initial_difficulty 必须在 [1, 10]，收到 ${difficulty}`);
  }
  return {
    stability,
    difficulty,
    reps: 0,
    lapses: 0,
    /** 'learning' = 分钟级步骤；'review' = 天级 FSRS 调度 */
    state: 'learning',
    /** 当前处于第几步（0 起）；毕业或为 review 时无意义 */
    step: 0,
    /**
     * 是否处于「重学」循环（曾经毕业过，又因遗忘回到学习步骤）。
     *
     * 只靠 lapses > 0 判断不出来：新卡第一次就按 Again，lapses 也会 +1，
     * 但它从没毕业过，Anki 那边算 learning（type=0）而不是 relearning（type=2）。
     * 所以用显式标记，导出 revlog 时才能写对 type。
     */
    relearn: false,
    lastReview: null,
    due: new Date(now),
    /** 最近一次评分 1..4；导出到 Anki 的 revlog 要用它，未作答时为 null */
    lastGrade: null,
  };
}

/**
 * 学习阶段的卡片：走分钟级步骤，不改动 S/D。
 *
 * 为什么学习期不碰 S/D：FSRS 的 S/D 描述的是「天级间隔下的遗忘曲线」，
 * 拿几分钟的间隔去回写会严重低估稳定性。等毕业时才用 srs_seed 初始化。
 *
 * step 语义 = 已完成到第几步。steps=[10] 时：
 *   首次接触 --Good--> +10min（step 0）--Good--> 毕业 +1d
 *
 * @returns {{state:'learning', step:number, minutes:number, graduated:false}
 *         | {state:'review', minutes:0, graduated:true}}
 */
function advanceLearning(card, grade, steps) {
  const step = card.step ?? 0;

  // Again：打回第一步
  if (grade === 1) {
    const first = steps[0] ?? { minutes: 10 };
    return { state: 'learning', step: 0, minutes: first.minutes, graduated: false };
  }

  // Easy：跳过所有剩余步骤，直接毕业
  if (grade === 4) return { state: 'review', minutes: 0, graduated: true };

  // Hard：留在当前步，间隔按 1.5 倍放宽（卡住就别急着推）
  if (grade === 2) {
    const cur = steps[step] ?? steps[steps.length - 1] ?? { minutes: 10 };
    return { state: 'learning', step, minutes: Math.round(cur.minutes * 1.5), graduated: false };
  }

  // Good：先排当前步的间隔；已无剩余步骤则毕业
  const cur = steps[step];
  if (cur) return { state: 'learning', step: step + 1, minutes: cur.minutes, graduated: false };
  return { state: 'review', minutes: 0, graduated: true };
}

/**
 * 复习一次。不修改入参，返回新卡 + 本次结果。
 * @param {{stability:number,difficulty:number,reps?:number,lapses?:number,state?:string,step?:number,lastReview?:Date|null,due?:Date}} card
 * @param {1|2|3|4} grade
 * @param {{now?:Date, desiredRetention?:number, weights?:number[], learningSteps?:Array<{minutes:number}>}} [options]
 */
export function review(card, grade, options = {}) {
  assertGrade(grade);
  const {
    now = new Date(),
    desiredRetention = DEFAULT_DESIRED_RETENTION,
    weights = DEFAULT_WEIGHTS,
    learningSteps = DEFAULT_LEARNING_STEPS,
  } = options;

  const last = card.lastReview ? new Date(card.lastReview) : null;
  const elapsedDays = last ? (now - last) / 86400000 : 0;
  const isFirst = !last || (card.reps ?? 0) === 0;

  const wasLearning = isFirst || card.state === 'learning';

  // ---------- 学习阶段 ----------
  if (wasLearning) {
    const adv = advanceLearning({ ...card, step: card.step ?? 0 }, grade, learningSteps);

    if (!adv.graduated) {
      return {
        card: {
          stability: card.stability,
          difficulty: card.difficulty,
          reps: (card.reps ?? 0) + 1,
          lapses: (card.lapses ?? 0) + (grade === 1 ? 1 : 0),
          state: 'learning',
          step: adv.step,
          // 重学循环中再按 Again 仍是重学；新卡按 Again 仍只是学习
          relearn: card.relearn ?? false,
          lastReview: new Date(now),
          lastGrade: grade,
          due: new Date(now.getTime() + adv.minutes * MINUTE),
        },
        outcome: {
          grade,
          phase: 'learning',
          elapsedDays,
          retrievability: null,
          intervalMinutes: adv.minutes,
          intervalDays: adv.minutes / 1440,
          step: adv.step,
          graduated: false,
          stabilityBefore: card.stability,
          difficultyBefore: card.difficulty,
          needsReview: false,
        },
      };
    }

    // 毕业：用 srs_seed 作锚初始化 S，按评分档缩放
    const stability = firstStability(card.stability, grade, weights);
    const difficulty = firstDifficulty(card.difficulty, grade, weights);
    const intervalDays = nextInterval(stability, desiredRetention);

    return {
      card: {
        stability,
        difficulty,
        reps: (card.reps ?? 0) + 1,
        lapses: (card.lapses ?? 0) + (grade === 1 ? 1 : 0),
        state: 'review',
        step: undefined,
        // 毕业（含从重学毕业）：不再是重学循环
        relearn: false,
        lastReview: new Date(now),
        lastGrade: grade,
        due: new Date(now.getTime() + intervalDays * 86400000),
      },
      outcome: {
        grade,
        phase: 'learning',
        elapsedDays,
        retrievability: null,
        intervalDays,
        graduated: true,
        stabilityBefore: card.stability,
        difficultyBefore: card.difficulty,
        needsReview: false,
      },
    };
  }

  // ---------- 复习阶段 ----------
  const priorStability = card.stability;
  const priorDifficulty = card.difficulty;
  const R = retrievability(elapsedDays, priorStability);

  const stability = nextStability(priorDifficulty, priorStability, R, grade, weights);
  const difficulty = nextDifficulty(priorDifficulty, grade, weights);

  // 成熟卡遗忘：与 Anki 的 relearning 一致，先回到学习步骤，
  // 而不是给一个几天后的间隔——那等于放任遗忘。
  if (grade === 1) {
    const first = learningSteps[0] ?? { minutes: 10 };
    return {
      card: {
        stability,
        difficulty,
        reps: (card.reps ?? 0) + 1,
        lapses: (card.lapses ?? 0) + 1,
        state: 'learning',
        step: 0,
        // 复习卡遗忘 → 进入重学循环，后续在 learning 里也标着重学
        relearn: true,
        lastReview: new Date(now),
        lastGrade: grade,
        due: new Date(now.getTime() + first.minutes * MINUTE),
      },
      outcome: {
        grade,
        phase: 'review',
        elapsedDays,
        retrievability: R,
        intervalMinutes: first.minutes,
        intervalDays: first.minutes / 1440,
        graduated: false,
        relearning: true,
        stabilityBefore: priorStability,
        difficultyBefore: priorDifficulty,
        needsReview: true,
      },
    };
  }

  const intervalDays = nextInterval(stability, desiredRetention);

  return {
    card: {
      stability,
      difficulty,
      reps: (card.reps ?? 0) + 1,
      lapses: card.lapses ?? 0,
      state: 'review',
      lastReview: new Date(now),
      lastGrade: grade,
      relearn: false,
      due: new Date(now.getTime() + intervalDays * 86400000),
    },
    outcome: {
      grade,
      phase: 'review',
      elapsedDays,
      retrievability: R,
      intervalDays,
      graduated: true,
      stabilityBefore: priorStability,
      difficultyBefore: priorDifficulty,
      needsReview: R < desiredRetention,
    },
  };
}

/**
 * 用固定评分序列推演未来日程，用于预览/教学展示。
 * @returns {Array<{step:number, grade:number, due:Date, intervalDays:number, intervalMinutes:number, stability:number, state:string}>}
 */
export function simulate(card, grades, options = {}) {
  let current = { ...card, lastReview: card.lastReview ?? null, reps: card.reps ?? 0 };
  const start = options.now ?? new Date();
  const out = [];
  let cursor = start;

  grades.forEach((grade, i) => {
    const res = review(current, grade, { ...options, now: cursor });
    current = res.card;
    cursor = res.card.due;
    out.push({
      step: i + 1,
      grade,
      due: res.card.due,
      intervalDays: res.outcome.intervalDays,
      intervalMinutes: res.outcome.intervalMinutes ?? null,
      stability: res.card.stability,
      difficulty: res.card.difficulty,
      state: res.card.state,
      graduated: res.outcome.graduated ?? false,
    });
  });

  return out;
}
