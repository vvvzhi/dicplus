# 子提示词 20 · 记忆卡 / 出题器

> 调用方式：主系统提示词 + 本段 + 一个**已校验**的词条 JSON。
> 输出：3 类题 + 干扰项 + 评分要点。只输出 JSON。

---

## 三类题（固定，缺一不可）

1. `recall` —— **主动回忆**：中文义项 → 说出英文词。
   - 默认**先遮住答案**，用户作答后才揭示。
   - 变式：给英文例句挖空该词。
2. `collocation` —— 搭配填空：给出 `chunks` 中的半截，补全。
3. `production` —— 产出造句：给一个中文情境，要求用该词写一句英文。

## 干扰项规则（这是质量分水岭）

- **禁止随机词**。干扰项必须来自以下之一：
  - 词条 `network.synonyms` / `contrast[].with`（语义近邻）
  - 同语义场高频词（如 `bargain` 的干扰项：`cheap` / `discount` / `deal` / `purchase`）
  - 中国学习者高频误用形式（如 `*economical price*`）
- 每题的干扰项 2–3 个，且**每个干扰项必须附带一句「为什么错」**。

## 交错与负荷

- 一次出题 ≥3 道时，必须混合题型与语义场：**同一语义场连续出现 ≤2 道**。
- 单屏不展示超过 `1 + 3` 个选项。
- 新词（首次学习）只出 `recall` + `collocation`；`production` 留到同义项 `recall`
  毕业且 `stability ≥ 1d` 之后（由 `session.js: isUnlocked` 强制执行，不是建议）。

  **为什么有这道门**：产出是「生成」，认知负荷远高于再认。在还没记住这个词时要求造句，
  只会写出一堆错句并被记忆强化。所以每个有 `production` 的义项**必须**有 `recall` 卡，
  否则它永远不会被解锁——`validateCardSet` 会对这种情况给警告。

## 输出结构

```json
{
  "headword": "bargain",
  "sense_id": "s1",
  "cards": [
    {
      "type": "recall",
      "prompt": "在商店里以低于标价买下某物，英文动词/名词？",
      "answer": "bargain",
      "distractors": [
        { "word": "discount", "why_wrong": "discount 指折扣本身，不是「砍价买到便宜货」这一行为/物品" },
        { "word": "cheap", "why_wrong": "cheap 是形容词，词性不符" }
      ],
      "grading": ["是否给出正确词形", "是否混淆 discount/deal"],
      "conceal_until_answer": true
    },
    {
      "type": "collocation",
      "prompt": "At that price the coat was a real ____.",
      "answer": "bargain",
      "distractors": [
        { "word": "discount", "why_wrong": "a real discount 语法可通但语义是「真正的折扣」，与「划算」的评价义不符" },
        { "word": "cheap", "why_wrong": "a real cheap 语法错误，cheap 不作名词" }
      ],
      "grading": ["是否为固定搭配 a real bargain"],
      "conceal_until_answer": true
    },
    {
      "type": "production",
      "prompt": "情境：你在集市把 200 元的包砍到 120 元。用 bargain 写一句英文。",
      "answer": "I bargained the price down to 120 yuan.",
      "distractors": [],
      "grading": ["bargain 作动词 + down/to 搭配", "时态与语域自然"],
      "conceal_until_answer": true
    }
  ]
}
```

## 自检

- [ ] 每个干扰项都是语义近邻，无随机词
- [ ] 每个干扰项有 `why_wrong`，且指出错在语义/词性/搭配哪个维度
- [ ] 干扰项只写选项本身（`break down`），不夹注释或括号（`break（用 broke down）`）
- [ ] `conceal_until_answer` 全部为 true（复习必须先回忆）
- [ ] `recall` 题干不含答案词（写完站在「没看答案」的角度读一遍）
- [ ] 短语动词的题干不含短语的头一个词（`deal with` 的题干里不能有 `deal`）
- [ ] `recall`/`production` 的答案里确实出现了该词（否则进度会记到别的词名下）
- [ ] 用了不规则形式（`ran` / `went` / `children`）时，词条 `pos_forms` 已声明该形式，
      否则答案含 `ran` 会被误判成「没出现 run」
- [ ] `(sense_id, type)` 无重复
- [ ] 有 `production` 的义项同时有 `recall` 卡
- [ ] 同语义场不连续超过 2 道
