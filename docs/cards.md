# 题库（`*.cards.json`）

词条是「内容」，题库是「怎么问」。两者分开存，因为同一个词条可以有不同的问法，
也因为题库需要按学习者水平调整而词条不必动。

## 结构

```json
{
  "headword": "bargain",
  "sense_id": "s1",
  "cards": [
    {
      "type": "recall",
      "prompt": "在集市上花半价买到一个皮包，这个「买得划算的东西」用哪个词？",
      "answer": "bargain",
      "distractors": [
        { "word": "discount", "why_wrong": "discount 是折扣的「比例/减价额」这个数，不是买到的那件东西" }
      ],
      "grading": ["是否给出名词形式 bargain"],
      "conceal_until_answer": true
    }
  ]
}
```

- `headword` 必须与同名词条一致（交叉比对时检查）。
- `sense_id` 是题库默认义项；单张卡可用自己的 `sense_id` 覆盖。
- 三类题：`recall` / `collocation` / `production`，定义见 `prompts/20_memory_cards.md`。

校验规则在 `schema/cards.schema.json`（结构）与 `validate.js: validateCardSet`（语义）。

## 会被阻断的错误

| 规则 | 原因 |
|---|---|
| `(sense_id, type)` 重复 | 复习状态按这个键落盘，重复会互相覆盖 |
| `recall`/`collocation` 干扰项 < 2 个 | 没有语义近邻就退化成随机三选一 |
| 干扰项就是答案本身 | 逻辑上不可答 |
| 干扰项重复 | 等于少一个选项 |
| `recall` 题干出现答案词 | 主动回忆失效（这是最隐蔽的一类） |
| `conceal_until_answer` 不为 true | 违反「先回忆 → 后揭示」 |
| `headword` 与词条不一致 | 会挂到错误的词条上 |
| `sense_id` 在词条中不存在 | 同上 |
`recall` 题干泄露答案这条值得展开：写完题目后要站在「还没看到答案」的角度读一遍。
`"bargain 这个词怎么用？"` 是错题；`"在集市上花半价买到的东西，用哪个名词？"` 才是对的。
`collocation` 的挖空（`a real ____.`）不算泄露——被挖掉的部分正是答案。

**短语动词的答案要单独处理。** 答案是 `deal with` 时若把整串当一个词去比，
`stem('deal with')` 会得到 `deal wit`，永远匹配不上题干里的 `deal`，检测就静默失效了。
`validate.js: detectAnswerLeak` 因此按词切开逐词比对，只跳过 `with` / `off` / `up`
这类功能词。代价是：答案 `put off` 的题干若只出现 `off`，不会报警——`off` 太泛，
报了全是噪音。真正的信号词（`put`、`deal`、`carry`）都能抓到。

## 只给警告的情况

- `why_wrong` 只是「不对」「错误」这类空话——说明不了错在语义还是词性
- `production` 带了干扰项——它是开放题，干扰项没有意义
- 有 `production` 却没有同义项的 `recall` 卡——`production` 需 recall 毕业且 S ≥ 1d
  才解锁，缺 recall 就永远不出现
- 题目的义项在词条里存在、题库却没覆盖——写进词条却进不了复习队列
- 义项只有 `collocation`、没有 `recall`——没有主动回忆这一关，`production` 也解锁不了
- 题干超过 80 字——单屏负荷超限
- **`recall`/`production` 的答案里没有这个词头**——进度会记在这个词名下，但学的是别的词

### 每个义项都要有 recall

词条写了 3 个义项、题库只覆盖 1 个，另外两个永远进不了复习队列——词条看着完整，
实际学不到。`recall` 又是入口：没有它就没有主动回忆这一关，同义项的 `production`
也解锁不了（门槛是「recall 毕业且 S ≥ 1d」）。

50 词里曾真的漏过 6 个义项：

| 词条 | 缺什么 |
|---|---|
| `bargain` s2/s3、`deal` s4、`discount` s2 | 一张卡都没有 |
| `corridor` s3、`deal` s2 | 只有 `collocation`，没有 `recall` |

`bargain` 那张「砍价」的 `production` 还错挂在 s1 名下——它考的是动词义，进度却记在
「划算的东西」这个义项上。题型对了、答案对了，义项错了，一样是静默失效。

### 答案必须真的用到这个词

状态按 `词头::义项::题型` 落盘。如果一张卡的答案里根本没有那个词，这张卡
实际在考别的词，学到的进度却记在这个词名下——状态与内容脱节。

