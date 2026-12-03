# 编曲与曲式（`mcp__lmms__*`）

从写出基础素材，到发展成完整长度的曲子，以及 Beat/Bassline 的组织方式。适用于各种体裁：写的是原则和可选项，具体数值由素材、风格和目标时长决定。

## 1. 写基础素材

先定三件事，它们决定后面所有结构：**拍号与速度**（决定每小节秒数）、**调式或音阶**（`music_theory(scale=…)` 可查）、**乐句长度**（一句几小节）。

- **和声**：一个可循环的进行，长度对齐乐句。和声节奏随风格——流行一小节一到两个和弦，爵士常按 2/4/8 小节成组，民谣可能一两个和弦循环整段，古典按乐句终止分句。`add_chords(track, "符号序列", beats_per_chord=…)` 的长度要能整除乐句，循环起来才不别扭。
- **旋律**：1–2 小节的动机 → 重复 → 变化（模进、倒影、节奏加倍或减半、换和弦音、改落音）→ 终止。同一动机贯穿全曲是通用做法，不必每段都新写。
- **低音**：跟根音、或走连接线；密度跟和声节奏走，别盖过旋律。
- **节奏层**：鼓与打击乐用 Beat/Bassline（结构见后半篇）。重音位置由风格决定——backbeat、four-on-the-floor、shuffle、clave、one-drop、无鼓，都可以。
- **混音**：每层一条 mixer 通道；pad/lead 按需要挂 reverb/delay，master 挂 limiter。先 `render_project` → `analyze_audio` 确认无静音段、无削波。

工具顺序（结构，不是配方）：`new_project` → `music_theory` → `add_chords` / `add_notes` → `add_beat_instrument` + `set_beat` → `add_mixer_channel`。

也可以先用 game 引擎的 `compose_piece` / `create_project` 生成骨架，再用 `mcp__lmms__*` 继续编辑。

## 2. 素材分析

- `get_project`：轨道表 + 每个 clip 的小节位置与长度，据此数出素材里有几个不同乐句（A、B、可能有 C）、各几小节、和声循环多长、有没有现成的前奏/尾声。
- `get_notes`：单个长 clip 返回前若干个音；需要全量音符时按小节分段读 (`from_bar` / `length_bars`)，或直接读 `.mmp` 的 XML。
- `get_project(detail=true)` / `get_track`：音量、效果链、自动化目标。
- 换算：**小节数 = 目标秒数 × BPM ÷ 240**；例如 120 BPM 下 4 分钟 = 120 小节。

## 3. 曲式：由乐句和时长算出，不套固定模板

任何体裁都成立的骨架是**陈述 → 重复 → 对比 → 回归 → 收束**：

| 环节 | 作用 | 手法 |
|---|---|---|
| 陈述 | 把主动机完整讲一次 | 原样呈现乐句 A |
| 重复 | 建立记忆 | 原样再来，或只换配器 |
| 对比 | 制造落差 | 换和声循环、换音区或配器、换调式/调、改节奏密度 |
| 回归 | 把主题找回来 | 回到 A，常比首次更满 |
| 收束 | 让曲子结束 | 终止式、长和弦、渐弱、骤停 |

重复次数按需计算：`段落数 ≈ 总小节数 ÷ 乐句长度`，再按上表分配。同一乐句重复三到五次之间最稳，超过五次需要每轮改变一个维度（配器、音区、和声、密度）。

不同体裁的惯用形态（取一种，元素可混）：

| 体裁 | 形态 | 段落做法 |
|---|---|---|
| 流行 / 摇滚 | 前奏–A–B–A–B–桥–B–尾 | A 换配器，B 保持句式 |
| 舞曲 / 电子 | 前奏–建立–主段–break–主段–尾 | 段落长度对齐 4/8/16 小节，靠鼓层与滤波增减 |
| 爵士标准曲 | 头–若干轮 solo–头–尾 | 每轮 solo 走同一和声进行 |
| 古典 / 奏鸣 | 呈示–发展–再现，或 A–B–A | 主题移调、动机拆分与叠置 |
| 三部 / 小步舞曲 | A–B–A（含反复） | 中段换调、换织体 |
| 民间 / 华尔兹 | 主题–变奏–主题 | 每轮变奏改配器或加装饰 |
| 氛围 / 极简 | 循环累加与减法 | 长时间同一和声，靠织体进出推进 |
| 游戏 / 循环 | 前奏 + 无缝循环 | 首尾接缝需对齐，用 `find_loop_points` 验 |

## 4. 用暂存区搭建

`copy_section` 把源区间里起始的 clip 复制到目标位置。新曲式往往覆盖原素材区间，这时用一段远离内容的空白区（例如 200 小节之后）当中转：

1. **搬入暂存**：把每个乐句块复制到空白区，`tracks` 显式列出全部乐手与鼓，排除自动化轨。`copy_section(from_bar=5, length_bars=8, to_bar=200, tracks=[...])`
2. **清场**：`clear_section(from_bar=1, length_bars=199)`，旧时间线与旧自动化一并清空。
3. **搭骨架**：全部以暂存块为源复制到目标位置，`times=N` 一次铺 N 个连续副本；源始终留在暂存区。
4. **删暂存**：`clear_section(from_bar=200, length_bars=60)`。

