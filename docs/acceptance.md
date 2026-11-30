# 验收标准

提示词也要被测试。跑不过验收，就不算「专业」。

## 一、抽词集（验收集 50 + 扩展集 12×4 + 9×44 = 494 词）

验收集覆盖「词的种类」，缺一不可：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 高频具体名词 | `bargain` `shelf` | 义项排序、搭配 |
| 高频抽象名词 | `insight` `constraint` | 非循环释义、可操作定义 |
| 多义动词 | `run` `hold` | 原型义在前、义项不遗漏 |
| 短语动词 | `put off` `carry out` | 词块、语域 |
| 近义易混组 | `bargain/deal/discount/sale` | 辨析矩阵、负迁移 |
| 中文无对应 | `privacy` `accountability` | 「无对应词」处理 |
| 中英撞词 | `interesting` vs「有趣」 | 假对等 |
| 学术词 | `hypothesis` | 术语标注、例句语域 |
| 俚/禁忌 | `broke` `damn` | 语域与禁忌标注 |
| 高干扰 | `affect/effect` | `interference` 维度、辨析 |

扩展集（`tools/batch2.json`）补「词类与句法」，验收集里一个介词、连词都没有：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 借还方向 | `borrow` `lend` `bring` `take` | 中文不分方向，英文按主语与说话人位置分 |
| 言说与感知 | `say` `tell` `see` `watch` | 双宾语分工、有意无意之别 |
| 让步与条件 | `despite` `although` `unless` `whereas` | 介词 vs 连词、让步 vs 对比 |

扩展集（`tools/batch3.json`）补「量」与「时间」，前两批里一条数量词、一条时体副词都没有：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 数量与可数性 | `few` `little` `many` `much` | 英文强制分可数/不可数，中文「很少/很多」不分 |
| 程度与量级 | `enough` `too` `quite` `rather` | 语序（`big enough` vs `too big`）、强度与褒贬 |
| 时体与时间 | `already` `yet` `since` `ago` | 句型决定选词（肯定/否定）、时间点 vs 时间段、时态绑定 |

扩展集（`tools/batch5.json`）补「语篇衔接」，前四批都在处理句内问题，没有一批碰过跨句：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 转折与递进 | `however` `moreover` `besides` `nevertheless` | 副词不是连词（`*However he came*` 错）、`besides` 加 `except` 减 |
| 因果与推论 | `therefore` `thus` `hence` `consequently` | 副词/连词槽位、`thus` 接分词、`hence` 接名词 |
| 话语标记 | `actually` `literally` `basically` `obviously` | 语用功能与冒犯人风险、`actually` ≠「目前」 |

扩展集（`tools/batch6.json`）补「空间与方位介词」，前五批一个真介词都没有：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 穿越与路径 | `through` `across` `over` | 内部容积 / 平面 / 上方腾空三种路径，中文「穿过」一个词吃掉三者 |
| 位置与范围 | `between` `among` `within` | 可分辨个体 vs 不加区分的群体；`within` 是「不越界」而非「在里面」 |
| 方向与端点 | `into` `onto` `towards` | 静态 `in`/`on` vs 位移 `into`/`onto`；`towards` 不保证到达 |

扩展集（`tools/batch7.json`）补「补语模式」，前六批都在挑词，没有一批处理「同一个词后面接什么」：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 补语时间线 | `remember` `forget` `regret` `stop` `try` `go on` `mean` | 两种补语都合语法、意思却相反：`remember doing`（做过）/ `remember to do`（要做）、`stop doing`（戒掉）/ `stop to do`（停下来去做）、`mean doing`（意味着）/ `mean to do`（打算） |
| 过去习惯 | `used to` `would` | `used to` 可接状态（used to live），`would` 只能接反复动作（would visit）；`be used to doing`（习惯）与 `be used to do`（被用来）只差一词 |

扩展集（`tools/batch8.json`）补「限定词」，前七批没有一个限定词，而中文的「都」「一些」「没有」既不分数目也不分极性：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 逐一与整体 | `each` `every` `all` | `each` 逐个看、可接 of；`every` 整体无例外、不能接 of（`*every of them*` 错）；`all` 在冠词/物主代词之前（`all my friends` 而非 `*my all friends*`） |
| 两者与多者 | `both` `either` `neither` | `both`/`either`/`neither` 只指两个（`*all of my parents*`、`*neither of the five*` 都是错）；`both of` 配复数谓语、`each of` 配单数谓语 |
| 极性与量 | `some` `any` `none` | 肯定用 `some`、否定疑问用 `any`，但提议/请求（期待 yes）问句也用 `some`；`none` 是代词不能修饰名词，`neither do I` 是否定倒装 |

扩展集（`tools/batch9.json`）补「动词的固定介词」，前八批没有一个词考过「这个动词跟哪个介词」：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 因果与来源 | `result` `lead` `arise` | `result in`（导致）与 `result from`（源自）主宾互换、方向相反；`lead to` 的 to 是介词、不能省；`arise` 不及物无被动，「提出问题」得换及物且规则变化的 `raise` |
| 组成与包含 | `consist` `comprise` `include` | 三条公式语态互补：`consist of` 必须主动、`comprise` 及物不带 of、`be composed of` 必须被动——`*comprises of*` 与 `*is consisted of*` 是最高频的两个错；`include` 只列部分，不能说成穷尽清单 |
| 依赖与坚持 | `depend` `rely` `insist` | `depend on` / `rely on` 只配 on，depend 是「离不了」、rely 是「信得过」；`insist on doing`（要求）与 `insist that + 真实时态`（坚称事实）一个是虚拟、一个是陈述 |

扩展集（`tools/batch10.json`）补「时间介词与时间连词」，此前整库已有十个词条在 `contrast` 里引用这些词，却没有一个建档：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 边界与时长 | `until` `by` `for` | 中文一个「到」分成线与点：`until` 是持续到（须配延续动词），`by` 是死线（不要求持续）；`for` 报长度（for six years），`since` 报起点（since 2019）——`*since five years*` 与 `*for 2019*` 都不成立 |
| 段内与贯穿 | `during` `throughout` `while` | `during` 只保证「期间发生过」（可以一小会儿），`throughout` 是「自始至终无遗漏」；`during` 是介词接名词，`while` 是连词接从句——`*during I was out*` 是两者优点都丢掉 |
| 顺序与即时 | `before` `after` `as soon as` | `before`/`after` 只排先后、可以隔很久，`as soon as` 带「就在那一刻」；四个时间连词共用「主将从现」，`*as soon as I will get*` 是最高频时态错；`before` 的参照点可移动（two years before），`ago` 只以现在为参照且须跟时长后 |

扩展集（`tools/batch11.json`）补「程度副词与焦点副词」。此前 `very` 被四个词条在 `contrast` 里引用过，`still` / `really` / `just` / `almost` 也各有引用，却都还没建档：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 强度与搭配 | `very` `really` `fairly` | `very` 只修饰形容词与副词、不修饰动词，`really` 两处都能进——中文「我很喜欢」的「很」直接挂在动词前，`*I very like it*` 是最常见的一处错；`very` 也不能修饰比较级（`*very better*`），比较级前用 `much` / `far` / `even`；`fairly` 是「还算」，语气比 `quite` 更克制、几乎不带评价 |
| 接近与差一点 | `almost` `nearly` `hardly` | `almost` / `nearly` 朝上（快到），`hardly` 朝下（几乎不到）；`hardly` 自带否定，不能再配 `not`（`*can't hardly hear*`），后面也只跟 `any` / `ever` / `anything`；只属于一边的两条：`almost` 能修饰 `no` / `none` / `nothing`（`almost no one`），`not nearly` 是 `nearly` 独有的「远不够」 |
| 焦点与位置 | `only` `even` `still` | `only` 管的是紧跟其后的成分：`I only met her`（只见一面）与 `I met only her`（只见她一人）不是一回事，而中文「只」固定在动词前、几乎不会被挪；`only` 与 `even` 方向相反（往里缩 / 往外扩）；`still` 兼「仍然」（肯定句）、「尽管如此」（句首）、「静止的」（形容词）三职 |

扩展集（`tools/batch12.json`）补「不可数名词与集体名词」。前十批只零散处理过 `furniture` / `luggage` 两个不可数名词，把「哪些词不可数、不可数怎么数、集体名词谓语用单数还是复数」当成一层来做的，这是第一次：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 建议与消息 | `advice` `information` `news` | 三个都不可数、都加不了 -s：`*advices*` / `*informations*` 是国内最高频的两处过度概括；`news` 以 -s 结尾却作**单数**（The news is），且 `*a news*` 不成立；「一条消息」= a piece of news。名词与动词还共用一条线：advice/advise、information/inform |
| 装备与证据 | `equipment` `evidence` `research` | 同样不可数、谓语用单数（The equipment is / The research shows）；要数件数一律换量词 a piece of。`evidence` 与可数的 `proof` 分工：前者是「指向结论的材料」，后者是「足以定论的证明」；`research` 与可数的 `study` 同理 |
| 集体成员 | `staff` `police` `people` | 谓语的三种情况：`staff` 英式可复数、美式多单数（有分歧），`police` 一律复数，`people` 自带复数；三者都不能指单个人（`*a staff*` / `*a police*`），个人说法是 a member of staff / a police officer。`people` 反过来还能加 -s 变成 `peoples`「民族」，与「人们」方向相反 |