真实踩过的三张卡：

| 卡 | 原答案 | 问题 |
|---|---|---|
| `corridor` / production | `I need to get to the aisle.` | 整句在用 `aisle`，`corridor` 一次没出现 |
| `sale` / s2 recall | `sale`（题干问「for 加哪个名词」） | 只答了名词，介词 `for` 与 `on` 的区分没被考 |
| `shelf` / s2 recall | `continental` | 只答了修饰语，`shelf` 本身没出现 |

修法是把答案改成完整形式（`for sale`、`continental shelf`），并让题型承担相应的考点。

**检查只覆盖 `recall` 与 `production`。** `collocation` 的挖空可以是任何成分——
`The piano is not ____ sale.` 的答案是介词 `for`，而 `for` / `on` 之分正是它的考点。
用同一条规则查它只会产生噪音。

这条规则和「题干不得泄露答案」会互相挤压。改 `shelf` 的 s2 卡时就撞上过：

```
答案改成 continental shelf → 题干里原有「shelf」→ 报泄露
题干删掉 shelf           → 又没法指示考的是哪个词
```

出路是把题面改用中文描述（「近岸海底那片平缓台地」），两个约束同时满足。
复用现成题面时要留意这种夹缝。

### 不规则形式靠词条的 `pos_forms`

两条检查都靠「词形归一」比对：`shelves`↔`shelf`、`carried`↔`carry`。
它只切后缀，碰上**不规则变化**就失效：

```
stem('ran')     → 'ran'     认不出 run
stem('went')    → 'went'    认不出 go
```

写 `run` 时撞上了：production 的答案是 `I ran all the way to the station`，
被报「答案没有出现 run」。同一处盲区也在泄露检测里——题干写 `She went home`
而答案是 `go`，不报警。

修法不另建动词表，而是取词条自己声明过的 `pos_forms`：

```json
"pos_forms": [
  { "form": "ran", "tag": "past" },
  { "form": "run", "tag": "pp" }
]
```

`validateCardSet` 收到词条时把这份形式表传给两处检查。数据本来就在词条里，
再维护一张代码里的不规则动词表只会让两边各说各话。

**测试也要带词条。** 那条「真实题库每张答案都用到词头」的回归断言原本只调
`validateCardSet(set)`，拿不到 `pos_forms`，于是 `run` 一入库就红。
CLI 的真实路径是带词条的，测试跟它对齐之后才通过——这不是放宽断言，
而是把测试修到和实现走同一条路。

## 干扰项的做法

干扰项必须来自语义近邻，不能随机抽词。三个来源：

1. 词条的 `memory.network.synonyms` 或 `memory.contrast[].with`
2. 同一 `semantic_field` 的高频词
3. 中国学习者的典型误用形式（如 `*economical price*`）

每个干扰项都要写清 `why_wrong`，且要指出**错在哪个维度**：

- 语义错：`discount 是折扣比例，不是买到的东西`
- 词性错：`cheap 是形容词，这里要名词`
- 搭配错：`a real discount 语法可通但语义不符`

### 近邻要做到「差一点就选它」

真正有效的干扰项不是「同领域的词」，而是**同一个错误选择的另一条岔路**。第四批全是情态词，
干扰项一律取自同一套情态系统，所以学生错的时候，错的是一个具体可命名的选择：

```json
{
  "type": "collocation",
  "prompt": "You ____ come—it's optional, but we'd love to see you.",
  "answer": "don't have to",
  "distractors": [
    { "word": "mustn't",   "why_wrong": "mustn't 是禁止，会把「不必来」说成「不许来」，意思完全反了" },
    { "word": "shouldn't", "why_wrong": "shouldn't 是「不该来」，同样是劝阻而非「没有义务」" },
    { "word": "haven't to", "why_wrong": "现代英语不用 haven't to 表示「不必」，否定要借助 do" }
  ]
}
```

`mustn't` 与 `don't have to` 几乎是反义，这一对是全批最贵的负迁移点，所以不只在词条的
`contrast` 里说，还要做成一张填空卡让学生**产出一次**。反过来，如果这里的干扰项写成
`may`、`perhaps`、`possibly`，即使词性都对，它们也构不成「这个位置该填哪个」的争点。

判断标准可以这么用：**把正确选项删掉，剩下的选项之间还有没有真正的竞争？**
若三个干扰项都能被同一句话解释为「语义不搭」，说明它们只是背景噪音。

