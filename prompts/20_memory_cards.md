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
- 新词（首次学习）只出 `recall` + `collocation`；`production` 留到 `stability ≥ 1d` 之后。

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
      "prompt": "a real ____ (超值买卖)",
      "answer": "bargain",
      "distractors": [],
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
- [ ] 每个干扰项有 `why_wrong`
- [ ] `conceal_until_answer` 全部为 true（复习必须先回忆）
- [ ] 新词不出 `production`
- [ ] 同语义场不连续超过 2 道
