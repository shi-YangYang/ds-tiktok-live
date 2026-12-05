# 歌曲时间线与随包命令

在**视频工程根目录**运行 Node，脚本留在安装的 Skill 内。ds-live 已提供 Node、FFmpeg 和 FFprobe；独立使用时三者需在 PATH 中。没有安装钩子或 npm 依赖；网页不执行这些脚本。

```sh
# macOS 的 ds-live 工程终端
mvtool="$DS_LIVE_SKILLS_DIR/pixel-music-video/scripts/mv.mjs"
node "$mvtool" --help
node "$mvtool" audio_analyze "assets/song.wav"
node "$mvtool" media_inspect "outputs/final.mp4"
node "$mvtool" video_extract_frames "outputs/final.mp4" review-01 5.917 6.000 6.083
node "$mvtool" caption_import "assets/captions.txt" 24
node "$mvtool" timeline_validate timeline.json
```

Windows PowerShell 对应先设 `$mvtool = Join-Path $env:DS_LIVE_SKILLS_DIR 'pixel-music-video/scripts/mv.mjs'`，再用 `node $mvtool --help` 或传同一组参数。项目文件路径均用正斜杠；独立使用时将脚本位置换成解包后的实际路径。工具返回 JSON（帮助除外）；时间单位均为秒。

## 正式歌曲 MV

```sh
node "$mvtool" song_plan assets/full.wav assets/lyrics.srt > song-plan.json
# 从计划复制 duration、shots 和非空 opening，填写镜头与片头动作。
node "$mvtool" story_compose assets/full.wav assets/lyrics.srt board.json scene.html
# 如需自绘，改用：song_compose assets/full.wav assets/lyrics.srt board.json art.js scene.html
```

默认整轨，不传 FROM/TO。只有明确制作选段，才在**两个命令**末尾追加同一组 `--clip FROM TO`（源音轨秒数）。纯音乐以 `--instrumental` 代替歌词路径；无歌词的演唱版不是纯音乐。LRC/SRT/VTT 可以直接从视频页添加、预览或替换。LRC 的行首时间不是精确句尾；长留白要先对照人声校准，可另制显式起止的 SRT/VTT 收词，不可改变上传 LRC 的起点、原文或次数。即使分镜与删减版 VTT 互相吻合，宿主也会按原件拒绝渲染。若多份原始 LRC 同时在素材里，明确选择同版原件。要在已有 LRC 的工程制作片段，请在制作要求独立写一行，例如「选段 12–27 秒」；否则按整轨核验。

**先读计划返回值。** `metadata` 给出可核实的歌名、歌手等，`credits` 是独立的定时署名，`captions` 才是演唱字幕。若原件缺片名，可在 `board.metadata.title` 填用户确认的题名；歌手、词作者等同理，不能用推测值覆盖原件。整曲有演唱且有前奏时，把 `opening` 复制到分镜。为每个 beat 填 `visual`（具体变化）、`camera`（怎样取景）、`anchor`（哪件可见事物接到下一阶段）。前奏不足 6 秒合成一个 `compact`；更长的前奏分 `prop`、`place`、`handoff`，边界可按音乐调整。纯乐、没有前奏、显式选段不硬套开场。前奏结束点来自本版第一句，不能挪歌词配镜头。