收尾的音符（终止式、长和弦）用 `add_notes` 直接写在新位置。

## 5. 编排变化

同一素材靠编配产生段落差别，六种手段可叠加：

| 手段 | 工具 | 用法 |
|---|---|---|
| 换配器 | `copy_section(tracks=[...])` 只带部分轨 | 某段只留打击乐，另一段加满 |
| 减层 | `remove_notes(track, from_bar, length_bars)` | 段落前半撤掉 backbeat 或铺底 |
| 移调 | `transpose_notes(track, ±n, from_bar, length_bars)`，全部音高轨一起做 | 对比段整体移调，和声内部关系不变 |
| 加层 | `duplicate_track(..., with_clips=false)` + `add_notes` | 高潮段加八度叠旋律或副旋律 |
| 点缀 | `add_notes` 在段界写 crash / fill | 段落感由这些一次性采样给出 |
| 收束 | `add_notes` 写长和弦或终止式 | 结尾有自然衰减 |

## 6. 段落与整体动态

`add_automation` 默认线性插值：点放在段落开头时，一个 16 小节的段落正好覆盖一整条斜坡，各段平均值接近，段落差别听不出来（实测两个 16 小节段落只差 0.16 dB）。让电平按段落成形有两种写法：

- `add_automation(..., progression="discrete")`，值在段界切换；
- 成对写点：段末写旧值、段首写新值，过渡只占 1 小节。

幅度按段落功能定，不按段落名定：铺垫段与陈述段之间 1–2 dB，进入高潮 +1–3 dB，breakdown 或留白 4–8 dB，峰值段全曲出现一到两次。

鼓的动态做在混音通道上最省事：`add_mixer_channel("Drums", tracks=[鼓轨…])` 归一条总线，再对 `mixer_channel` 的 volume 写自动化。

母带动态：先看真峰。Master 的 limiter 长期贴在上限（`truePeak ≈ 上限`、DR 落到 6）时，用 `set_song(master_volume=…)` 降 2–3 dB，动态回到 10 左右。

## 7. 自检与交付

`render_project` → `analyze_audio(sections=按段落, bpm=…)`，逐段看：

- `integratedLufs` 每段要有走向，全曲无整段静音；
- `clippedSamples == 0`、`truePeakDbfs ≤ −1`；
- 主旋律所在的 mid 频段与 sub/bass 相差 10 dB 以内；
- 循环类作品再用 `find_loop_points` 看接缝；
- 交付报告写 LUFS、真峰、削波数、段落电平表，并注明「按测量自检，未人工试听」。

---

# Beat/Bassline 的结构

LMMS 自带示例（`<LMMS 安装目录>/data/projects/`，如 `shorties/Surrender-Main.mmpz`、`shorties/sv-DnB-Startup.mmpz`、`shorties/Root84-TrancyLoop.mmpz`）给出的结构：

- 一条 B+B 轨由若干**乐器行**组成（每行一个采样 / AudioFileProcessor），每行有自己的步进 lane。
- **pattern 是 1 小节**，每小节 16 步即十六分格（4/4 下 `len="192" steps="16"`）；拍号换成 3/4 时是 12 步，以此类推。
- 段落由**时间线上的 clip 循环**铺开：`arrange_pattern(pattern, bar, length_bars)`，一个 1 小节 pattern 摆若干小节即循环该 pattern。
- 变奏（fill、切分、加花、换重音的小节）各做成独立的 1 小节 pattern，摆在对应小节，需要几小节就摆几个 clip。

## 工具落地

- **建行**：`add_beat_instrument(name, sample="drums/kick01.ogg", volume, pan, mixer_channel=…)` 逐行添加；沿用工程原有采样时用它，从零起用 `add_drum_kit` 更快。
- **写格**：`set_beat(pattern, {…})`，一字符一十六分；`x` 击打 / `X` 重音 / `o` 弱音 / `.` 空；多小节用 `|` 分隔（解析时忽略）。
- **重音位置**随风格：backbeat 在 2/4 拍、four-on-the-floor 每拍、half-time 在 3 拍、shuffle 与 swing 用八分三连的错位、clave 与 one-drop 用固定音型。
- **行音量**：步进音符的力度按 100 计，行音量取「原素材力度 × 原轨音量」。原素材是力度 82、轨音量 74，则行音量 `74 × 0.82 ≈ 61`。
- **鼓总线**：所有鼓行 `mixer_channel` 指向同一条 Drums 通道，段落电平由该通道的自动化控制。

## 变奏的粒度

一个作品通常落到 10–15 个 1 小节 pattern，分三类：**基础型**（每种段落一个）、**加花型**（该段落里带镲或加层的小节）、**过渡型**（fill、切分、半拍加密）。段落内交替摆放这几类，比把所有变化塞进一个长 pattern 好改，也方便只改一处。

## 引擎行为

- 每个 pattern 在工程里写成一条独立的 B+B 轨（歌曲编辑器里可见多条），乐器行都在第一条 `Beat/Bassline N` 内。
- beat instrument 的效果器经混音器通道实现：`add_effect` 作用于普通轨道，beat instrument 的军鼓混响用一条带 send 的混音通道补。