扩展集（`tools/batch13.json`）补「高频连接与比较小词」。这一批补的是全库最后一块地基：前十二批一直绕开最基础的那几个词，而整库已有 12 个词条在 `contrast` 里引用 `but` / `so` / `because` / `when`（其中 `but` 被 `although`、`however`、`whereas`、`yet` 四个词条引用），却一个都没建档——辨析里写着「对比 but」，被比的那个词本身查不到：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 并列与转折 | `and` `but` `or` | 中文的「和」只能连名词短语，「他打开门和走了进去」是病句，英文却必须用 `and` 连两个谓语；反过来 `and` 能连句子、连短语、连形容词，学习者两头都错（该加的地方漏掉、不该加的地方堆砌）。**否定句里并列要换 `or`**：`I don't like tea or coffee`，中文两种都写「和」。`but` 与 `although` 只能留一个，`*Although it was late, but we stayed*` 是最典型的一处连词堆叠 |
| 因果与承接 | `because` `so` `then` | `because` 引原因、`so` 引结果，方向相反且**只能用一个**——中文「因为……所以……」两个都保留，英文里是硬错；`because` 后接从句、`because of` 后接名词。`then` 一个人的三张脸：时间顺序「然后」（与 `and` 只表并列相对）、前提推论「那么」（与 `so` 的事实因果相对）、过去某时「那时」（与 `now` 相对）。`then` 与 `than` 只差一个字母，是最高频的拼写错误 |
| 时间与比较 | `when` `as` `than` | `when` 可指时间点也可指时段，`while` 只能指时段且强调同时进行；还有不含时间的「既然」用法（`Why buy a new one when the old one works?`）。`as` 一个人兼四种对齐：同时、因为、作为、同级比较；中文「随着」在英文里必须是 `as` 不能是 `with`（`with` 是介词，接不了从句）。`than` 前必须是比较级（`*more better*` 是双重比较级），`as ... as` 表相等、`than` 表不等，两套结构不能焊在一起 |

扩展集（`tools/batch14.json`）补「介词基础层」。第十三批补完连词之后，全库只剩最后一层没建：最基础的介词。整库已有 14 个词条在 `contrast` 里引用这些词却没有建档——`to` 被 5 处引用（`and`、`for`、`into`、`towards` 两处），`in` 被 `into` / `within` 引用，`on` 被 `onto` / `over` 引用，`with` 被 `as` 引用，`from` 被 `since` 引用，`like` 被 `as` 引用，`except` 被 `besides` / `but` 引用。这批与第十三批是同一个病根的两面：上一批是「中文的连接词成对、英文只能留一个」，这一批是「中文的介词太笼统，英文必须按空间形态分」：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 地点基点 | `in` `on` `at` | 中文一个「在」把三级精度全包了，英文必须按空间形态分：`in` 是「在一个范围里面」（容器、城市、房间），`on` 是「贴着一条线或一个面」（桌面、墙面、屏幕），`at` 是「把地点压成一个点」（at the door / at the bus stop）。**同一把尺子还管时间**：段用 `in`（in May）、天用 `on`（on Monday）、点用 `at`（at six），所以 `*in Monday` 与 `*in the table` 是同一个错误的两次出现。交通工具也按形态分：`on the bus`（能站起来的面）/ `in the car`（坐进去的空间） |
| 方向与两端 | `to` `from` | `to` 标终点、`from` 标起点，成对使用 `from A to B`。两处硬规则：**home 前不加 to**（go home），**explain / say / suggest 后面必须补 to**（explain it to me）。`to` 与 `towards` 的分工是「到没到」：`walked towards the door` 可能半路停了，`walked to the door` 是走到了。`from` 与 `since` 的分工是时态：`since` 只配完成时且只指过去到现在 |
| 伴随与有无 | `with` `without` | 中文「和」在 `and` 与 `with` 之间必须二选一：`and` 连两个并列成分、把两者都变主语，`with` 只表伴随、不改变主语，`*I with my sister went out` 就是这么来的。工具用 `with`（with a pen）但交通通讯方式用 `by`（by email，不加冠词）。`without` 后面只能接名词或动名词，接不了从句与不定式：`without saying`，不是 `*without say` 或 `*without to say` |
| 相似与排除 | `like` `except` | `like` 是「像」（不是那个东西），`as` 是「作为」（就是那个东西）：`She works like a nurse` / `She works as a nurse`。举例的 `like` 等于 `such as`，只是更口语。`except` 是减法（把它拿掉，其余都算），`besides` 是加法（除了它还有），中文「除了」一个字管两个方向；接完整从句要写 `except that` |

扩展集（`tools/batch15.json`）补「短语动词缺口层」。前十四批补完了全部基础介词、连词与短语动词的「主干」，整库缺口最集中的一层变成短语动词：`give up` 被 `give in` / `put off` 引用，`carry on` 被 `carry out` / `go on` 引用，`bring out` 被 `bring up` / `carry out` 引用，`be used to` 被 `used to` 两处引用，`put up with` 被 `come up with` 引用，`look up` 被 `look into` 引用，`come across` 被 `come up with` 引用，`grow up` 被 `bring up` 引用，`set up` 被 `set` 引用。九个词全部已有词条在 `contrast` 里指向它们，却一个都没建档——这批补的是辨析链的最后一段：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 放弃与坚持 | `give up` `carry on` | `give up` 是自己不再做（对内放弃，没有对手），`give in` 是被人说服（对外让步，一定有另一方），`put off` 只是推迟、事情还要做。`carry on` 是「继续、不停」，`carry out` 是「执行并做完」，只差一个介词却一个管过程一个管结果；`carry on` 还带一点「虽然难但还是撑着」的意味 |
| 产出与出现 | `bring out` `come across` | `bring out` 是主动把东西拿出来给人看（推出新品、出版新书、激发特质），`bring up` 是把话题提出来谈；`come across` 是偶然遇到、偶然发现，与主动的 `come up with`（想出、凑出）方向相反。中文「遇到」不区分偶然与刻意，要靠语境判断 |
| 建立与承受 | `set up` `put up with` | `set` 是把一个参数调到指定值（set the alarm for six），`set up` 是把整套东西装好建起来；`put up with` 是「忍受」，后面接名词或动名词（put up with waiting），不接不定式。两个都有 up，但 `set up` 的宾语是被建的东西，`put up with` 的 with 后面是要忍的事 |
| 成长与查找 | `grow up` `look up` `be used to` | `grow up` 是不及物、主语是长大的孩子，`bring up` 是及物、主语是养育孩子的父母，中文「我是在北京长大的」用 grow up。中文一个「查」在英文分三种：look for（在找，没找到）、look up（查已有记录，查出结果）、come across（偶然碰到）。`used to do`（过去常做）、`be used to doing`（现在习惯了）、`be used to do`（被用来做）三组同形异义，靠「有没有 be + to 后接原形还是 -ing」两道题全分开 |

扩展集（`tools/batch16.json`）补「高频辨析缺口层」。前十五批补完了实词主干、功能词与短语动词，按 `coverage` 的「缺得最多优先」排序，整库仍有一批高频基础词被 `contrast` 反复引用却查不到：`a little`（3 处）、`a lot of`（3 处）、`look for`（3 处）、`a few`（2 处）、`look`（2 处）、`speak`（2 处）、`barely`（2 处）、`just`（2 处）、`perhaps`（2 处）。九个词全部是 2-3 处缺口的节点，且各自带一整族易混词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 数量表达 | `a little` `a lot of` `a few` | `a little`（有一点，不可数）与 `little`（几乎没有）只差一个冠词；`a few`（有几个，可数复数）与 `few`（几乎没有）同理。中文「一点/几乎没有」靠语气，英文靠冠词；`a lot of` 可数不可数通吃，`many` 只管可数复数、`much` 只管不可数且多用于否定疑问 |
| 看与找 | `look for` `look` | 中文一个「找」在英文分四种：look for（在找，没找到）、look up（查已知答案的记录）、look into（调查未解疑点）、come across（偶然碰到）。`look` 是不及物地把目光投向（看画用 look at），`see` 是及物看见结果，`watch` 是盯住会动的东西（看电视用 watch）；look 作系动词又表示「看起来」（look tired） |
| 说话与传达 | `speak` | 中文「说」覆盖三种情况：speak 管动作和能力（speak English），say 管内容、必须接宾语（say something），tell 管传达对象、接双宾语（tell me a story）。speak 在正式场合又是「发言、演讲」（speak at the conference） |
| 程度与推测 | `barely` `just` `perhaps` | `barely` / `hardly` 自带否定「几乎不」，不能再加 not；`almost` 是肯定的「几乎」，方向相反。`just` 同时管「刚刚」（与 already 区分）和「仅仅」（等于 only，与 barely enough「勉强够」区分）。`perhaps` / `maybe` / `probably` 排成把握程度递增的一条线，语体从正式到口语 |

扩展集（`tools/batch17.json`）补「抽象名词与因果辨析缺口层」。前十六批按「缺得最多优先」补完了基础实词、功能词、短语动词与高频辨析词，整库剩余缺口最集中的一层是抽象名词与因果动词：`broken`（3 处）、`find` / `investigate` / `approach` / `theory` / `cause` / `impact` / `principle` / `trend`（各 2 处）。九个词全部已被现有词条在 `contrast` 里引用却查不到：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 状态与结果 | `broken` `find` | `broken` 是 break 的过去分词作形容词「坏了的」，可修饰名词；`broke` 只表示没钱、只能跟在 be/go 后。`find` 是找到的结果，`look for` 是找的过程；find sb doing 是中性「发现」，catch sb doing 强调当场抓个正着 |
| 方式与研究 | `investigate` `approach` `theory` | investigate 正式追查已发生的事（案件、事故），research 系统研究未知领域，look into 是口语的「查一下」；investigate 及物、不加 into。approach 是「着手方式」，语气轻于 methodology、paradigm。hypothesis → theory → paradigm 排成分量阶梯：theory 是证据支持的解释体系，paradigm 是共同体共识 |
| 因果与影响 | `cause` `impact` | cause 直接接结果（cause an accident），lead to 是一步步引到；cause 不能写 *cause to an accident*。impact 作名词是冲击式影响、语气重，作动词直接接宾语且是商业套话，正式写作用 affect；「一点影响」用 a slight effect、「巨大冲击」才用 a big impact |
| 规则与走向 | `principle` `trend` | principle（-ple）只有名词「原则、原理」，principal（-pal）才是「主要的/校长/本金」；金融文本写错会被要求重写。trend 用于群体数据已成形的走向，tendency 用于个人习惯或未成定局的苗头；*my trend to interrupt* 不成立 |


