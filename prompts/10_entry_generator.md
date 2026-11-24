# 子提示词 10 · 词条生成器

> 调用方式：主系统提示词 + 本段 + 输入 JSON。
> 输入：`{ "word": "bargain", "target_cefr": "B1", "focus_senses": ["n."], "budget": "compact" }`
> 硬约束：**先产义项，后产记忆字段**，分两步思考，但只输出一个 JSON。

---

## 步骤 A —— 义项（先做，不碰记忆字段）

0. **先定 `semantic_field`**：用一个小写英文短语概括该词所属的语义场，
   如 `bargain` → `money and trade`，`apple` → `fruit`。
   - 它决定复习时的交错顺序（同一语义场连续 ≤2 张），所以必须**具体**。
   - 禁止用 `general` / `noun` / `verb` / `word` 这类过宽标签，也禁止直接填词头。
   - 同一语义场的词应能互相做干扰项；写完自问一句「它和哪些词会混淆」。

1. 列出该词在真实语料中的**主要用法**（默认 2–4 个义项；`budget` 为 `full` 时最多 6 个）。
2. 排序：真实使用频次降序；**最核心、最具体的原型义排第一**，并置 `is_prototype: true`。
3. 每个义项写：
   - `definition_en`：受控释义词汇（2000 词内），**不得出现被释词或其同根词**。
   - `definition_zh`：地道中文，不要「……的行为/过程」空转。
   - `register`：从固定集合选，至少一个。标了「俚 / 禁忌 / 古」的义项，`note` 必须交代
     **什么场合能用、什么场合要换说法**——只贴标签等于没写（`src/validate.js` 会报 warning）。
   - `grammar`：及物性 / 可数性 / 句法型式（可省）。
   - `examples`：1–2 条，**必须带情境、可独立成立**，中译意合不逐词。
   - `chunks`：≥2 条高频搭配。
   - `translation_type`：等义词 / 近义词 / 无对应词。

**拒绝条件**：若某义项无法给出非循环释义或真实例句 → 删除该义项，不硬凑。

## 步骤 B —— 记忆字段（基于步骤 A 的义项）

1. `core_image`：从原型义出发，一句可成像的画面，≤25 字。
2. `mnemonic`：按 词源理据 > 构词分析 > 语义联想 > 谐音 选最优一条。
   - 词源不确定 → **不得使用**「词源理据」，降级到构词/联想。
   - 用谐音 → `reliability: "低"`。
   - 若想不出真正省力的锚点 → 输出 `text: "无可靠锚点"`，`strategy: "语义联想"`，`reliability: "低"`。
3. `network`：synonyms / antonyms / hyponyms / derivatives / root_affix，只填确定的。
4. `contrast`：≥1 组，**优先写中国学习者的典型误用**（`l1_interference`），用 `*错误*` 标注。
   - **多义词必须逐义项打 `sense_id`**：答案页只显示「当前训练义项」的那条 `l1_interference`。
     一条都不标，所有义项就只能共用第一条——学「（活动）暂停」时屏幕上挂着「车抛锚」的错误。
     所以每个义项都要有一条自己的负迁移条目。
   - 拼写、屈折这类对**整个词**都成立的提示（`broke`/`broken`、`shelves`）不标 `sense_id`，
     它们只作兜底；不能拿它们顶替某个义项的专属提示。
   - 辨析对方若是本库词条，必须双向互指（`docs/acceptance.md` 第五节）。
5. `difficulty`：6 维 0–5，逐维给一句理由（写进 `derivation` 之外的字段不行，就压缩进 derivation）。
6. `srs_seed`：
   - `d = 1 + 0.9 × mean(difficulty)`（范围 1–10）
   - `S0 = clamp(2.5 × exp(-0.35 × (mean(difficulty) - 2)), 0.3, 8)`（天）
   - `derivation` 用一行写清上面两式与代入值。

## 输出

- 只输出一个 JSON 对象，严格符合 `schema/entry.schema.json`。
- 不输出解释文字、不输出 Markdown 代码块围栏之外的任何内容。
- 任何未证实内容进入 `meta.uncertain_fields`，并在正文对应处标 `[?]`。

## 自检（内部执行，不输出）

- [ ] `semantic_field` 具体、小写、不等于词头
- [ ] 原型义在前且只有一个 `is_prototype`
- [ ] 无循环释义；例句不空泛
- [ ] `chunks` 每义项 ≥2
- [ ] `contrast` 含至少 1 条中文负迁移
- [ ] 多义词的**每个义项**都有一条带 `sense_id` 的负迁移提示
- [ ] `mnemonic.strategy` 与 `reliability` 匹配规则
- [ ] `srs_seed` 与 `difficulty` 数值自洽
- [ ] JSON 可被 schema 校验通过
