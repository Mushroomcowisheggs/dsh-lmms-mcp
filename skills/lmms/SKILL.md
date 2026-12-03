# LMMS 音乐制作

本 skill 由 `/lmms` 手势触发：工具已按需挂载到本会话。用本机安装的 LMMS 完成作曲、游戏/循环音乐、混音、自测与导出，以及通用编辑任意 `.mmp`/`.mmpz` 工程。

## 第一步

先调用 `lmms_status`：`gameEngine` / `editEngine` 都是 `ready` 才代表工具就绪；否则按它的提示处理，不要盲调其他工具。

## 两套引擎，两个命名空间

| 命名空间 | 引擎 | 擅长 |
|---|---|---|
| `mcp__lmms-game__*` | SarutobiSasuke8 核心 | 作曲（chords/melody/drums/`compose_piece`）、循环音乐、LUFS/真峰/频谱**自测**（`analyze_audio`）、游戏导出（intro/loop/layers/stingers + manifest）、分轨 |
| `mcp__lmms__*` | ZipseLu 核心 | **通用编辑任意工程**：LMMS 1.0–1.3 的 `.mmp`/`.mmpz` 往返不丢数据；音符/鼓/效果 18 种/自动化任意参数/包络/LFO/1.2 与 1.3 双方言 |

路由原则：新作曲、游戏音频、质量把关走 `lmms-game`；打开用户已有工程做精细编辑、或需要 1.3 新增乐器/更多效果器时走 `lmms`。两边都能建工程、保存、渲染，混用时以一边为准，别对同一文件双写。

## 工作流（作曲 / 循环 / 自测）

1. **定型**：拍速、调、小节数（秒数 ≈ 小节 × 240 / BPM）。循环要精确长度（如 `lengthBars` / `set_song_length`）。
2. **选音色**：`search_sounds`（role + 词）/ `list_samples` / `list_presets`；`preview_sound` 试听。
3. **写声部**：鼓用 step grid，和声用 `chords`，旋律用 `melody`；需要精确控制才用 raw notes。一次性采样（crash 等）给足 note length。
4. **编排**：`copy_bars` 重复段落，变奏靠 `replace_pattern`；循环首尾减薄，留出换气。
5. **混音**：`apply_edits` 分通道做——音量声像 → 效果（delay 用音符时值、reverb、Master 上 limiter）→ 自动化。要导出分轨就别把效果放 Master。
6. **自测（必须）**：`render_stems` 后 `analyze_audio`（`sections` 按小节）；照数字修：低频归 kick/bass，主旋律高出 pad 几 dB，不许有静音段或削波。循环接缝用 `find_loop_points` / `prepare_loop`。
7. **交付**：单循环 `render_mix`（`tail: "wrap"`、`targetLufs: -16`）；游戏用 `export_game_audio`；工程 `.mmp(z)` 留作可编辑母版。**每次交付报告 LUFS、真峰、削波数与接缝状态**，并注明是按测量自检的。

## 编曲：从素材到完整曲式

原则与各体裁的取舍见 `references/arranging.md`，这里是要点：

1. **素材**：先定拍号与速度、调式、乐句长度（一句几小节）；`add_chords` 的和声节奏要能整除乐句，旋律用 1–2 小节动机重复+变化，低音跟根音，鼓走 Beat/Bassline。也可用 game 引擎 `compose_piece` / `create_project` 出骨架再编辑。
2. **分析**：`get_project` 数出素材有几个乐句、各几小节、和声循环多长；`get_notes` 对单个长 clip 只返回前若干音，全量音符按小节分段读。小节数 = 目标秒数 × BPM ÷ 240。
3. **曲式**：按「陈述–重复–对比–回归–收束」组织，段落数与重复次数由乐句长度和目标时长算出；流行、舞曲、爵士、古典、三部曲式、民间、氛围、游戏循环各有惯用形态。
4. **暂存区复制**：`copy_section` 的目标区间常与原素材重叠，先把各乐句块复制到远离内容的空白区（如 200+ 小节，`tracks` 列出全部乐手、排除自动化轨），`clear_section(from_bar=1, length_bars=199)` 之后用暂存块作源搭建。
5. **编配变化**：换配器（只带部分轨复制）、减层（`remove_notes`）、整体移调（全部音高轨一起 `transpose_notes`）、加层（`duplicate_track` + `add_notes`）、段界加 crash/fill、长和弦收束；素材音符保持原样。
6. **段落电平**：`add_automation(progression="discrete")`，或段末写旧值、段首写新值的成对点；幅度按段落功能定（铺垫/陈述/高潮/留白）；鼓归一条 Drums 混音通道后对通道做自动化。
7. **自检**：`render_project` → `analyze_audio(sections=按段落)`，逐段 LUFS 有走向；交付报 LUFS / 真峰 / 削波数。

## 通用编辑（`mcp__lmms__*`）要点

- `new_project` / `open_project` → 编辑 → `save_project` 才落盘；`undo` 可回退，失败调用不留半成品。
- 小节 1-based（bar 1 = 开头，可分数）；音符起点/长度以拍计，起点从该小节 0 起算。
- 音高：`C4` = MIDI 60 = 中央 C；力度/音量 0–200（100 正常）；声像 −100…100。
- 鼓走 Beat/Bassline：`add_beat_instrument` 逐行建（沿用工程原采样），`set_beat` 写 1 小节的 pattern（步数随拍号，4/4 为 16 步），`arrange_pattern(pattern, bar, length_bars)` 靠 clip 循环铺段落；fill / 切分 / 加花的小节各做独立的 1 小节 pattern。详见 `references/arranging.md`。
- 序列记谱：`C4:1 E4:0.5 r:1 [C4 E4 G4]:2`（`r` 休止、`[..]` 和弦、无时值沿用前一个）。
- 工程格式：开出来的工程保持原版本；新建默认 1.2（最安全），1.3 专属乐器/效果会被标注。

## 约定

- 输出目录见 `lmms_status` 的 `workspace`（默认 `<会话工作目录>/lmms-projects`），文件用简单名字；已有文件受保护不覆盖。
- 换工程、导出前先 `save_project`；渲染走本机 `lmms` CLI，无需开 GUI。
- 细节按需读同目录 `references/editing.md`（通用编辑速查）、`references/arranging.md`（写素材与编曲、Beat/Bassline 结构）与 `references/game-audio.md`（游戏/测量速查）。