扩展集（`tools/batch18.json`）补「范围、方式与制度缺口层」。前十七批按缺得最多优先补完了实词主干、功能词、短语动词、高频辨析词与抽象名词，整库剩余最高缺口降到 2（共 11 个词）。本批选其中九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 范围与容纳 | `about` `apart from` `contain` | about + 数字可多可少（about 200），nearly 只表略少于；about 与 on 都表「关于」，学术标题用 on。apart from 横跨 except（减）与 besides（加）两义，想说清楚就换 besides / except。contain 是容器装内容物，include 是清单列条目，hold 是容量上限 |
| 方式与模式 | `method` `pattern` | method 是可数可列举的具体步骤，approach 是抽象思路，methodology 是设计原则体系；论文 methods 列做法、methodology 论证合理性。pattern 是重复规律（不一定有方向），trend 是有方向的变化，paradigm 是带评价的标准样板 |
| 情感与传达 | `be sorry` | be sorry about sth 可为别人的遭遇难过（I'm sorry to hear that），regret doing 只指后悔自己做过的事；be sorry to hear 是收到坏消息的反应，regret to inform 是主动递出坏消息，位置正好相反 |
| 社会与制度 | `advertising` `education` `raise` | advertising 付费卖商品，advocacy 靠道义改观念，propaganda 灌输信仰不卖货。education 是求学年限，literacy 是读写能力——long education 仍可能 low literacy。raise 及物（raise a question / raise children），arise 不及物；养育义美式 raise them 不拆、英式 bring them up 夹代词 |


扩展集（`tools/batch19.json`）补「形态与认知缺口层」。前十八批按缺得最多优先补完了实词主干、功能词、短语动词、高频辨析词、抽象名词与范围方式制度词，整库剩余最高缺口降到 1（共 2 个词）。本批选这两个加七个方向连贯的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 形态与词性 | `advise` `advocate` `will` | advice（-ce，不可数，读 /s/）与 advise（-se，动词，读 /z/）；advocate 动词直接接宾语不加 for，名词才是 an advocate of/for。will 表真会发生，would 表想像中的会；Will you 直接请求有命令味，Would you 才客气 |
| 空间与陈设 | `fixture` `bookcase` `aisle` | fixture 焊在墙上搬不走（furniture 可移动），fixtures and fittings 专指固定件；bookcase 是整件家具，shelf 只是一层板；aisle 两侧是座位货架（飞机上说 aisle seat），corridor 两侧是房间 |
| 认知与论证 | `assumption` `awareness` | assumption 默认接受不检验、错了论证就塌，hypothesis 摆出来等检验；awareness 是一般察觉知悉，insight 在医学心理语境特指承认自己有病、搭配 into |
| 责任与归属 | `accountable` | accountable to sb for sth（向谁、为什么），*accountable of / on* 都错；比 responsible 更强调向权威解释并接受后果，常搭配 held accountable |


扩展集（`tools/batch20.json`）补「通道、认知证据与语法搭配缺口层」。前十九批按缺得最多优先补完了实词主干、功能词、短语动词、高频辨析词、抽象名词、范围方式制度词与形态认知词，整库剩余最高缺口降到 1（passage）。本批选这九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 空间与通道 | `passage` `hallway` `inside` | passage 最泛（通路或文段），aisle 只管座位货架之间，corridor 是楼内长廊，hallway 是家里口语门厅；inside 是物理内部，within 是抽象不越界（within budget 不说 inside budget） |
| 认知与证据 | `evident` `anecdotal` `intuition` `consciousness` | evidence 名词 / evident 形容词（-ence / -ent）；anecdotal 零散见闻 vs empirical 系统测量；intuition 直觉（对错未知）vs insight 洞察；consciousness 清醒状态或整体观念 vs awareness 知道具体事 |
| 语法与搭配 | `because of` `instead of` | because 接从句，because of 接名词短语；without doing 是没做，instead of doing 是用另一件事替代——中文「因为」「没」口语里轻，英文靠后面成分和介词切开 |


扩展集（`tools/batch21.json`）补「抽象名词、词形词性与让步功能词缺口层」。前二十批按缺得最多优先补完了实词主干、功能词、短语动词、高频辨析词、抽象名词、范围方式制度词、形态认知词与通道证据搭配词，整库剩余缺口全部降到 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 证据与责任名词 | `premise` `liability` `proof` | premise 写明的前提 vs assumption 默认条件；liability 法律赔偿 vs accountability 治理问责；proof 足以定论且可数 vs evidence 可累积材料且不可数 |
| 词形与词性 | `effective` `suggest` `responsible` | effective 形容词对 effect 名词（come into effect 不说 *come into effective*）；suggest 语气轻不能接 sb to do（advise 可以）；responsible 泛指职责、accountable 才强调向权威交代 |
| 让步与条件功能词 | `in spite of` `regardless of` `though` | in spite of / despite 承认障碍且克服了，regardless of 把因素整个划掉不管；though 口语还能站句尾，although 不能 |


扩展集（`tools/batch22.json`）补「责任证明词、词形词性与身心状态缺口层」。前二十一批按缺得最多优先补完了实词主干、功能词、短语动词、高频辨析词、抽象名词、范围方式制度词、形态认知词、通道证据搭配词与让步功能词，整库剩余最高缺口为 2（`responsibility` 与 `testimony`）。本批选这两个加七个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 责任与证明 | `responsibility` `testimony` `conclusion` | responsibility 是「这事归我管」（可有责无权），accountability 是「要向人交代」，liability 是法律赔偿；testimony 是证人当庭说的话（give evidence 才是作证动作），evidence 是材料，proof 是定论；conclusion 是推理终点，premise 是起点 |
| 词形与词性 | `liable` `recommend` `obvious` | liable 法律赔偿或易于（liable for / liable to）vs responsible 泛指职责；recommend 带正面背书（recommend sb to do）vs suggest 只提出供考虑；obvious 一眼看出 vs evident 从证据推出 |
| 身心状态 | `happiness` `health` `welfare` | happiness 是情绪感受，health 是身体有无疾病，wellbeing 是综合状态（睡眠、压力、关系），welfare 是政府福利制度（welfare payments）——中文「幸福/健康/福利」都轻，英文按场景切开 |


扩展集（`tools/batch23.json`）补「证据链因果词、词形搭配与身心关系缺口层」。前二十二批按缺得最多优先补完了实词主干、功能词、短语动词、高频辨析词、抽象名词、范围方式制度词、形态认知词、通道证据搭配词、让步功能词与责任证明身心词，整库剩余缺口全部降到 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 证据链与因果 | `apparent` `causation` `correlate` | apparent 只是第一眼像（可能并非如此）vs obvious 真的一眼明显；causation 是一个导致另一个，correlation 只说同变（冰淇淋与溺水例）；correlate 介词固定 with（*correlated to* 错） |
| 词形与搭配 | `compliment` `fitness` `likely` | compliment（-i- 赞美）vs complement（-e- 补足），两词都合法拼写检查不救；fitness 体能 vs health 有无病；likely 中性预测 vs liable to 易于遭坏事 |
| 情绪与关系 | `joy` `benefits` `influence` | joy 强烈短暂（jump for joy）vs happiness 持久平静 vs pleasure 感官享受；benefits 一项项补贴 vs welfare 整体制度；influence 渐进渗透 vs affect 直接物理作用 |


扩展集（`tools/batch24.json`）补「句间衔接与介词短语缺口层」。前二十三批按缺得最多优先补完了实词主干、功能词、短语动词、高频辨析词、抽象名词、范围方式制度词、形态认知词、通道证据搭配词、让步功能词、责任证明身心词与证据链因果词，整库无词被引用两次以上，剩余缺口全部为 1。本批选九个成体系的短语：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 结果与追加 | `as a result` `in addition to` `as well` | as a result 事实后果（位置灵活）vs therefore 推理结论（只放句首/分号后）vs consequently 更书面偏负面；in addition to 是加法（原来那项算在内）；as well 放句末、偏英式，与 too 不能叠用，与 also 位置不同 |
| 取舍与举例 | `rather than` `such as` `other than` | rather than 表偏好取舍 vs instead of 表已发生的替换；such as 书面举例（嵌入名词短语、不加冒号）vs like 口语 vs for example 引整句；other than 是减法排除（= except），与 more than 无关 |
| 条件与比拟 | `if not` `in case of` `as if` | if not 接从句或短语皆可，unless 只能接从句；in case of 介词短语接名词，in case 连词接从句（*in case of it rains* 错）；as if 接从句，like 接名词 |


