# 学习会话（study）

把「出题 → 作答 → 评分 → 更新状态」串成闭环。这是词典真正开始运转的地方。

## 目录约定

```
data/
  entries/<headword>.entry.json    词条（内容，见 schema/entry.schema.json）
  cardsets/<headword>.cards.json   题库（题目卡，见 prompts/20）
  state/<headword>__<sense>__<type>.json    复习状态（一张卡一条，只存最新）
  history/<headword>__<sense>__<type>.jsonl 复习历史（每次作答一行，只追加）
```

状态**必须按单张题目卡记录**。同一个词的三张卡（`recall` / `collocation` /
`production`）遗忘曲线各不相同，不能共用一条状态。

用 `--entries` / `--cards` / `--state` 可指向其它目录。历史默认跟进状态目录：
`--state data/state` → `--history data/history`，只给一个参数就够。

## 用法

```bash
# 先看看今天有什么，不进入交互
node src/cli.js study --dry-run

# 正式学习（同时写状态与复习历史）
node src/cli.js study

# 限制新卡数量
node src/cli.js study --max-new 5

# 不管上限，把库里所有新卡一次排进来
node src/cli.js study --all-new

# 只试跑，不留痕迹（不写 data/history）
node src/cli.js study --no-history

# 管道输入（脚本化测试用）——自动压缩学习步骤，不会真的等 10 分钟
@("", "3", "", "3") | node src/cli.js study
```

`--all-new` 与 `--max-new` 互斥（同时给会退出 1）。两者只影响**新卡**：
`--max-review` 仍然限制复习量。词库刚建起来时，新卡远多于复习卡，
每天 10 张的上限会让 backlog 一直涨——`--all-new` 是给这种情况用的；
真按这个量学，当天负担会很重，量力而行。

## 交互

每张卡两屏，符合「先回忆 → 后揭示 → 再评分」：```
────────────────────────────────────────
主动回忆

在集市上花半价买到一个皮包，这个「买得划算的东西」用哪个词？

[Enter] 显示答案  [q] 结束
```

按键后揭示答案与解析（释义、例句、搭配、易错点、干扰项、评分要点），再按 `1–4` 评分。
`q` 可随时结束，已作答的卡仍会写入状态。

答案页的「易错」只显示**当前义项**的那条 `l1_interference`：辨析写了 `sense_id` 就只在该
义项的卡上出现，不写则视为对全词通用。多义词不区分的话，`carry out` 的「搬出去」卡会挂上
「执行」义项的错误（`*We carried on the plan*`），学生看到的是别人的错。没有本义项的辨析时
才退回通用条目；两者都没有就不显示——宁可空着，也不乱挂一条无关的错误。

## 学习阶段（10 分钟步骤）

新卡不直接给天级间隔，先走分钟级：

| 评分 | 行为 |
|---|---|
| `Again` | 打回第一步，`step=0`，`lapses+1` |
| `Hard` | 留在当前步，间隔 ×1.5 |
| `Good` | 排当前步的间隔，`step+1`；走完则毕业 |
| `Easy` | 跳过剩余步骤，直接毕业 |

默认单步 `10min`，即「首次接触 → 10 分钟 → 毕业（≥1 天）」。

**为什么学习期不改 S/D**：FSRS 的 S/D 描述的是天级间隔下的遗忘曲线，
用几分钟的间隔回写会严重低估稳定性。等毕业时才用 `srs_seed` 作锚初始化。

**成熟卡遗忘**：与 Anki 的 relearning 一致，答 `Again` 后回到学习步骤，
而不是给一个几天后的间隔——那等于放任遗忘。

## 会话内的分钟级重练

学习卡在 10 分钟后到期，会被排回队尾，在本会话内重练。有两种处理方式：

- `--learning-wait honor`（默认，TTY）：真的等到期，界面上提示「下一张还有 N 分钟」。
- `--learning-wait compress`（非 TTY 时自动）：立刻重练，状态仍按真实 10 分钟记。
  这是为了让管道输入能跑完，否则脚本会卡 10 分钟。

## 队列优先级