**画幅不等于画稿网格。** `width/height` 是成片像素，`artGrid.width/height` 是画稿原生像素。横屏可用 960×540 配 480×270；画人物插画特写也可原尺寸绘制。两轴须为同一整数倍率，旧分镜不填则沿用原网格。画稿从 `ctx.canvas.width/height` 取尺寸；已有 320×180 画稿不能仅改分镜数字就当作重绘。可用的 `transitionIn` 及独立人物层见[镜头衔接](direction.md#用什么把两镜接起来)。

**合成器也能画演员。** 可爱人物 MV 用 [`castStyle:"pocket"` 演员表示例](performance.md#先选会出现在正片里的小人)。先绘制场景，再按本镜 `actors` 的顺序贴演员，最后才绘制可选的前景；署名和字幕仍在独立图层。老分镜没有这个字段时，按原先的 `drawArt` 渲染。

例如 10 秒原创示例，前 2 秒只有乐器；已有 `song_plan` 生成的数据就改它，不要拿以下秒数覆盖原时间：

```json
{"duration":10,"width":720,"height":1280,"artGrid":{"width":360,"height":640},"metadata":{"title":"纸船"},
 "opening":{"start":0,"end":2,"beats":[{"phase":"compact","start":0,"end":2,
   "visual":"折痕打开，露出船名；手停在折痕上","camera":"从折痕推至手指","anchor":"第一句要压住的同一道折痕"}]},
 "shots":[
  {"id":"intro","start":0,"end":2,"visual":"折起的纸页展开，露出船名和指尖","lyricIds":[]},
  {"id":"fold","start":2,"end":5,"visual":"手指压平折痕，纸船的船头立起","lyricIds":["l1"]},
  {"id":"launch","start":5,"end":8,"visual":"手掌放开，纸船穿过桥洞","lyricIds":["l2"]},
  {"id":"tail","start":8,"end":10,"visual":"只留两圈水纹，纸船已出画","lyricIds":[]}
]}
```

`window.drawArt(ctx,t,shot,intro)` 以画布实际尺寸取景。`intro` 仅在片头有效，含 `phase`、`beat`、`progress`、`elapsed`、`metadata`。在 `prop` / `compact` 镜画好道具后，在它的**局部坐标**调用 `intro.drawTitle(x,y,{size:12,color:'#ffce80',align:'center'})`，把读到的片名画上去；不要把函数调用藏在透明或画布外的位置。可在相关小物上用 `intro.metadata.artist` 署名，缺值就不画；LRC 中的定时署名由合成器另行显示。其余 beat 由画稿实际实现，不能只让字段通过检查。歌词由合成器画，不在美术层重复。镜头默认直接切换。需要匹配叠化时，在后镜的 `shots[].transitionIn` 填 `{"type":"match-dissolve","duration":0.65,"match":"两镜实际对齐的轮廓或视线"}`；由合成器执行，不是写进 `visual` 就会生效。为输出选择尚不存在的 HTML 文件。用返回的 `renderArgs` 交给宿主，不另填一个时长或省略音轨。

## 其余通用命令

| 命令 | 输出和边界 |
|---|---|
| `audio_analyze AUDIO` | WAV、MP3、M4A 的曲长、起音候选 `onsets`、分窗 RMS 和低音量区间；长曲只列代表项，总数另列。不能推断歌词、情绪或可靠 BPM。 |
| `media_inspect MEDIA` | 读本机媒体的时长、流类型与编码；视频可看分辨率和帧率。音频、无声视频的流类型不同；元数据不是音画同步证据。 |
| `video_extract_frames VIDEO NEW_DIR SECONDS...` | 从视频解码目标时刻画面，写入新的工程子目录，返回 PNG 路径。不覆盖已有目录。抽样时间是请求时刻，不能当作无误差的真实接触时刻。 |
| `caption_import FILE [DURATION]` | LRC、SRT、WebVTT（也支持内容相同的 .txt）转为 `captions: [{start,end,text}]`。LRC 最后一行没有结束时间，需给**同一源音轨总时长**；最后再做成片裁剪。 |
| `timeline_validate FILE` | 返回 `{ok,issues}`；不通过时退出码非零。不修写时间线，也不评价艺术取舍。 |

时间线的最小有效例子：从原曲第 12 秒开始取 3 秒，举手接触点在成片 1.5 秒（原曲 13.5 秒），不再重复平移。

```json
{"duration":3,"sourceIn":12,"sourceOut":15,"shots":[{"id":"approach","start":0,"end":2,"contacts":[1.5]},{"id":"release","start":2,"end":3}],"captions":[{"start":0.5,"end":1.8,"text":"灯亮了"}]}
```

只检查 `shots` 覆盖、区间、接触时刻及单轨字幕等可测条件。相邻镜头边界要对齐；有意留黑也作为一个镜头，不把空洞误当转场。额外的场景与动作说明可跟随每镜。通用校验允许字幕为空（比如纯美术片）；有演唱的正式 MV 必须用上面的歌曲流程，不能以这个宽松结果代替歌词验收。