扩展集（`tools/batch25.json`）补「优势与原因、言说要求与时间副词缺口层」。前二十四批按缺得最多优先补完后，整库仍有四个词被引用两次：`advantage` / `also` / `reason` / `strength`。本批以它们为锚，再补五个同族词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 优势与原因 | `advantage` `reason` `strength` | advantage 条件上的占优（量不出来）vs lead 比分领先（a lead of two points）vs benefits 具体福利；reason 解释行为动机（the reason for leaving）vs cause 客观起因（the cause of the fire）vs causation 事件间可验证的导致关系；strength 单一扛力指标 vs fitness 整体体能 vs resilience 压后回弹 |
| 言说与要求 | `claim` `demand` `ask` | claim 中性声称可能被质疑的事实 vs insist 顶着怀疑反复说 vs state 正式中性陈述；demand 强硬要求、直接接名词或 that 从句（*demand on doing* 错）vs ask 客气请求、留拒绝空间 vs tell 吩咐、无选择余地 |
| 时间与并列副词 | `afterwards` `currently` `also` | afterwards 纯副词紧贴前文事件、不接宾语（*afterwards dinner* 错）vs later 以某时间点算起 vs after 介词/连词必须带宾语；currently 表时间（回答「什么时候」）vs actually 表预期落差（「其实」）；also 平静补充、站句中 vs as well/too 站句末 vs even 必须带惊讶 |


扩展集（`tools/batch26.json`）补「时间参照、确定与可能、能力与价值缺口层」。前二十五批后整库只剩两个词被引用两次：`later`（after / afterwards 引用）与 `now`（currently / then 引用）。本批以它们为锚，再补七个同族词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 时间参照 | `later` `now` `soon` | later 以某时间点算起（two months later）vs after 介词必须带参照词 vs afterwards 紧贴前文事件 vs soon 只说时间短；now 说话当下、口语 vs then 上文另一时点 vs currently 正式书面版 |
| 确定与可能 | `sure` `certain` `apparently` | sure 口语确信（I am sure）vs certain 正式、可用于 It is certain that；certain + 单数（a certain man）暗示知道却不点名 vs some 真不知道；apparently 不担保真实性（据说）vs obviously 担保（明摆着） |
| 能力与价值 | `afford` `cheap` `apiece` | afford 单项开支的承受力（can't afford）vs broke 整体没钱的财务状况；cheap 只描述价格低 vs bargain 买到值的评价；apiece 单价、书面、强调每人一份 vs each 口语单价 |


扩展集（`tools/batch27.json`）补「空间与位置、程度与限定、认知与传达缺口层」。前二十六批后整库剩余缺口全部为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 空间与位置 | `above` `in front of` `opposite` | above 只表高度、不接触不越过（above the clouds）vs over 越过/覆盖 vs on 接触表面；in front of 表空间前面 vs before 表时间之前；opposite 直接接名词 vs across from 需带 from |
| 程度与限定 | `completely` `exactly` `essentially` | completely 只配绝对形容词（completely exhausted）vs quite 配可分级形容词只是「相当」；exactly 分毫不差 vs almost 差一点（二者互斥）；essentially 谈本质 vs basically 概括 vs generally 通常 |
| 认知与传达 | `guess` `idea` `inform` | guess 随口猜、不验证 vs hypothesis 可查证的假设；idea 点子 vs insight 洞见；inform 动词（inform sb of sth）vs information 名词，中文「通知」两用不可混 |


扩展集（`tools/batch28.json`）补「频率与概括、言语与关系、行为与应对缺口层」。前二十七批后整库只有 `generally` 一个双重缺口。本批以它为锚，再补八个同族词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 频率与概括 | `generally` `mostly` `alone` | generally 通常、可被反例推翻 vs essentially 本质 vs basically 概括要点；mostly 大部分、暗示例外 vs basically 抓要点；alone 独处的状态 vs only child 独生子女的身份 |
| 言语与关系 | `talk` `write` `trust` | talk 来回闲聊 vs speak 正式单向；write 主语必须是人，物作主语「写着」用 say；trust 直接接宾语 vs rely 必带 on |
| 行为与应对 | `attempt` `bear` `prevent` | attempt 书面试一次 vs try 口语试试看；bear 正式、常用于 can't bear vs put up with 口语长期容忍；prevent 事先防止 vs stop 当场拦下，二者都用 from doing |


扩展集（`tools/batch29.json`）补「性格与目标、物品与凭证、表达与感受缺口层」。前二十八批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 性格与目标 | `aspiring` `assertive` `attract` | aspiring 只作前置定语、身份未达成（an aspiring doctor）vs ambitious 可作表语说目标高；assertive 褒义敢表达 vs aggressive 攻击压人；attract 中性吸引 vs draw 书面、搭配 attention/criticism |
| 物品与凭证 | `bag` `bill` `bankrupt` | bag 可数单个包 vs luggage 不可数总称（two bags / two pieces of luggage）；bill 付款前索款单 vs receipt 付款后凭证；bankrupt 法院宣告的法律状态 vs broke 口语赔光 |
| 表达与感受 | `as though` `affected` `pay` | as though 与 as if 同义但更书面、后接从句；affected 主语是地区表「受影响的」、主语是人表「做作的」；pay + 钱 vs pay for + 东西，价格由 for 引出用 sell/buy |


扩展集（`tools/batch30.json`）补「到达与取得、借还与金融、偏好与情绪缺口层」。前二十九批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 到达与取得 | `reach` `fetch` `manage` | reach 到达的结果、直接接地点（reach the station）vs approach 接近的过程；fetch 去取再回来的完整来回 vs bring 只表朝这边带；manage 书面、职责与决策 vs run 口语、实际操持 |
| 借还与金融 | `owe` `rent` `interest` | owe 欠着的持续状态 vs borrow 借钱到手的动作（You owe me vs I borrow you 错）；rent 付钱租用、还同类物 vs borrow 免费借、还原件；interest 利息 vs principal 本金，配套概念不可混 |
| 偏好与情绪 | `prefer` `pleasure` `funny` | prefer A to B / prefer to do 或 -ing vs would rather 接原形并用 than；pleasure 持续的精神享受 vs joy 爆发式情绪；funny 引发笑声（也可表「奇怪」）vs interesting 只吸引注意 |


扩展集（`tools/batch31.json`）补「知识与判断、转述与假装、坚持与推迟缺口层」。前三十批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 知识与判断 | `knowledge` `literate` `illiteracy` | knowledge 知道多少、可零散 vs literacy 够不够用能判断；literate 形容词修饰人（a literate population）vs literacy 名词；illiteracy 群体统计名词 vs illiterate 形容个人（He is illiterate） |
| 转述与假装 | `mention` `quote` `pretend` | mention 顺口带过 vs bring up 特意提出等回应；quote 逐字引用并标出处 vs borrow 吸收外来成分不注出处；pretend 日常假装、接 to do vs affect 书面贬义、直接接名词 |
| 坚持与推迟 | `persist` `postpone` `quit` | persist in doing 自己不停 vs insist on doing 要求别人；postpone 正式、宾语不拆开 vs put off 口语、代词夹中间（put it off）；quit 彻底不干（辞职、戒烟）、过去式同形 vs stop 只是不再继续 |


扩展集（`tools/batch32.json`）补「花费与收入、感知与理解、评价与性格缺口层」。前三十一批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 花费与收入 | `spend` `sell` `income` | spend 人作主语 + on / -ing vs take 用 it 作形式主语 vs cost 以物作主语；sell 动词（This shop sells）vs sale 名词；income 按期间净额 vs receipts 当天现金流 |
| 感知与理解 | `seem` `understand` `instinct` | seem 可基于间接信息 vs look 靠视觉所见；understand 内容理解 vs catch 听清声音（I didn't catch your name）；instinct 天生本能（by instinct）vs intuition 经验积累的判断 |
| 评价与性格 | `fair` `greedy` `optimistic` | fair 形容词（a fair decision）vs fairly 副词（decided fairly）；greedy 贬义、贪财不知足 vs ambitious 中性或褒义、求成就；optimistic 对结果的判断 vs ambitious 目标高低（too ambitious 不是 too optimistic） |


扩展集（`tools/batch33.json`）补「约束与边界、数据与凭据、看法与效能缺口层」。前三十二批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 约束与边界 | `restraint` `restriction` `limitation` | restraint 主动克制（show restraint）vs restraint 被动受限的 constraint；restriction 人为禁令（put a restriction on）vs constraint 客观条件；limitation 自承不足（limitations of the study）vs constraint 外部制约 |
| 数据与凭据 | `data` `revenue` `invoice` | data 原始数据（the data show；informations 不存在）vs information 整理后的事实；revenue 会计口径营业收入 vs sales 销售额（恒用复数）；invoice 付款前索款单 vs receipt 付款后凭证 |
| 看法与效能 | `opinion` `view` `efficient` | opinion 随意看法（in my opinion）vs insight 有深度的洞察；view 中性视角（point of view）vs insight 褒义夸人；efficient 投入产出比（省一半电）vs effective 达到预期效果 |


扩展集（`tools/batch34.json`）补「动作与方向、变化与状态、言语与态度缺口层」。前三十三批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 动作与方向 | `pull` `chase` `withdraw` | pull 通用拉 vs draw 平稳拉窗帘 vs drag 拖重物；chase 及物追上抓住 vs run after 只是跟着跑；withdraw 美式取钱 vs draw on 动用存款，介词换义变 |
| 变化与状态 | `rise` `happen` `stagnant` | rise 主语可具体（太阳、价格）vs arise 只用于抽象出现；happen 中性问进展 vs go on 口语带质问；stagnant 带贬义停滞（死水、经济停滞）vs stationary 中性没变 |
| 言语与态度 | `praise` `condemn` `publicity` | praise 正式公开表扬 vs compliment 私人客套话；condemn 正式公开谴责 vs damn 只活在 damning evidence 搭配；publicity 中性让人知道 vs propaganda 贬义操纵立场 |