1. 从未作答的卡 → 新卡
2. 学习阶段且已到期 → 复习（分钟级）
3. 复习阶段且 `R < 0.9` 或已过期 → 复习（按逾期天数降序）
4. 交错：同一语义场连续不超过 2 张（依据顶层 `semantic_field`，缺省回退到词头首字母）
5. 二级交错：同一语义场内部按词头错开，同一个词的几张卡不连着刷
6. 名额按场大小成比例：剩余比例高的场优先，避免两个大场被若干单词语义场挤掉

超出 `--max-review` / `--max-new` 的部分会以 `backlog` 计数提示，不会静默丢弃。

**截断在交错之后。** 这个顺序很关键：新卡按文件顺序排列，
`newItems.slice(0, maxNew)` 会整批切走同一个语义场的卡。

实测踩过：19 张新卡里前 12 张全是 `money and trade`，`--max-new 10` 切走的前 10 张
一张 `shelf`（`furniture and storage`）都没有——而跨场交错本来正是为了防这个。
截断放在交错之前，等于把交错挡在门外。现在先交错再截断，10 张里能覆盖两个场。

### 为什么要二级交错

初始词库往往只有一个语义场。写 `bargain` / `deal` / `discount` 三个词时，
它们全属 `money and trade`，按场交错只有一个桶，规则等于没生效——
队列会变成「bargain 的 3 张、然后 deal 的 4 张」这种集中刷题。

`queue.js: interleave` 因此加了第四参数 `itemKeyOf`（`buildQueue` 传 `headwordKey`）。
实现不是「避开上一张」的贪心：4 张 `deal` + 1 张 `discount` 时贪心会把 `discount`
太早用掉，尾部剩 3 张 `deal` 连着刷。改成按比例定位——每个词头那组按
`(i + 0.5) / count` 取分数位置，全排序后名额多的组自然被隔开。

效果：

```
1  deal      recall        4  discount  collocation
2  discount  recall        5  deal      collocation
3  deal      collocation   6  discount  recall
```

`interleave` 不传第四参数时行为与原来完全一致（向后兼容）。

### 外层名额按场大小成比例

二级交错解决的是「场内同一个词连着刷」。外层还有一层对称的问题：
**跨场名额如果平分，大场会被小场挤掉。**

实测：`money and trade` 有 5 个词共 23 张卡，`shelf` 独占 `furniture and storage`、
`corridor` 独占 `buildings and spaces`，各 5 张。三个场平分名额时，两个单词语义场
各拿走 1/3，10 张的队列里变成：

```
改前：corridor 3 张、shelf 3 张，bargain 0 张
```

同一个词的 3 张卡连在一起，正是交错要避免的集中练习；而有 3 张卡的 `bargain`
一张都进不了队。

排序键因此改成两级：先看「最近 `limit` 次里是否已出现满额」（避免霸屏），
再看**剩余比例** `桶内剩余 / 桶初始大小`。比例高的场优先，名额自然按场的大小分配。

```
改后：deal 2、corridor 2、shelf 2、discount 1、receipt 1、sale 1、bargain 1
```

前 10 张覆盖 7 个词、任何单词不超过 2 张。`tests/queue.test.js` 里有一条按真实
数据形状（23 : 5 : 5）构造的回归断言，删掉比例项后它会失败——这个行为是被守住的，
不是碰巧。

### 语义场是必需的

`semantic_field` 在 schema 里是**必填**字段，写词条时就要定好：

```json
{ "headword": "bargain", "semantic_field": "money and trade" }
```

它只有一个用途——交错排序。没有它，队列只能按词头首字母分组，
`sale` / `discount` / `bargain` 会被当成三个不同场域，
连续出现也不触发交错，复习时就会出现「一屏全是钱相关」的集中干扰。

标签过宽（`general` / `noun` / `word`）或直接写词头，校验会给 **warning**：
这类标签等于没分组，交错练习形同虚设。之所以是 warning 而不是 error，
是因为旧词条仍可运行，只是效果打折。

## 题型解锁：production 有门槛

`production`（产出造句）不是新词第一天就该做的题。它是「生成」而非「再认」，
在还没记住这个词的时候要求造句，只会产出一批错误句子并被反向强化。

所以在 `session.js` 里落了一条锁：