### 搭配卡负责「位置」，不只负责「词义」

`recall` 考的是「想到哪个词」，`collocation` 考的是「这个词放在哪、跟谁搭」。两者不能互相替代，
第四批里这一点特别明显：

| 词 | recall 考什么 | collocation 考什么 |
|---|---|---|
| `probably` | 有依据的高概率该用哪个副词 | 位置：`will probably rain`，不是 `will rain probably` |
| `ought to` | 道义上的「应该」用哪个说法 | `ought` 后面必须带 `to`；`should` 不能带 |
| `otherwise` | 「否则」是哪个词 | 已含否定，`otherwise you won't forget` 会把意思说反 |
| `in case` | 「以防」是哪个连词 | 后接完整从句（`in case it rains`），不是 `in case of it rains` |

所以缺 `collocation` 的义项并非「少一张卡」，而是**这个词的用法位置从来没过过考**。
用 `node src/cli.js coverage` 可以看到还缺哪些；它只报告不阻断，因为前两批有大量义项
本就没有搭配卡，若在 `validate` 里报 warning，`0 warning` 这条门槛会立刻失去信息量。

### 干扰项只写选项本身

干扰项会**原样显示在答案页上**，所以它不能夹带给自己看的笔记：

```
✗ constraint（用 fulfil）   ← 正确答案被标成了错误项
```

这是 `constraint` 的 s3 卡真实出现过的样子。括号里的中文混进了选项，
学生看到的是「constraint 是错的」，而它正是答案。

schema 现在约束 `word` 只能是英文词或短语：

```json
"pattern": "^[A-Za-z][A-Za-z' -]*$"
```

连字符与空格是留着的——`cut-price deal`、`break down` 这类短语干扰项是合法的。
要说明的写在 `why_wrong` 里，那里本来就是给学生看的解释。

## 短语词头要声明整串屈折形式

词头含空格时（`put off`、`carry out`），`pos_forms` 必须写**整串**形式，不能只写动词部分：

```json
"pos_forms": [
  { "form": "put off", "tag": "past" },
  { "form": "putting off", "tag": "ing" },
  { "form": "puts off", "tag": "3sg" }
]
```

校验器对多词形式按**词序列**匹配，不拆成单词。原因：拆开必然失效——`putting` 词干化后是
`putt`，与 `put` 对不上；而只留 `off` 又太泛，任何含 off 的句子（`I took the day off`）
都会被误判成「用到了 put off」。同一套规则用在两个方向：答案是否用到词头、题干是否泄露答案。

`detectCircular` 同理：短语词头整串出现在 `definition_en` 里才算循环释义，单字比对对
`carry out` 完全失效（`stem('carry out')` 还是 `carry out`，跟任何单词都不匹配）。

## 校验

```bash
# 单独校验题库
node src/cli.js validate data/cardsets/bargain.cards.json

# 词条 + 题库一起（会做交叉比对）
node src/cli.js validate data/entries/bargain.entry.json data/cardsets/bargain.cards.json

# 整个目录（study 收目录，这里也收）
node src/cli.js validate data/entries data/cardsets
```

目录会被展开成其中的 `*.json`，词条和题库分放两个目录也能交叉比对——
CLI 用 `headword` 建索引，并额外用文件名作线索。**文件名与内容里的 `headword`
不一致会单独报错**，因为题库内部写错 headword 时它挂不上任何词条，
交叉比对本该抓的问题会被静默跳过（`data/cardsets/` 下就该是 `bargain.cards.json`）。

`study` 启动时也会校验题库：有结构错误直接中止，因为状态会按错误的 key 落盘，
事后再补救很麻烦。警告则照常打印但不阻断。

### 校验之外：覆盖度单独看

`validate` 回答「已有的卡对不对」，`coverage` 回答「该有的卡有没有」。两件事分开，是因为
把缺卡做成 warning 会让告警量爆炸（旧数据里有 85 个义项没有搭配卡），`0 warning` 就不再是信号：

```bash
node src/cli.js coverage                     # 按题型汇总 + 缺口最大的义项
node src/cli.js coverage --top 40            # 多看一些
node src/cli.js coverage --missing collocation   # 只看缺搭配卡的
```

输出里的三行百分比就是补齐工作的进度条。`recall` 是入口（没有它义项学不到，也没有
`production` 的解锁前提），所以它必须 100%；`collocation` 与 `production` 是逐批补的存量缺口。