扩展集（`tools/batch35.json`）补「方法与实施、对抗与让步、持续与惯力缺口层」。前三十四批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 方法与实施 | `conduct` `employ` `guide` | conduct 学术语域（research / survey / interview）vs carry out 宽宾语（命令、修桥）；employ 宾语是人 vs staff 宾语是场所；guide 带路兼讲解 vs lead 只走在前头 |
| 对抗与让步 | `hostile` `violate` `surrender` | hostile 立场对抗（hostile takeover）vs aggressive 行为方式；violate 法律语域（the law / rights / treaty）vs break 日常规则承诺；surrender 军事投降 vs give in 日常让步 |
| 持续与惯力 | `endurance` `steady` `inertia` | endurance 时间跨度（马拉松）vs resilience 恢复速度（灾后重建）；steady 匀速仍在涨 vs stationary 完全不动；inertia 该变而不变 vs momentum 带势往前 |


扩展集（`tools/batch36.json`）补「阻止与执行、协商与传播、器物与空间缺口层」。前三十五批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 阻止与执行 | `deter` `enforce` `control` | deter 用威慑吓退（from doing）vs put off 只让人没兴致；enforce 宾语是规则（the law / a ban）vs police 宾语是区域（the area）；control 是主动掌控 vs constraint 是外部限制（under control / under constraints） |
| 协商与传播 | `negotiate` `propagate` `promotion` | negotiate 正式谈合同条约 vs bargain 只围绕价钱且常不带宾语；propagate 中性动词 vs propaganda 贬义名词；promotion 为自家商品造势 vs advocacy 为他人主张争取 |
| 器物与空间 | `device` `facilities` `entryway` | device 可数（three devices）vs equipment 不可数（无 equipments）；facilities 成套可数配备 vs street furniture 不可数集合名词；entryway 进门落脚小块 vs hallway 延伸过道 |


扩展集（`tools/batch37.json`）补「篇章与模型、主张与陈述、倾向与个性缺口层」。前三十六批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 篇章与模型 | `paragraph` `series` `model` | paragraph 排版切分的段落 vs passage 内容上的一段文字可跨段；a set of tools 配套一套 vs a series of accidents 接连一串；model 能算的简化表示 vs paradigm 背后假设框架 |
| 主张与陈述 | `champion` `defence` `state` | champion 实际捍卫 vs advocate 主要说服舆论；defence 法庭上具体案件辩护 vs advocacy 庭外为群体争取；state 中性正式陈述事实 vs claim 暗示待证 |
| 倾向与个性 | `habit` `inclination` `individuality` | habit 已定型可好可坏的习惯 vs tendency 不自觉略带贬义的模式；inclination 此刻意愿 vs tendency 长期模式；individuality 独特特质 vs individualism 个人优先立场 |


扩展集（`tools/batch38.json`）补「探究与意图、构成与互补、价值与立场缺口层」。前三十七批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 探究与意图 | `search` `solve` `intend` | search 找具体东西（for）vs research 系统调查（into / on）；solve 问题彻底解决 vs deal with 只是着手处理；intend 正式明确意图 vs mean to 带「本想但没做」遗憾 |
| 构成与互补 | `constitute` `link` `complementary` | 部分作主语用 constitute（Twelve lectures constitute the course）vs 整体作主语用 comprise；link 语气强暗示因果 vs correlate 中性共变；complementary 互补 vs complimentary 免费或称赞 |
| 价值与立场 | `collectivism` `independence` `selfishness` | collectivism 群体优先 vs individualism 个人优先，都是中性术语；independence 不依赖人的状态 vs individualism 个人优先信念；selfishness 损人利己的贬义词 |


扩展集（`tools/batch39.json`）补「显隐与保有、破坏与抓取、影响与器物缺口层」。前三十八批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 显隐与保有 | `clear` `keep` `secrecy` | clear 表述不含糊 vs apparent 只是看着像；keep 持续留存（keep the receipt）vs hold 此刻攥着；secrecy 有人想知道偏不让（in secrecy）vs privacy 本就该归我管 |
| 破坏与抓取 | `ruin` `grab` `sway` | ruin 不可挽回（ruined his reputation）vs screw up 还能补救；grab 猛地一把抓住的动作 vs get hold of 终于弄到手的结果；sway 当场说翻立场 vs influence 多年慢慢塑造 |
| 影响与器物 | `rack` `main` `suggestion` | rack 挂钩或格子（luggage rack）vs shelf 平托板；main reason 口语 vs principal 正式；suggestion 可数的一个点子（make a suggestion）vs advice 不可数整套判断 |


扩展集（`tools/batch40.json`）补「停与放、减与分、私与独缺口层」。前三十九批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 停与放 | `pause` `rest` `shelve` | pause 主动按住还在走的进程（pause the video）vs break 两段活动之间自然插入的中场；rest 停下来恢复体力（术后静养）vs break 短暂中断；shelve 无限期不推进 vs postpone 必须带新时间、cancel 彻底作废 |
| 减与分 | `reduce` `distribute` `off` | reduce 宾语是被调低的量（reduce costs by 20%）vs 价格自己跌用不及物 fall；distribute 按份发到每人手上 vs divide 只是切开、deal 多指发牌；30% off 副词短语 vs a 30% discount 名词短语，且中文报剩（打七折）英文报减（30% off）方向相反 |
| 私与独 | `private` `personal` `solitude` | private 与公共隔开（in private，不是 in privacy）vs personal 只表归属（personal opinion）；personal 不评价证据 vs anecdotal 特指拿个人见闻当证据；solitude 主动选择可享受的独处 vs loneliness 带难受、privacy 是被保护的边界 |


扩展集（`tools/batch41.json`）补「损伤与强度、整体与人员、可能与依据缺口层」。前四十批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 损伤与强度 | `damage` `violent` `hard` | damage 受损但仍可用且不可数（复数 damages 专指赔偿金）vs break 断成几块、ruin 不可挽回；violent 有实际的力与伤害 vs aggressive 只是态度凶；hard 的副词就是原形 vs hardly 是「几乎不」，意思相反 |
| 整体与人员 | `whole` `employee` `personnel` | whole 只接单数可数、位置在冠词后（the whole book）vs all 位置在冠词前；employee 可数指一个人（200 employees）vs staff 不可数集合、不能跟数字；personnel 语域正式偏管理口径（the personnel department） |
| 可能与依据 | `possible` `theoretical` `experiential` | possible 把握低且能接 it is possible for sb to do vs likely 把握更高、不能这样用 for；theoretical 由原理推出（theoretical framework）vs empirical 由测量得来；experiential 指通过做来学（experiential learning）vs empirical 指证据来源、experienced 指熟练 |


扩展集（`tools/batch42.json`）补「行李与器物、处理与举例、制度与关系缺口层」。前四十一批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 行李与器物 | `baggage` `suitcase` `clock` | baggage 不可数总称且美式常用、另有 emotional baggage 引申义 vs luggage；suitcase 可数指单只箱子（pack a suitcase）vs luggage 是全部行李；clock 挂墙或摆桌（the clock on the wall）vs watch 戴手腕 |
| 处理与举例 | `break down` `deal with` `for example` | break down 用于机器车辆故障 vs 单用 break 是碎裂；deal with 着手处理、问题未必消失 vs solve 问题已没了；for example 可独立成句、两侧逗号 vs such as 嵌在名词短语内 |
| 制度与关系 | `depend on` `in fact` `of course` | depend on 主语是结果时「取决于」、是需要支持一方时「依靠」；in fact 补更有分量的事实、偏书面 vs actually 口语常带纠错；of course 兼「理所当然」与「同意」、易被读成敷衍 vs obviously 强调证据明显 |


扩展集（`tools/batch43.json`）补「语气层级、依赖与因果、制度词汇缺口层」。前四十二批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 语气层级 | `clearly` `figuratively` `scarcely` | clearly 只陈述证据清楚、不预设同意 vs obviously 预设「你也该同意」；figuratively 按比喻 vs literally 按字面；scarcely ... when 与 hardly ... when 同构但更正式，than 只配 no sooner |
| 依赖与因果 | `rely on` `count on` `due to` | rely on 是信得过、能托付 vs depend on 只是离不了还兼「取决于」；count on 口语、算进计划 vs rely on 书面、信得过；due to 正式常作表语 vs because of 作状语、because 接从句 |
| 制度词汇 | `requirement` `relationship` `transparency` | requirement 是清单上必须做到的一条 vs constraint 是解必须落在其中的边界；relationship 是一切连接总称 vs correlation 专指统计同变；transparency 让人看得见 vs accountability 追到具体的人 |


扩展集（`tools/batch44.json`）补「拼写与书写、短语边界、语篇与语用缺口层」。前四十三批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 拼写与书写 | `owing to` `stationery` `well-being` | owing to 多作状语放句首 vs due to 常作表语；stationery（文具，-ery）vs stationary（静止的，-ary）；well-being 英式常见拼法 vs wellbeing 合写，同篇要统一 |
| 短语边界 | `personal space` `come up` `give in to` | personal space 是身体距离 vs privacy 是信息边界；come up 不及物「自己出现」vs come up with「想出」；give in to 的 to 引出让步对象 vs give up 无对手 |
| 语篇与语用 | `openness` `furthermore` `never mind` | openness 是愿意听的敞开态度 vs transparency 是制度可查；furthermore 书面推进论证 vs besides 口语补充；Never mind 温和接受道歉 vs Forget it 可能带不耐 |