| 条件 | 说明 |
|---|---|
| 同义项的 `recall` 卡 `state === 'review'` | 先认得，再产出 |
| 该 recall 卡的 `S ≥ 1` 天 | 刚毕业的卡 S 可能只有 0.4 天 |

两个条件同时满足才解锁。没有同义项 recall 状态时保守地锁着——无从判断学习者是否已认得。

```
今日队列  复习 0 · 新卡 2 · 入选 2 · 未解锁 1
  未解锁 bargain/production：需先学完同义项的 recall 卡
```

同一个词有多个义项、各自带一张 `production` 时（`momentum` 的 `s1` 与 `s2` 就是如此），
提示里会补上义项：

```
未解锁 momentum/production(s1)、momentum/production(s2)：需先学完同义项的 recall 卡
```

不补的话两条完全一样，看着像题库里有重复数据。只有同名条目确实不止一条时才加括号
（`ui.js: groupLocked`），单词头的卡保持原来的简短写法。

这条锁放在 **入队之前**（`startSession`）而不是渲染时：否则未解锁的卡会占掉
`--max-new` 的名额，把真正该学的新卡挤进 backlog。

会话中途也会重新判定——recall 在本次会话里毕业的那一刻，同义项的 production
立刻入队，不需要等到下次。前提是它的 S 确实到了 1 天（`Easy` 通常可以，
`Good` 走完 10 分钟步骤则要看 `srs_seed` 的预估）。

想调整难度，改 `PRODUCTION_MIN_STABILITY` 即可。

## 学习统计（stats）

`study` 收集数据，`stats` 把它读成结论。三者都来自状态与历史的聚合：

```bash
node src/cli.js stats                      # 默认读 data/state 与 data/history
node src/cli.js stats --days 30            # 到期预测看 30 天
node src/cli.js stats --leech 6            # 顽固阈值放宽到 6 次
node src/cli.js stats --retention 0.85     # 换个目标保留率做比较
node src/cli.js stats --entries examples --state /tmp/x/state
```

### 到期预测

未来 N 天每天有多少张到期。**逾期卡算进今天**——它们本来就该今天做，
只是被拖到了现在；新卡不计入，它们没有 `due`，是「随时可学」而不是「欠着」。

```
到期预测
  今天   2    ████████████████████████
  +1 天  0    ·
  ...
  7 天内 2 张 · 学习 2 / 复习 0
```

### 保留率

只统计**作答前已毕业**（`stateBefore === 'review'`）的记录：

- 学习步骤里的作答不是提取练习，几分钟前刚见过，算进去会虚高；
- 重学循环里的作答虽然前态是 `learning`，但它反映的是遗忘后的补救，
  真正的遗忘事件已经记在「从 review 掉出去」那一条上了。

口径与 Anki 一致：**`Again` 算遗忘，`Hard`/`Good`/`Easy` 都算想起来了**。
`Hard` 意味着「吃力但确实提取出来了」，而保留率的定义是「到点还能不能想起来」。

按题型分开看，因为 `production` 要现造句，负荷远高于再认——它明显更低就说明
解锁门槛或题目难度要调，混在一起只会被平均掉：

```
保留率
  85.0% 符合预期　20 次复习提取，遗忘 3 次 · 目标 90%
  recall        100.0%   8 次，遗忘 0
  collocation   75.0%    8 次，遗忘 2
  production    50.0%    4 次，遗忘 2
```

偏离目标超过 5 个百分点会给出解释：低于设定时先怀疑编码（指向顽固词），
高于设定时说明间隔可以放长。

### 顽固词

`lapses` 达到阈值（默认 4）的词。这不是「练得不够」的标记，而是**内容问题的信号**：
同一张卡忘到第 4 次，多半是 `mnemonic` / `core_image` 没建立起有效连接。
所以每条都附上它当前的记忆策略，标了「低」可靠性的（谐音、无锚点）最常失效。

**按词条聚合，不按卡列出。** 同一个词的 `recall` / `collocation` / `production`
共用一套 `mnemonic` 与 `core_image`，分成三行只是把同一句话抄三遍：

```
顽固词
  ! bargain(s1)          recall/collocation   遗忘 5 次  S=1.98d
    买得比原价便宜的东西；划算的买卖
    记忆策略 构词分析（可靠性 中）
```

