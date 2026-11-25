import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { cardsSchema, validateAgainstSchema } from '../src/schema.js';
import { validateCardSet } from '../src/validate.js';

const load = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url), 'utf8'));
const baseSet = async () => structuredClone(await load('../examples/bargain.cards.json'));
const baseEntry = async () => structuredClone(await load('../examples/bargain.entry.json'));

const has = (list, path, re) =>
  list.some((x) => x.path === path && (!re || re.test(x.msg ?? x.message ?? '')));

test('cards schema：示例题库完全通过', async () => {
  assert.deepEqual(validateAgainstSchema(await baseSet(), cardsSchema()), []);
});

test('cards schema：未知字段被拒绝', async () => {
  const set = await baseSet();
  set.cards[0].hint = '提示';
  const errs = validateAgainstSchema(set, cardsSchema());
  assert.ok(has(errs, 'cards[0].hint', /未定义/));
});

test('cards schema：干扰项只写选项本身，不能夹注释或括号', async () => {
  // 实际踩过：constraint 的 s3 把干扰项写成「constraint（用 fulfil）」，
  // 括号里的中文混进了选项，答案页上会显示成「✗ constraint（用 fulfil）」——
  // 正确答案被标成了错误项。干扰项是给学生看的选项，不是给自己看的笔记。
  const set = await baseSet();
  set.cards[0].distractors[0].word = 'bargain（用 deal）';
  const errs = validateAgainstSchema(set, cardsSchema());
  assert.ok(has(errs, 'cards[0].distractors[0].word', /不符合格式/), JSON.stringify(errs));
});

test('cards schema：干扰项允许带连字符与空格的英文短语', async () => {
  const set = await baseSet();
  set.cards[0].distractors[0].word = 'cut-price deal';
  const errs = validateAgainstSchema(set, cardsSchema());
  assert.deepEqual(errs.filter((e) => /distractors\[0\]\.word/.test(e.path)), []);
});

test('cards schema：拼错真实字段名会被拦下，而不是静默失效', async () => {
  // 实际踩过：手写 insight 的题库时把 distractors 打成 districtors，
  // 这个错别字会让「干扰项」整条规则静默失效——字段没被读，校验器也无话可说。
  const set = await baseSet();
  const card = set.cards[0];
  card.districtors = card.distractors;
  delete card.distractors;
  const errs = validateAgainstSchema(set, cardsSchema());
  assert.ok(has(errs, 'cards[0].districtors', /未定义/), '拼错的字段名必须报错');
});

test('cards schema：type 只能是三类题', async () => {
  const set = await baseSet();
  set.cards[0].type = 'cloze';
  const errs = validateAgainstSchema(set, cardsSchema());
  assert.ok(has(errs, 'cards[0].type', /取值必须是/));
});

test('cards schema：conceal_until_answer 必须为 true', async () => {
  const set = await baseSet();
  set.cards[0].conceal_until_answer = false;
  const errs = validateAgainstSchema(set, cardsSchema());
  assert.ok(has(errs, 'cards[0].conceal_until_answer', /必须等于 true/));
});

test('cards schema：distractors 最多 3 个', async () => {
  const set = await baseSet();
  set.cards[1].distractors = ['a', 'b', 'c', 'd'].map((w) => ({ word: w, why_wrong: '语义不符' }));
  const errs = validateAgainstSchema(set, cardsSchema());
  assert.ok(has(errs, 'cards[1].distractors', /最多 3 项/));
});

test('cards：示例题库通过语义校验', async () => {
  const r = validateCardSet(await baseSet(), { entry: await baseEntry() });
  assert.equal(r.ok, true, JSON.stringify(r.errors, null, 2));
});

test('cards：(sense_id, type) 重复 → 阻断（状态会互相覆盖）', async () => {
  const set = await baseSet();
  set.cards.push(structuredClone(set.cards[0]));
  const r = validateCardSet(set);
  assert.equal(r.ok, false);
  assert.ok(has(r.errors, 'cards[3]', /重复/));
});