扩展集（`tools/batch45.json`）补「运动与竞速、词性转换、认知与相遇缺口层」。前四十四批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 运动与竞速 | `jog` `walk` `race` | jog 慢跑锻炼、run 中性跑、sprint 全力冲刺；walk 总有一只脚着地 vs stroll 悠闲逛；race 有对手和名次 vs a run 只是跑一趟 |
| 词性转换 | `loan` `receive` `equip` | loan 美式金融贷出 vs lend 日常借出、borrow 借入；receive 客观收到 vs accept 主观接受；equip 动词 vs equipment 不可数名词 |
| 认知与相遇 | `know` `meet` `hear` | know 早已掌握的状态 vs learn 获得过程；meet 初次见面或碰头 vs see 交往义常用进行时；hear 声音进耳朵 vs listen 主动去听 |


扩展集（`tools/batch46.json`）补「接受与获得、听说与学习、适合与速度缺口层」。前四十五批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 接受与获得 | `accept` `recipe` `furnish` | accept 主观收下 vs receive 客观收到；recipe 菜谱（p 发音）vs receipt 收据（p 不发音）；furnish 摆家具 vs equip 配设备 |
| 听说与学习 | `listen` `learn` `think` | listen 主动听且加 to vs hear 无意听见；learn 获得过程 vs know 掌握状态、study 不保结果；think 认为 / think of 想到 vs come up with 拿出方案 |
| 适合与速度 | `suit` `speed` `stroll` | suit 适合人、不加 to vs fit 只讲尺寸；speed 速率数值 vs momentum 含质量方向；stroll 悠闲不能加 fast vs walk 中性可赶路 |


扩展集（`tools/batch47.json`）补「认知与了解、交往与制度、搭配边界缺口层」。前四十六批后整库所有缺口均为 1。本批选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 认知与了解 | `study` `interested` `overhear` | study 是花时间钻研的过程、不保结果 vs learn 是学会的结果；interested 说人（be interested in）vs interesting 说事；overhear 无意听到别人的话 vs listen to 主动听、eavesdrop 刻意偷听 |
| 交往与制度 | `admit` `provide` `competition` | admit 不情愿地承认事实，另一义是准许进入（be admitted to hospital）；provide sb with sth / provide sth for sb 两个视角 vs supply 批量供货、offer 主动提出；competition 既是一场比赛（enter a competition）也是抢同一块市场 vs contest 有评委、rivalry 长期敌对 |
| 搭配边界 | `get used to` `come up to` `fit` | get used to doing 是正在变习惯 vs be used to doing 已习惯、used to do 过去常做；come up to 走近或达到标准 vs come up with 想出、come up 问题出现；fit 尺寸形状合身 vs suit 颜色款式适合、match 两件相配 |


扩展集（`tools/batch48.json`）补「相配与竞赛、速度与动作、承认与判断缺口层」。前四十七批后整库所有缺口均为 1。本批按「被引用却查不到」的次数排序，选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 相配与竞赛 | `match` `contest` `sprint` | match 是两件并列的东西彼此相配（领带配衬衫），另一义是一场球赛 vs fit 单件吻合、suit 适合人；contest 有规则有评委打分（演讲、烘焙）vs competition 最泛还能指市场争夺、race 只比谁快；sprint 只是比赛里那一段全速冲刺，the final sprint decided the race 主宾不能对调 |
| 速度与动作 | `pace` `wander` `tie` | pace 是可控的步速节奏（set the pace）vs speed 是客观数值；动词 pace 是焦躁踱步 vs walk 中性步行；wander 漫无目的、会走岔（wander off）vs stroll 路线明确的悠闲散步；tie 三义：打平 / 用绳拴住 / 领带与平局，draw 只在平局义上同义 |
| 承认与判断 | `confess` `deny` `acknowledge` | acknowledge 最中性、可指确认收到与公开致谢 vs admit 常带不情愿 vs confess 专认自己的错事、语气最重；deny 是整条线的反方向（否认事实、拒绝给予），后接动名词不加 to |


## 二、评分 rubric（1–5 分，5 项）

| 维度 | 5 分 | 3 分 | 1 分 |
|---|---|---|---|
| 准确性 | 义项覆盖主要用法，无伪数据 | 漏次要义项 | 编造词源/频次 |
| 地道度 | 释义受控、例句自然、对译分等义/近义/无对应 | 个别直译腔 | 逐词直译 |
| 记忆效率 | 锚点确实省力，干扰项同为语义近邻 | 锚点可接受 | 锚点比死记更费力 |
| 一致性 | 与 schema、语域集合、义项排序完全一致 | 个别字段缺失 | 结构错乱 |
| 负荷控制 | L1 首屏 ≤7 块，分层清晰 | 首屏略挤 | 一屏塞满 |

**通过线**：5 项均 ≥4，且**准确性不得低于 4**。

## 三、三类一票否决

1. **循环释义**：`definition_en` 含被释词或其屈折/派生形式。
2. **假对等**：标「等义词」但中英不可互换。
3. **伪数据**：词源、语料频次、例句出处不可核对。

命中任一 → 该词条判不通过，无论其他维度多高。

## 四、自动化门槛

```bash
npm test                                  # 全绿
npm run validate                          # 0 error（data/entries + data/cardsets）
npm run sample                            # 验收集抽检：0 否决
node tools/sample.js --min-coverage 100   # 覆盖率不足直接失败
node tools/sample.js --list tools/batch2.json --min-coverage 100   # 扩展集同样卡 100%
node tools/sample.js --list tools/batch3.json --min-coverage 100   # 第三批同样卡 100%
node tools/sample.js --list tools/batch4.json --min-coverage 100   # 第四批同样卡 100%
node tools/sample.js --list tools/batch5.json --min-coverage 100   # 第五批同样卡 100%
node tools/sample.js --list tools/batch6.json --min-coverage 100   # 第六批同样卡 100%
node tools/sample.js --list tools/batch7.json --min-coverage 100   # 第七批同样卡 100%
node tools/sample.js --list tools/batch8.json --min-coverage 100   # 第八批同样卡 100%
node tools/sample.js --list tools/batch9.json --min-coverage 100   # 第九批同样卡 100%
node tools/sample.js --list tools/batch10.json --min-coverage 100  # 第十批同样卡 100%
node tools/sample.js --list tools/batch11.json --min-coverage 100  # 第十一批同样卡 100%
node tools/sample.js --list tools/batch12.json --min-coverage 100  # 第十二批同样卡 100%
node tools/sample.js --list tools/batch13.json --min-coverage 100  # 第十三批同样卡 100%
node tools/sample.js --list tools/batch14.json --min-coverage 100  # 第十四批同样卡 100%
node tools/sample.js --list tools/batch15.json --min-coverage 100  # 第十五批同样卡 100%
node tools/sample.js --list tools/batch16.json --min-coverage 100  # 第十六批同样卡 100%
node tools/sample.js --list tools/batch17.json --min-coverage 100  # 第十七批同样卡 100%
node tools/sample.js --list tools/batch18.json --min-coverage 100  # 第十八批同样卡 100%
node tools/sample.js --list tools/batch19.json --min-coverage 100  # 第十九批同样卡 100%
node tools/sample.js --list tools/batch20.json --min-coverage 100  # 第二十批同样卡 100%
node tools/sample.js --list tools/batch21.json --min-coverage 100  # 第二十一批同样卡 100%
node tools/sample.js --list tools/batch22.json --min-coverage 100  # 第二十二批同样卡 100%
node tools/sample.js --list tools/batch23.json --min-coverage 100  # 第二十三批同样卡 100%
node tools/sample.js --list tools/batch24.json --min-coverage 100  # 第二十四批同样卡 100%
node tools/sample.js --list tools/batch25.json --min-coverage 100  # 第二十五批同样卡 100%
node tools/sample.js --list tools/batch26.json --min-coverage 100  # 第二十六批同样卡 100%
node tools/sample.js --list tools/batch27.json --min-coverage 100  # 第二十七批同样卡 100%
node tools/sample.js --list tools/batch28.json --min-coverage 100  # 第二十八批同样卡 100%
node tools/sample.js --list tools/batch29.json --min-coverage 100  # 第二十九批同样卡 100%
node tools/sample.js --list tools/batch30.json --min-coverage 100  # 第三十批同样卡 100%
node tools/sample.js --list tools/batch31.json --min-coverage 100  # 第三十一批同样卡 100%
node tools/sample.js --list tools/batch32.json --min-coverage 100  # 第三十二批同样卡 100%
node tools/sample.js --list tools/batch33.json --min-coverage 100  # 第三十三批同样卡 100%
node tools/sample.js --list tools/batch34.json --min-coverage 100  # 第三十四批同样卡 100%
node tools/sample.js --list tools/batch35.json --min-coverage 100  # 第三十五批同样卡 100%
node tools/sample.js --list tools/batch36.json --min-coverage 100  # 第三十六批同样卡 100%
node tools/sample.js --list tools/batch37.json --min-coverage 100  # 第三十七批同样卡 100%
node tools/sample.js --list tools/batch38.json --min-coverage 100  # 第三十八批同样卡 100%
node tools/sample.js --list tools/batch39.json --min-coverage 100  # 第三十九批同样卡 100%
node tools/sample.js --list tools/batch40.json --min-coverage 100  # 第四十批同样卡 100%
node tools/sample.js --list tools/batch41.json --min-coverage 100  # 第四十一批同样卡 100%
node tools/sample.js --list tools/batch42.json --min-coverage 100  # 第四十二批同样卡 100%
node tools/sample.js --list tools/batch43.json --min-coverage 100  # 第四十三批同样卡 100%
node tools/sample.js --list tools/batch44.json --min-coverage 100  # 第四十四批同样卡 100%
node tools/sample.js --list tools/batch45.json --min-coverage 100  # 第四十五批同样卡 100%
node tools/sample.js --list tools/batch46.json --min-coverage 100  # 第四十六批同样卡 100%
node tools/sample.js --list tools/batch47.json --min-coverage 100  # 第四十七批同样卡 100%
node tools/sample.js --list tools/batch48.json --min-coverage 100  # 第四十八批同样卡 100%
扩展集（`tools/batch49.json`）补「否定、边界与条件、关联与判读、推力与动作缺口层」。前四十八批后整库所有缺口均为 1。本批按「被引用却查不到」的次数排序，选九个成体系的词：

| 维度 | 示例 | 考察点 |
|---|---|---|
| 否定、边界与条件 | `no` `out of` `whether` | no 是限定词直接修饰名词（no money），not 否定动词要挂助动词，none 是代词接 of；out of 强调由内到外（came out of the office），from 只标起点，还能表示用完与出于原因；whether 比 if 挑位置，句首主语从句、介词后、or not 前只能用 whether，whether ... or ... 还能作让步 |
| 关联与判读 | `relate` `signify` `noteworthy` | relate to 是宽泛关联或对人有共鸣，correlate with 才要求可测数据，relate a story 是讲述；signify 是正式、符号性的表示，日常问词义用 mean，mean to do 的意图义 signify 没有；noteworthy 是客观冷静的「值得记一笔」，interesting 一定带主观关注 |
| 推力与动作 | `force` `drive` `impetus` | force 是施加或撞击的那股力（the force of the blow），momentum 是运动物体带着的量、越滚越难拦；impetus 是启动的那一下外部推力（give an impetus to）；drive 是自己握方向盘，take 是搭乘（take a bus） |

node tools/sample.js --list tools/batch49.json --min-coverage 100  # 第四十九批同样卡 100%
```