阈值取 4 而不是 Anki 的默认 8：Anki 面对的是几万张卡的大库，而这个仓库
一个词条只有 1–3 张卡，忘到第 4 次已经足够说明问题。

`study` 只会提示**本次会话里刚跨过阈值**的卡——已经顽固的卡每次复习都报一遍
就成了噪音，而学习者真正需要知道的是「这张刚变坏」。


## 状态文件

状态与历史分成两层，都是为了同一个理由：**状态是「现在」，历史是「发生过什么」**。

```
data/state/bargain__s1__recall.json    最新状态（每次会话重写）
data/history/bargain__s1__recall.jsonl  逐次作答（只追加，永不重写）
```

状态里的 `card`：

```json
{
  "key": "bargain::s1::recall",
  "headword": "bargain",
  "type": "recall",
  "sense_id": "s1",
  "card": {
    "stability": 1.98,
    "difficulty": 3.4,
    "reps": 2,
    "lapses": 0,
    "state": "review",
    "relearn": false,
    "lastReview": "2026-11-23T06:37:34.200Z",
    "lastGrade": 3,
    "due": "2026-11-25T06:37:34.200Z"
  }
}
```

历史文件每行一条 JSON，字段见 [`anki-export.md`](anki-export.md) 的「完整复习曲线」。
关键几条：

```json
{"at":"2026-11-23T06:27:34.200Z","grade":3,"stateBefore":"learning","state":"learning",
 "intervalDays":0.0069,"intervalMinutes":10,"difficulty":3.4,"elapsedMs":8200}
{"at":"2026-11-23T06:37:34.200Z","grade":3,"stateBefore":"learning","state":"review",
 "intervalDays":2,"intervalMinutes":null,"prevIntervalMinutes":10,"difficulty":3.399,
 "elapsedMs":4100}
```

`elapsedMs` 是这张卡的作答耗时（题目出现到评分落键），导出时成为 Anki 的
`revlog.time`。非交互来源（测试、脚本）写 `null`，导出写 0。

`relearn` 标记这张卡是否处于「重学」循环（曾毕业、又因遗忘回到学习步骤）。
不能靠 `lapses > 0` 判断：新卡第一次按 Again 也会 `+lapse`，但它从没毕业过，
Anki 那边算学习（`type=0`）而不是重学（`type=2`）。

`lastGrade` 是最近一次评分（1–4）。它本身不参与调度，只在**没有历史文件**时
用来给 Anki 补最后一条 `revlog`——编一个不存在的评分会污染 Anki 的参数优化，
所以没有这个字段就不写。

同一 key 在会话中多次作答时，状态落盘取**最后**那份（`session.states`），
不是队列里的第一条——否则刚毕业的卡会被写回成 `learning`。历史则相反：
每一次作答都要留一行，包括同一张卡的分钟级重练。

**为什么历史不塞进状态文件**（`src/deck.js` 顶部也写了同样的理由）：

- 状态每会话都要重写，历史只追加。混在一起会让每次作答重写整份历史。
- 历史是既成事实，不该因为状态被修正而消失。
- 导出 Anki 的 `revlog` 需要逐条记录，光看最终状态还原不出来。

用 JSONL 而不是一个大 JSON 数组：追加时不必读出全部再写回，会话中途崩溃
最多丢最后一行不完整的（`loadHistory` 会跳过解析失败的行，而不是整份丢掉）。

不想留痕迹时用 `--no-history`（`study`）或 `--no-history`（`export`）。

## 与 Anki 的分工

- `study` 用本仓库的 FSRS 实现，状态存在 `data/state/`，逐次作答记录在 `data/history/`。
- `.apkg` 导出读这份状态与历史：`export --state data/state` 把 S/D/due 映射成
  Anki 的 `cards` 字段，`data/history` 逐行翻成 `revlog`，导入后进度与**复习曲线**
  都接着走。
- 但**只有一方该继续写状态**。导入后进度在 Anki 里推进，本地的
  `data/state` 就旧了；再导出一次会用旧进度覆盖 Anki。
  要么固定用 Anki，要么固定用 `study`，别两头同时学。