test('cards：不同义项可以有同题型', async () => {
  const set = await baseSet();
  set.cards.push({ ...structuredClone(set.cards[0]), sense_id: 's2' });
  const r = validateCardSet(set);
  assert.equal(r.ok, true, JSON.stringify(r.errors, null, 2));
});

test('cards：recall/collocation 缺干扰项 → 阻断', async () => {
  const set = await baseSet();
  set.cards[0].distractors = [];
  const r = validateCardSet(set);
  assert.ok(has(r.errors, 'cards[0].distractors', /需要 2–3 个/));
});

test('cards：干扰项是答案本身 → 阻断', async () => {
  const set = await baseSet();
  set.cards[0].distractors[0].word = 'bargain';
  const r = validateCardSet(set);
  assert.ok(has(r.errors, 'cards[0].distractors[0]', /不能是答案本身/));
});

test('cards：干扰项重复 → 阻断', async () => {
  const set = await baseSet();
  set.cards[0].distractors[1].word = set.cards[0].distractors[0].word;
  const r = validateCardSet(set);
  assert.ok(has(r.errors, 'cards[0].distractors[1]', /重复/));
});

test('cards：why_wrong 过于笼统 → 警告', async () => {
  const set = await baseSet();
  // 长度够（过 schema），但没说明错在哪
  set.cards[0].distractors[0].why_wrong = '不适用。';
  const r = validateCardSet(set);
  assert.equal(r.ok, true, JSON.stringify(r.errors, null, 2));
  assert.ok(has(r.warnings, 'cards[0].distractors[0]', /过于笼统/));
});

test('cards：recall 题干泄露答案 → 阻断（主动回忆失效）', async () => {
  const set = await baseSet();
  set.cards[0].prompt = 'bargain 这个词在「买得划算」义上怎么用？';
  const r = validateCardSet(set);
  assert.ok(has(r.errors, 'cards[0].prompt', /出现答案/));
});

test('cards：collocation 挖空不算泄露', async () => {
  const set = await baseSet();
  // 现有 collocation 题干就是 "a real ____."，应通过
  const r = validateCardSet(set);
  assert.ok(!has(r.errors, 'cards[1].prompt', /出现答案/));
});

test('cards：短语动词答案的题干泄露也能抓到（deal with）', async () => {
  const set = {
    headword: 'deal',
    sense_id: 's3',
    cards: [
      {
        type: 'recall',
        prompt: '遇到客户投诉，你说 deal with 还是 deal in？',
        answer: 'deal with',
        distractors: [
          { word: 'deal in', why_wrong: 'deal in 是「经营某类商品」，不是处理问题' },
          { word: 'deal out', why_wrong: 'deal out 是「分发」，对象是牌或份额' },
        ],
        grading: ['是否给出 deal with'],
        conceal_until_answer: true,
      },
    ],
  };
  const r = validateCardSet(set);
  assert.equal(r.ok, false);
  assert.ok(has(r.errors, 'cards[0].prompt', /出现答案/), 'deal with 的 deal 必须被抓到');
});

test('cards：短语动词题干只出现功能词不算泄露', async () => {
  const set = {
    headword: 'deal',
    sense_id: 's3',
    cards: [
      {
        type: 'recall',
        prompt: '客户投诉一件接一件，经理得怎么应对？',
        answer: 'deal with',
        distractors: [
          { word: 'deal in', why_wrong: 'deal in 是「经营某类商品」，不是处理问题' },
          { word: 'deal out', why_wrong: 'deal out 是「分发」，对象是牌或份额' },
        ],
        grading: ['是否给出 deal with'],
        conceal_until_answer: true,
      },
    ],
  };
  const r = validateCardSet(set);
  assert.equal(r.ok, true, JSON.stringify(r.errors, null, 2));
});

test('cards：短语动词题干出现答案词也算泄露（put off）', async () => {
  const set = {
    headword: 'put off',
    sense_id: 's1',
    cards: [
      {
        type: 'recall',
        prompt: '他们又把会议 put 掉了，完整短语是什么？',
        answer: 'put off',
        distractors: [
          { word: 'put out', why_wrong: 'put out 是「扑灭/熄灭」，对象是火' },
          { word: 'put up', why_wrong: 'put up 是「搭建/留宿」' },
        ],
        grading: ['是否给出 put off'],
        conceal_until_answer: true,
      },
    ],
  };
  const r = validateCardSet(set);
  assert.equal(r.ok, false);
  assert.ok(has(r.errors, 'cards[0].prompt', /出现答案/));
});