- 新增词条必须 0 error；warning 需人工确认。
- 修改 `prompts/` 中任何硬约束 → 必须同步修改 `src/validate.js` 与对应测试。
- 这几条已写进 `.github/workflows/ci.yml`，push 到 `main` 与 PR 时自动跑。
  工作流里**没有 `npm install`**——项目零依赖，哪天需要装东西了，这一步会立刻暴露出来。

### 每批词表各自卡 100%

覆盖率门槛的价值来自「会失败」。`sample50.json` 的 50 个词写满之后，
`--min-coverage 100` 就永远通过，从此形同虚设——扩词只会让分母之外的数据变多，
检查却不会更严。

所以扩词的做法是**加一份词表**：先把这一批要写的词列进 `tools/batch2.json`，
再逐词写完。CI 对每份词表分别跑 100%，`tests/sample.test.js` 另有一条测试扫
`tools/*.json`，要求每份词表里的词都在 `data/entries/` 有对应文件。列了没写，
本地就红，不必等 CI。

第二批补的是**词类与句法**，前 50 词没有覆盖的部分：

| 维度 | 词 | 考察点 |
|---|---|---|
| 借还方向 | `borrow` `lend` `bring` `take` | 中文一个「借」/「带」不分方向，英文按主语与说话人位置分开 |
| 言说与感知 | `say` `tell` `see` `watch` | 双宾语分工（say/tell）、有意无意之分（see/watch/look） |
| 让步与条件 | `despite` `although` `unless` `whereas` | 介词 vs 连词、让步 vs 对比、`*despite of*` 与 `*although...but*` |

第三批补的是**量**与**时间**，这两块英文都强制区分，中文基本无标记：

| 维度 | 词 | 考察点 |
|---|---|---|
| 数量与可数性 | `few` `little` `many` `much` | 先判名词能否数清，再选词；`few`/`a few` 一个冠词改态度；`much` 只修饰比较级 |
| 程度与量级 | `enough` `too` `quite` `rather` | `big enough` 后置 vs `too big` 前置；`quite` 英式「还行」/ 美式「很好」；`rather` 带不满 |
| 时体与时间 | `already` `yet` `since` `ago` | 选词由句型决定（肯定 `already` / 否定疑问 `yet`）；`since` 接时间点、`ago` 接时间段，时态相反 |

第四批补的是**情态**与**条件**，前三批里没有一个情态动词、没有一个条件连词。
这两块中文用词汇手段表达（能/必须/应该/如果），英文用语法手段（情态动词 + 时态 +
否定式），形态一变意思就反：

| 维度 | 词 | 考察点 |
|---|---|---|
| 情态与义务 | `must` `have to` `should` `ought to` | `mustn't` 是禁止、`don't have to` 才是不必；must 的必要来自说话人、have to 来自规定；`ought to` 的 to 不可省 |
| 推测与确定 | `may` `might` `maybe` `probably` | 推测阶梯 must > should > probably > may > might；`maybe` 是副词，与 `may be` 两回事；`probably` 位置在助动词后、实义动词前 |
| 条件与后果 | `if` `in case` `as long as` `otherwise` | `if` 主将从现；`in case` 是「怕它发生先做准备」，动作先于从句；`as long as` 的条件须持续成立；`otherwise` 已含否定，后面不能再加 not |

第五批补的是**语篇衔接**。前四批处理的全是「句内」问题——义项、方向、量、情态，
而中文写英文时最外显的毛病不在选词，在句子之间：中文一个「所以/而且/其实」覆盖多种
逻辑关系，英文按语法功能切成不同的词，且位置与标点是硬规则：

| 维度 | 词 | 考察点 |
|---|---|---|
| 转折与递进 | `however` `moreover` `besides` `nevertheless` | 这批四个都是**副词不是连词**，不能直接连分句（`*However the plan is cheap, it takes months*`）；`besides` 是「加」、`except` 是「减」，中文「除了」一个词管两边；`nevertheless` 额外要求前句已让步 |
| 因果与推论 | `therefore` `thus` `hence` `consequently` | 槽位差：`therefore` 接完整句、`thus` 接分词、`hence` 接名词短语；`therefore` 是推论（中性）、`consequently` 是后果（多负面）；`thus far` 是「至今」不是「因此远」 |
| 话语标记 | `actually` `literally` `basically` `obviously` | 功能而非词义：`actually` 纠正预期（≠「目前」）、`literally` 关掉比喻、`basically` 抓要点（≠比例）、`obviously` 预设对方该同意（对上级用会居高临下） |

第六批补的是**空间与方位介词**。前五批一个真介词都没有，而这恰好是中文母语者最薄
的一环：中文的「穿过」同时对应 `through`（内部容积）、`across`（平面两侧）、
`over`（上方越过），三者选错不影响语法、只影响画面；「在……之间」也不分对象能不能
逐个分辨，而英文正是在这一点上切开 `between` / `among`：

| 维度 | 词 | 考察点 |
|---|---|---|
| 穿越与路径 | `through` `across` `over` | 路径的几何差别：`through` 进内部再出来、`across` 贴着平面横过、`over` 腾空越过；`over` 的名量义（`over 200`）与 `above` 的分工 |
| 位置与范围 | `between` `among` `within` | `between` 要求对象可逐个分辨（四个各自独立的人也用它）、`among` 是「混在一团里」；`within` 是「不越界」，`in three days` 会被读成「三天后」而 `within three days` 才是承诺上限 |
| 方向与端点 | `into` `onto` `towards` | `in`/`on` 是照片（静态）、`into`/`onto` 是视频（位移）；`towards` 只给方向不担保到达，`to` 通常意味着走到了 |

第七批补的是**补语模式**。前六批都在解决「选哪个词」，这一批处理的是「同一个词后面接 to do 还是 doing」——
两种写法都合语法，意思却相反或差很远，而且中文完全没有对应的形态标记：

| 维度 | 词 | 考察点 |
|---|---|---|
| 补语时间线 | `remember` `forget` `regret` `stop` `try` `go on` `mean` | 判断法只有一条：动作发生在谓语之前还是之后。之前用 doing（`remember locking` 记得锁过、`regret saying` 后悔说过），之后用 to do（`remember to lock` 记得要锁、`stop to rest` 停下来去歇）。`try doing`（试这个办法）/ `try to do`（使劲做）、`mean doing`（客观后果）/ `mean to do`（主观打算）同理 |
| 过去习惯 | `used to` `would` | `would` 只能接反复的动作（`would visit`），状态一律用 `used to`（`used to live` / `used to have`）；`be used to doing`（习惯于）与 `be used to do`（被用来）只差一个词，靠主语是人还是物分辨 |

第八批补的是**限定词**。前七批都在处理「选哪个词」，这一批的九个词卡在中文的盲区上——
中文的「都」「一些」「没有」既不分数目，也不分极性，而英文限定词必须同时交代这两点：

| 维度 | 词 | 考察点 |
|---|---|---|
| 逐一与整体 | `each` `every` `all` | 判定分三步：先看数目（两个 / 三个以上），再看视角（逐个 `each` / 整体 `every`），最后看位置与结构（`all` 在冠词之前、`every` 不能接 `of`）。`each of the students **was**` 对 `all of the students **were**`——同一批人，谓语单复数相反 |
| 两者与多者 | `both` `either` `neither` | 三个词都锁死在「两个」上：`*all of my parents*`、`*neither of the five*`、`*either of these five buses*` 全是数目错。`either...or` 二选一 / `neither...nor` 双否定 / `both...and` 两个都要，三者只差连接词，意思完全不同 |
| 极性与量 | `some` `any` `none` | 极性决定选词：肯定用 `some`、否定疑问用 `any`，但提议与请求（期待对方答 yes）问句也用 `some`（`Would you like some coffee?`）。`none` 是代词不能修饰名词（`*none students*`），`not...any more` 与 `none the wiser` 各是固定块 |

