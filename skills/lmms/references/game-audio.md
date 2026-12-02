# 游戏 / 循环 / 自测速查（`mcp__lmms-game__*`，SarutobiSasuke8 引擎）

作曲输入、测量、循环安全导出、游戏交付。约定：1 拍 = 48 ticks，4/4 一小节 = 192 ticks，小节从 0 起数。

## 起步

- `get_started` 看工作流与本机能力；`list_blueprints`/`create_from_blueprint` 快速起稿。
- 整曲生成：`compose_piece` / `compose_batch`（带测量排序）；`list_composer_profiles` 按作曲技法起 `create_composer_sketch`。

## 编曲输入（每个 pattern 四选一）

```json
{"name": "Beat",  "bar": 0, "bars": 4, "steps":   {"grid": "X---x---X-x-x---"}}
{"name": "Tune",  "bar": 0, "bars": 4, "melody":  {"line": "D5:3 F5:3 A5:6 G5:2 F5:2 | G5:3 F5:3 D5:6 r:4"}}
{"name": "Chord", "bar": 0, "bars": 8, "chords": {"progression": "Dm Bb F C", "style": "arp", "rate": 2}}
{"name": "Raw",   "bar": 0, "bars": 1, "notes":  [{"tick": 0, "length": 44, "midi": 62, "velocity": 90}]}
```

- step 格：`X` 重音 `x` 击 `o` 弱 `g` ghost `-` 空；默认 16 步/小节。
- melody：`NOTE:steps[:velocity]`，`r:4` 休止，`[D4,F4,A4]:8` 和弦；`swing`/`humanize`/`stepsPerBar`/`transpose` 可用。
- 和弦：一小节一个（`Dm:2` 跨两小节），`style`: block/pulse/arp/bass，有声部引导。
- 工具速查：`write_melody` `write_accompaniment` `write_solo` `develop_motif` `resolve_chords`。

## 混音

- `apply_edits` 一次落盘多步编辑（全有或全无）；`set_track_mix`/`set_master`/`edit_effect`/`automate_track`。
- 效果 9 种：`delay`（`time: "1/8d"` 音符时值）、`reverb`、`compressor`、`limiter`、`amplifier`、`bassbooster`、`stereo`、`eq`、`crossovereq`。
- `set_track_role` 给每轨定角色（drums/bass/harmony/lead/counter/texture/fx）；`lint_arrangement`/`quality_report`/`auto_balance` 把关。

## 测量自检（agent 不能听，靠数字）

`analyze_audio` 报：LUFS、真峰、RMS、crest、削波、DC、LRA、DR、立体声相关/声像、六频段能量、谱心、**loop 接缝**；`sections` 分段对比，`pitch: true` 测音高，`spectrogram` 出图。还报 `key`/`tempo`/`rhythm`/`pump` 及与期望值的匹配。

判读要点：立体声相关 < 0.2 的段落在 mono 会塌（收窄）；`render_mix` 自带 LUFS/真峰回报。

## 交付

- 单循环：`render_mix`（`tail: "wrap"` 把混响尾折回开头、`targetLufs: -16`、`ceilingDb` 上限）。
- 游戏：`export_game_audio`（intro/loop/layers/stingers + manifest）、`find_loop_points`/`prepare_loop`、`export_one_shots`、`export_midi`。
- 分轨：`render_stems`（并行对齐 WAV）；OGG 输出需要 ffmpeg。
- 保存的 `.mmp(z)` 及其采样引用随工程保留，交付时一并给。

## 注意

- 小节从 0 起数（与 `mcp__lmms__*` 的 1-based 不同！）；`create_project` 的 `lengthBars` 钉住精确长度。
- 工厂鼓采样在 MIDI 69 原音高播放；一次性采样的 note length 要盖住采样本体。
- 预置默认 concert 校音（写什么音高就听到什么）；`tuning: "preset"` 保持原样。
- 可选组件：Fathom（`LMMS_FATHOM_WORKLET`）、VST3（`list_external_tools`）、实时控制（Windows pipe）——没有就用原生音色。