test('cards：答案没用到词头 → 警告（进度会记错名）', () => {
  const set = {
    headword: 'corridor',
    sense_id: 's1',
    cards: [
      {
        type: 'production',
        prompt: '在飞机上想去洗手间，怎么跟靠通道的人说？',
        answer: 'Excuse me, could I get past? I need to reach the aisle.',
        distractors: [],
        grading: ['语域礼貌'],
        conceal_until_answer: true,
      },
    ],
  };
  const r = validateCardSet(set);
  assert.equal(r.ok, true, '这是警告不是阻断');
  assert.ok(has(r.warnings, 'cards[0].answer', /没有出现「corridor」/));
});

test('cards：答案用到词头（含屈折形式）不警告', () => {
  const set = {
    headword: 'shelf',
    sense_id: 's1',
    cards: [
      {
        type: 'recall',
        prompt: '墙上那块放书的平板，复数怎么说？',
        answer: 'shelves',
        distractors: [
          { word: 'shelfs', why_wrong: 'f 要变 v 再加 es' },
          { word: 'shelfes', why_wrong: '漏了 f→v 的变化' },
        ],
        grading: ['f 变 v 加 es'],
        conceal_until_answer: true,
      },
    ],
  };
  const r = validateCardSet(set);
  assert.ok(!has(r.warnings, 'cards[0].answer', /没有出现/), JSON.stringify(r.warnings));
});

test('cards：collocation 挖空介词不警告（介词本身就是考点）', () => {
  const set = {
    headword: 'sale',
    sense_id: 's2',
    cards: [
      {
        type: 'collocation',
        prompt: 'The piano is not ____ sale.',
        answer: 'for',
        distractors: [
          { word: 'on', why_wrong: 'not on sale 是「不在打折」，意思不同' },
          { word: 'at', why_wrong: 'at sale 不是固定说法' },
        ],
        grading: ['区分 for sale 与 on sale'],
        conceal_until_answer: true,
      },
    ],
  };
  const r = validateCardSet(set);
  assert.ok(!has(r.warnings, 'cards[0].answer', /没有出现/), 'collocation 不该查');
});

test('cards：短语词头要求出现实词部分', () => {
  const set = {
    headword: 'deal with',
    cards: [
      {
        type: 'production',
        prompt: '用英文说你怎么处理客户投诉。',
        answer: 'I handled the complaint quickly.',
        distractors: [],
        grading: ['用到目标短语'],
        conceal_until_answer: true,
      },
    ],
  };
  const r = validateCardSet(set);
  assert.ok(has(r.warnings, 'cards[0].answer', /没有出现「deal with」/));
});

test('cards：应用题变位形式也算用到（carried out）', () => {
  const set = {
    headword: 'carry out',
    cards: [
      {
        type: 'production',
        prompt: '写一句说明公司执行了这个计划。',
        answer: 'The company carried out the plan last year.',
        distractors: [],
        grading: ['用到目标短语'],
        conceal_until_answer: true,
      },
    ],
  };
  const r = validateCardSet(set);
  assert.ok(!has(r.warnings, 'cards[0].answer', /没有出现/), JSON.stringify(r.warnings));
});

test('cards：不规则屈折形式按词条 pos_forms 认（ran 算用到 run）', () => {
  // 规则化词干还原不了 run → ran：stem('ran') 还是 'ran'，
  // 于是「用 ran 造句」会被误判成「答案没出现 run」。这些形式本来就写在 pos_forms 里。
  const set = {
    headword: 'run',
    cards: [
      {
        type: 'production',
        prompt: '用英文说你昨天跑了五公里。',
        answer: 'I ran five kilometres yesterday.',
        distractors: [],
        grading: ['用到 run 的过去式'],
        conceal_until_answer: true,
      },
    ],
  };
  const withForms = { pos_forms: [{ form: 'ran', tag: 'past' }, { form: 'running', tag: 'ing' }] };

  const without = validateCardSet(set);
  assert.ok(
    has(without.warnings, 'cards[0].answer', /没有出现「run」/),
    '没有 pos_forms 时规则还原不到 ran，会误报——这正是需要 pos_forms 的原因',
  );

  const r = validateCardSet(set, { entry: withForms });
  assert.ok(!has(r.warnings, 'cards[0].answer', /没有出现/), JSON.stringify(r.warnings));
});

