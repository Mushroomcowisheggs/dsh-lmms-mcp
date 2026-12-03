# 通用编辑速查（`mcp__lmms__*`，ZipseLu 引擎）

对任意 `.mmp`/`.mmpz` 工程做通用编辑，LMMS 1.0–1.3 往返不丢未知数据。约定见 SKILL.md。

## 工具分组

| 组 | 工具 |
|---|---|
| 工程 | `new_project` `open_project` `save_project` `get_project` `set_song` `undo` `validate_project` |
| 轨道 | `add_instrument_track` `set_instrument` `update_track` `get_track` `duplicate_track` `move_track` `remove_track` |
| 声音 | `set_envelope` `set_filter` `set_arpeggiator` `set_chord_stacking` |
| 音符 | `add_notes` `add_chords` `get_notes` `remove_notes` `transpose_notes` |
| 鼓 | `add_drum_kit` `add_beat_instrument` `set_beat` `arrange_pattern` `duplicate_pattern` |
| 编排 | `copy_section` `clear_section` `add_sample_track` `add_sample_clip` `import_midi` |
| 混音 | `add_mixer_channel` `update_mixer_channel` `add_effect` `update_effect` |
| 自动化 | `add_automation`（任意参数） `add_lfo` |
| 资源库 | `list_instruments` `list_effects` `describe_plugin` `list_presets` `list_samples` `music_theory` |
| LMMS | `get_environment` `render_project` `open_in_lmms` |

## 记谱

- **序列**（`add_notes(sequence=…)`）：`C4:1` 一拍 · `r:0.5` 休止 · `[C4 E4 G4]:2` 和弦 · `E4` 沿用前时值 · `q/e/s/h/w` 字母时值 · `C4:1@120` 力度 · `|` 忽略。
- **和弦**（`add_chords`）：`"Am F C G"` 一拍一个符号；`style`：block/pulse/arp/bass。
- **步进格**（`set_beat`）：一字符一十六分，一小节的字符数随拍号（4/4 为 16、3/4 为 12）——`x` 击打、`X` 重音、`o` 弱音、`.` 空，多小节用 `|` 分隔。pattern 取 1 小节，段落由 `arrange_pattern(..., length_bars=N)` 循环铺开；fill / 切分各做独立的 1 小节 pattern。行音量按「步进力度 100」标定，取原素材的 力度 × 原轨音量。详见 `arranging.md`。
- **notes 原始格式**：`{"pitch": "C4", "start": 0, "length": 1, "velocity": 100, "pan": 0}`；`"pitches": [...]` 即和弦；短形式 `["C4", 0, 1, 90]`。

## 常用流程

```
new_project(name, tempo=122)
add_drum_kit(kit="electro")                      # 鼓组一次到位
set_beat("Main", {"Kick": "x...x...x...x...", "Clap": "....x.......x..."})
arrange_pattern("Main", bar=1, length_bars=16)
add_instrument_track("Bass", instrument="lb302", params={"vcf_cut": 0.4}, new_mixer_channel=True)
add_notes("Bass", sequence="A1:e r A1 r:q A1:e C2 r G1:q.", bar=1)
add_chords("Keys", "Am7 Fmaj7 Cmaj7 G", bar=1, rhythm="x..x..x...x.....")
copy_section(from_bar=1, length_bars=4, to_bar=5, times=3, tracks=["Bass", "Keys"])
add_effect("reverbsc", track="Keys", wet=0.25)
add_automation("cutoff", track="Keys", points=[[1, 600], [9, 9000]])
save_project() → render_project(format="wav")
```

## 注意

- 编曲与曲式（把素材发展成完整长度）、Beat/Bassline 的组织方式见 `arranging.md`。
- 音色别名可用：`3osc`/`sampler`/`zyn`/`sf2`/`kick`/`303` 等（`describe_plugin` 查参数）。
- 效果 18 种内置；LADSPA/LV2/VST 保留但不能新建。1.3 专属（`compressor`/`lomm`/`dispersion` 等）在 1.2 工程里会被标注。
- `validate_project` 会指出「这条轨会静音因为…」类问题；`get_environment` 看插件/采样探测结果。
- 预置可能自带基音偏移，`set_instrument(preset=…)` 会回报实测偏移与电平。