这一批的题库也跟着换了干扰项来源：不再取自同义项，而是取**同一个判定链上的邻位**——
`both` 的卡放 `all`（数目错），`some` 的卡放 `any`（极性错），`each of` 的卡放 `each`（结构错）。
错了就是某一步判错，可以命名，而不是「感觉不太对」。

第九批补的是**动词的固定介词**。前八批没有一个词考过「这个动词该跟哪个介词」——
中文的介词要么根本不存在（「由三部分构成」），要么一个「对/于/由」包办十几种关系，
而英文里介词是动词的一部分，记错是语法错、记混是意思错：

| 维度 | 词 | 考察点 |
|---|---|---|
| 因果与来源 | `result` `lead` `arise` | `result in`（导致）与 `result from`（源自）主宾正好互换；`lead to` 的 to 是介词，`lead to increasing costs` 不能写成 `*lead to increase costs*`；`arise` 是 `rise` 的亲戚，同样不及物无被动，「提出问题」必须换及物、规则变化的 `raise` |
| 组成与包含 | `consist` `comprise` `include` | 三条公式的语态正好互补：`consist of` 必须主动、`comprise` 及物不带 of、`be composed of` 必须被动。`*comprises of*` 与 `*is consisted of*` 是把两条公式焊在一起的结果，也是本组最高频的两个错。`include` 只列部分，写 `comprise` 就不能再暗示还有别的 |
| 依赖与坚持 | `depend` `rely` `insist` | `depend on` / `rely on` 只配 on（`*depend of*` 是母语干扰），差别在「离不了」与「信得过」；`insist on doing`（要求做，不能 `*insist to do*`）与 `insist that + 真实时态`（坚称事实）一个是虚拟语气、一个是陈述语气，中文「坚持」两个字看不出区别 |

这一批的干扰项只按**结构**造：`result in` 的卡放 `result from`，`comprise` 的卡放
`comprises of`，`insist on` 的卡放 `insist to`。错的时候错的是一整条搭配，不是一个词的语感。

第十批补的是**时间的形状**。此前整库已有十个词条在 `contrast` 里引用
`until` / `by` / `during` / `throughout` / `before` / `as soon as`，这些词却一个都没建档，
引用全是单向的——这批补齐，并把时间切成三种形状：

| 维度 | 词 | 考察点 |
|---|---|---|
| 边界与时长 | `until` `by` `for` | 中文一个「到」分成线与点：`until` 是一条持续到某点的线，必须配延续动词（`waited until`），`by` 是一个死线、不要求持续（`finish it by Friday`）；写成 `*finish it until Friday*` 的根因就是 finish 撑不起一条线。`for` 报长度、`since` 报起点，`*since five years*` 与 `*for 2019*` 两个方向都错 |
| 段内与贯穿 | `during` `throughout` `while` | `during` 只保证「期间发生过某事」，可以只是其中一小会儿；`throughout` 是「自始至终、一个角落都不漏」——`it rained twice during the night` 对 `it rained throughout the night`。空间同理：`across` 是横跨的路径，`throughout` 是铺满的每个部分。`during` 是介词接名词、`while` 是连词接从句，`*during I was out*` 把两者优点都丢了 |
| 顺序与即时 | `before` `after` `as soon as` | `before`/`after` 只排先后、中间可以隔很久，`as soon as` 额外带「就在那一刻、不耽搁」。四个时间连词共用「主将从现」：`I'll call you as soon as I **get** it`，`*as soon as I will get*` 是最高频的时态错。`before` 的参照点可任意移动（`two years before` 以过去某刻为界），`ago` 只以现在为参照且必须跟在时长后 |

### 语域必须落到「场合」，不只是标签

`register` 的固定集合里有 `俚`、`禁忌`、`古`，但标签本身不告诉学习者**什么时候能用**。
所以 `validateEntry` 加了一条：标了这三者之一的义项，`note` 必须出现场合线索
（正式/书面/口语/客户/媒体/避免……这类词），否则报 warning。

实测：`broke`「口语，几乎只作表语」、`damn`「正式场合、书面报告、对长辈或客户都不该用」、
`bloody`「美式英语几乎不用它当加强语」、`screw up`「对客户、上级或正式场合要换成 make a mistake」
——都过了；只写「语气很轻」这类无场合信息的 note 会被拦。`中性`/`术语` 不触发这条。

### 抽检脚本

`tools/sample.js` 是本文档第一、三、五节的执行器。它做两件事，用途不同：

1. **覆盖率**：词表按维度分组，报告哪块还是空白、下一个该写哪个词。
   库还小的时候这个比评分更有用——它直接告诉你缺口在哪。
2. **否决项**：已写词条逐条体检，命中一票否决即退出码 1。

```bash
node tools/sample.js                      # 人读
node tools/sample.js --json               # 机器可读，供 CI
node tools/sample.js --entries data/entries --min-coverage 100
```

一票否决的三类在代码里的判定（`tools/sample.js: vetoes`）：

| 类型 | 判定 |
|---|---|
| 循环释义 | `definition_en` 含词头或其同根词（`validate.js: detectCircular`） |
| 假对等 | `translation_type: "等义词"` 但 `note` 为空 |
| 伪数据 | `mnemonic.strategy: "词源理据"` 但 `meta.sources` 为空 |

注意**循环释义在 `validateEntry` 里只是 warning，在验收里是否决**。这是刻意的：
写作过程中它值得提示但不该阻断，入库验收时则必须为零。所以判定函数 `detectCircular`
两处共用，只是处置方式不同。

**rubric 评分（第二、三节）不自动化**。准确性、地道度这些要人读，
脚本只能保证结构性缺陷为零。`accuracy` 均分 ≥4.2 这类指标仍需人工抽检记录。

## 五、回归清单（每次改提示词后）

- [ ] 每份词表抽检，一票否决项为 0（`tools/sample50.json`、`tools/batch2.json`、`tools/batch3.json`、`tools/batch4.json`、`tools/batch5.json`、`tools/batch6.json`、`tools/batch7.json`、`tools/batch8.json`、`tools/batch9.json`、`tools/batch10.json`、`tools/batch11.json`、`tools/batch12.json`、`tools/batch13.json`、`tools/batch14.json`、`tools/batch15.json`、`tools/batch16.json`、`tools/batch17.json`、`tools/batch18.json`、`tools/batch19.json`、`tools/batch20.json`、`tools/batch21.json`、`tools/batch22.json`、`tools/batch23.json`、`tools/batch24.json`、`tools/batch25.json`、`tools/batch26.json`、`tools/batch27.json`、`tools/batch28.json`、`tools/batch29.json`、`tools/batch30.json`、`tools/batch31.json`、`tools/batch32.json`、`tools/batch33.json`、`tools/batch34.json`、`tools/batch35.json`、`tools/batch36.json`、`tools/batch37.json`、`tools/batch38.json`、`tools/batch39.json`、`tools/batch40.json`、`tools/batch41.json`、`tools/batch42.json`、`tools/batch43.json`、`tools/batch44.json`、`tools/batch45.json`、`tools/batch46.json`、`tools/batch47.json`、`tools/batch48.json`、`tools/batch49.json`）
- [ ] `accuracy` 均分 ≥4.2
- [ ] 干扰项抽检 30 个，语义近邻率 100%
- [ ] L1 信息块超标词条 = 0
- [ ] `srs_seed` 与 `difficulty` 推导偏离 warning = 0
- [ ] 近义组辨析双向对称：`validate` 无「辨析不对称」告警
- [ ] 多义词每个义项都有专属负迁移提示：无「没有专属的负迁移提示」告警
- [ ] 每份词表单独抽检 100%：验收集、`batch2.json`～`batch49.json` 全部通过

### 多义词的易错提示必须按义项分开

答案页只显示「当前训练义项」的那条 `l1_interference`（`src/ui.js: renderAnswer`）。
`contrast` 条目不标 `sense_id` 时只当兜底，会被该词所有义项共用。

这条规则一度只在代码里成立、数据上没落实：50 个词里有 19 个多义词的辨析
**一条 `sense_id` 都没标**，于是 63 张 recall 卡的答案页显示同一条不属于该义项的错误
——`break` 的 5 个义项（弄碎 / 抛锚 / 暂停 / 违反 / 休息）统一显示
「*My car broke on the motorway.*」。学生记下的是别人的错，提示从「有帮助」变成「误导」。

现在的判定（`validateEntry`）：

| 情形 | 处置 |
|---|---|
| 多义词、有负迁移条目、但一条都没标 `sense_id` | warning |
| 某义项没有专属条目，只能退回通用条目 | warning（并列出兜底用的是哪几条） |
| 单义词不标 | 不提示，没必要 |

拼写、屈折这类对**整个词**都成立的条目（`broke`/`broken`、`shelves`、`receipt` 拼写）
保持不标，它们做兜底是合理的——但顶不上某个义项自己的中文负迁移。
`tests/validate.test.js` 里有一条直接跑全库的测试，防止机制再次「写了但没数据」。

### 辨析矩阵必须成对完备

近义组是验收维度之一，所以组内辨析不能只写「主词 vs 其余」的星形结构。
4 个词要写 6 对，且每一对都写进**双方**的词条：

```
bargain↔deal   bargain↔discount   bargain↔sale
deal↔discount  deal↔sale          discount↔sale
```

星形结构的实际问题：学习者查 `sale` 时看不到它与 `deal` 的区别，而他很可能正是
因为在这两个词之间犹豫才去查的。查哪个词得到不同结论，词典就不专业。

```bash
node src/cli.js validate data/entries      # 跨词条检查在这里生效
```

对称性只要求**对方词条存在时**成立——否则写第一个词时无法通过，只能整组一起写。
缺失的一方给 warning 而非 error：不影响该词条自身可用，但必须清零后再算验收通过。