test('cards：不规则形式出现在 recall 题干里同样算泄露（went）', () => {
  const set = {
    headword: 'go',
    cards: [
      {
        type: 'recall',
        prompt: 'She went home 里的动词原形是哪个词？',
        answer: 'go',
        distractors: [{ word: 'come', why_wrong: '方向相反，come 是朝说话人来' }],
        grading: ['给出 go'],
        conceal_until_answer: true,
      },
    ],
  };
  const forms = { pos_forms: [{ form: 'went', tag: 'past' }, { form: 'gone', tag: 'pp' }] };
  const r = validateCardSet(set, { entry: forms });
  assert.ok(
    has(r.errors, 'cards[0].prompt', /泄露|出现答案/),
    `题干里的 went 应被认成 go 的变位：${JSON.stringify(r.errors)}`,
  );
});

test('cards：真实题库里每张 recall/production 答案都用到词头', async () => {
  const fs = await import('node:fs/promises');
  const dir = new URL('../data/cardsets/', import.meta.url);
  const entryDir = new URL('../data/entries/', import.meta.url);
  const names = (await fs.readdir(dir)).filter((n) => n.endsWith('.cards.json'));
  assert.ok(names.length >= 6, '数据目录里的题库应已被读到');

  // 必须连同词条一起校验，否则拿不到 pos_forms，
  // run → ran 这类不规则形式会被误判成「答案没出现 run」。
  // CLI 的真实路径就是带词条的，测试要跟它一致。
  for (const n of names) {
    const set = JSON.parse(await fs.readFile(new URL(n, dir), 'utf8'));
    let entry = null;
    try {
      entry = JSON.parse(await fs.readFile(new URL(`${set.headword}.entry.json`, entryDir), 'utf8'));
    } catch {
      entry = null; // 没有对应词条时退回仅校验题库
    }
    const r = validateCardSet(set, entry ? { entry } : {});
    const bad = r.warnings.filter((w) => /没有出现/.test(w.msg ?? ''));
    assert.deepEqual(bad, [], `${n} 里有卡在考别的词：${JSON.stringify(bad, null, 2)}`);
  }
});

test('cards：纯中文题干不误报短语泄露（carry out）', async () => {
  const set = {
    headword: 'carry out',
    sense_id: 's1',
    cards: [
      {
        type: 'recall',
        prompt: '公司决定把这项计划执行下去，用哪个短语？',
        answer: 'carry out',
        distractors: [
          { word: 'carry on', why_wrong: 'carry on 是「继续」，不强调完成' },
          { word: 'carry off', why_wrong: 'carry off 是「成功完成/得奖」，常带意外性' },
        ],
        grading: ['是否给出 carry out'],
        conceal_until_answer: true,
      },
    ],
  };
  assert.equal(validateCardSet(set).ok, true);
});

test('cards：短语词头的屈折形式按整串匹配（putting off 算用到 put off）', () => {
  // 词头含空格时 words(headword) 只剩实词 put，`putting` 词干化后是 `putt`，
  // 与 put 对不上——「用 putting off 造句」会被误判成答案没出现 put off。
  // pos_forms 里给的是整串 `putting off`，必须按词序列匹配。
  const set = {
    headword: 'put off',
    sense_id: 's1',
    cards: [
      {
        type: 'production',
        prompt: '说你一直拖着没订票。',
        answer: "I've been putting off booking the tickets.",
        distractors: [],
        grading: ['put off + 动名词'],
        conceal_until_answer: true,
      },
    ],
  };
  const entry = {
    pos_forms: [
      { form: 'put off', tag: 'past' },
      { form: 'putting off', tag: 'ing' },
      { form: 'puts off', tag: '3sg' },
    ],
  };

  const r = validateCardSet(set, { entry });
  assert.ok(!has(r.warnings, 'cards[0].answer', /没有出现/), JSON.stringify(r.warnings));

  // 整串匹配不能退化成单字匹配，否则任何含 off 的句子都会被当成「用到了」
  const off = { ...set, cards: [{ ...set.cards[0], answer: 'I took the whole day off.' }] };
  assert.ok(
    has(validateCardSet(off, { entry }).warnings, 'cards[0].answer', /没有出现/),
    '只含 off 不含 put 的句子不该算用到 put off',
  );

  // 代词夹在中间时短语被拆开，靠实词 put 命中
  const split = { ...set, cards: [{ ...set.cards[0], answer: 'We put it off for a week.' }] };
  assert.ok(!has(validateCardSet(split, { entry }).warnings, 'cards[0].answer', /没有出现/));

  // 反向：题干里写了屈折短语，等于把答案印在题面上，必须认出来
  const leaky = {
    ...set,
    cards: [
      {
        ...set.cards[0],
        type: 'recall',
        prompt: "课本例句 I've been putting off booking 里，那个「推迟」的短语是？",
      },
    ],
  };
  assert.ok(
    has(validateCardSet(leaky, { entry }).errors, 'cards[0].prompt', /出现答案/),
    `题干里的 putting off 应被认成泄露：${JSON.stringify(validateCardSet(leaky, { entry }).errors)}`,
  );
});

test('cards：可分离短语被代词劈开后仍算用到词头（bring it up）', () => {
  // 短语动词的宾语是代词时必须夹在中间，短语就不连续了。
  // 只认连续整串的话，`brought it up` 会被判成「答案没出现 bring up」。
  const entry = { pos_forms: [{ form: 'brought up', tag: 'past' }, { form: 'bringing up', tag: 'ing' }] };
  const card = (answer) => ({
    headword: 'bring up',
    sense_id: 's2',
    cards: [
      { type: 'production', prompt: '把这事摆到桌面上。', answer, distractors: [], grading: ['用到 bring up'], conceal_until_answer: true },
    ],
  });

  assert.ok(
    !has(validateCardSet(card('I brought it up myself.'), { entry }).warnings, 'cards[0].answer', /没有出现/),
    '代词夹中间应算用到',
  );
  assert.ok(
    !has(validateCardSet(card('Nobody wanted to raise it, so I brought the subject up.'), { entry }).warnings, 'cards[0].answer', /没有出现/),
    '宾语后置、小品词在句尾也应算用到',
  );

  // 但拆开匹配不能退化成「有内容词就算」：只有 brought、没有 up 的句子不算
  assert.ok(
    has(validateCardSet(card('I brought a cake to the party.'), { entry }).warnings, 'cards[0].answer', /没有出现/),
    '不带 up 的 brought 不该算用到 bring up',
  );
  // 也不能是「有小品词就算」：只有 up、没有 bring 的句子不算
  assert.ok(
    has(validateCardSet(card('Please come up and see me.'), { entry }).warnings, 'cards[0].answer', /没有出现/),
    '不带 bring 的 up 不该算用到 bring up',
  );
});

test('cards：production 不需要干扰项', async () => {
  const r = validateCardSet(await baseSet());
  assert.ok(!has(r.warnings, 'cards[2].distractors', /开放题/), '空数组应静默通过');
});

test('cards：production 带干扰项 → 警告', async () => {
  const set = await baseSet();
  set.cards[2].distractors = [{ word: 'discount', why_wrong: '不是动词' }];
  const r = validateCardSet(set);
  assert.ok(has(r.warnings, 'cards[2].distractors', /开放题/));
});

test('cards：有 production 但没有 recall → 警告（永远解锁不了）', async () => {
  const set = await baseSet();
  set.cards = set.cards.filter((c) => c.type !== 'recall');
  const r = validateCardSet(set);
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => w.path === 'cards' && /永远不出现/.test(w.msg)));
});

test('cards：词条的义项没有被题库覆盖 → 警告（写进词条却学不到）', async () => {
  const set = await baseSet();
  const entry = await baseEntry();
  entry.senses.push({ id: 's2', pos: 'v.', definition_zh: '讨价还价' });
  const r = validateCardSet(set, { entry });
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => w.path === 'cards' && /没有任何题目卡/.test(w.msg) && /s2/.test(w.msg)));
});

test('cards：义项只有 collocation、没有 recall → 警告', async () => {
  const set = await baseSet();
  const entry = await baseEntry();
  entry.senses.push({ id: 's2', pos: 'v.', definition_zh: '讨价还价' });
  set.cards = set.cards.filter((c) => c.type === 'collocation');
  set.cards.push({
    type: 'collocation',
    sense_id: 's2',
    prompt: 'He ____ with the seller for ten minutes.',
    answer: 'bargained',
    distractors: [
      { word: 'discounted', why_wrong: 'discount 是卖方打折，主语不对' },
      { word: 'lowered', why_wrong: 'lower 只指结果，不含来回讲价' },
    ],
    grading: ['bargain with sb'],
    conceal_until_answer: true,
  });
  const r = validateCardSet(set, { entry });
  assert.ok(
    r.warnings.some((w) => w.path === 'cards' && /没有 recall 卡/.test(w.msg) && /s2/.test(w.msg)),
    JSON.stringify(r.warnings),
  );
});

test('cards：真实数据里每个义项都有 recall', async () => {
  // 曾漏过的真实缺口：bargain/s2、bargain/s3、deal/s4、discount/s2 一张卡都没有；
  // corridor/s3、deal/s2 只有 collocation。词条写着 3 个义项，实际只能学到 1 个。
  const fs = await import('node:fs');
  const entryDir = new URL('../data/entries/', import.meta.url);
  const cardDir = new URL('../data/cardsets/', import.meta.url);
  const entries = new Map(
    fs.readdirSync(entryDir).map((f) => {
      const e = JSON.parse(fs.readFileSync(new URL(f, entryDir), 'utf8'));
      return [e.headword, e];
    }),
  );

  const bad = [];
  for (const f of fs.readdirSync(cardDir)) {
    const set = JSON.parse(fs.readFileSync(new URL(f, cardDir), 'utf8'));
    const entry = entries.get(set.headword);
    if (!entry) continue;
    for (const s of entry.senses ?? []) {
      const cards = (set.cards ?? []).filter((c) => (c.sense_id ?? set.sense_id) === s.id);
      if (!cards.some((c) => c.type === 'recall')) bad.push(`${set.headword}/${s.id}`);
    }
  }
  assert.deepEqual(bad, [], `这些义项没有 recall 卡，永远学不到：${bad.join('、')}`);
});

test('cards：与词条 headword 不一致 → 阻断', async () => {
  const set = await baseSet();
  set.headword = 'bargainn';
  const r = validateCardSet(set, { entry: await baseEntry() });
  assert.ok(has(r.errors, 'headword', /与词条不一致/));
});

test('cards：sense_id 在词条里不存在 → 阻断', async () => {
  const set = await baseSet();
  set.sense_id = 's9';
  const r = validateCardSet(set, { entry: await baseEntry() });
  assert.ok(has(r.errors, 'sense_id', /没有义项「s9」/));
});

test('cards：卡片自带 sense_id 也需存在于词条', async () => {
  const set = await baseSet();
  set.cards[0].sense_id = 's9';
  const r = validateCardSet(set, { entry: await baseEntry() });
  assert.ok(has(r.errors, 'cards[0].sense_id', /没有义项「s9」/));
});

test('cards：题干过长 → 警告（单屏负荷）', async () => {
  const set = await baseSet();
  set.cards[0].prompt = '情'.repeat(81);
  const r = validateCardSet(set);
  assert.ok(has(r.warnings, 'cards[0].prompt', /偏长/));
});

test('cards：不传词条时跳过交叉比对', async () => {
  const set = await baseSet();
  set.headword = 'whatever';
  const r = validateCardSet(set);
  assert.equal(r.ok, true);
});

test('cards：非对象输入不抛错', () => {
  const r = validateCardSet(null);
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].path, '$');
});
