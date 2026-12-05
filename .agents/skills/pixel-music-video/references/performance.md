# 让角色把歌词演出来

用在有人物和连续事件的歌曲。风景抒情片可以让空间或道具承担变化，不必为了满足表格硬加一个人。

## 先选会出现在正片里的小人

可爱像素 MV 借的是小人游戏的比例，不是把真人照片画糊：蓬松的方圆脑袋、短脖子、窄肩和短腿，约两头半高。正面或四分之三角度能读出两只小豆眼；眼睛只是两小簇深色，鼻子可以不画。皮肤是一整块干净的暖色，别加眼窝、鼻翼、厚唇、面部排线。衣袖和两只手绕住同一把琴，比增加脸部色阶更能把“正在弹”演出来。

新作在 `board.json` 里声明演员，而不是让模型每首歌发明另一套人脸程序。以下只是站位示例（坐标为画幅比例）：

```json
{"castStyle":"pocket","cast":{"player":{"look":"ink"},"guest":{"look":"plum"}},
 "shots":[{"id":"duet","start":0,"end":3,"visual":"她停下来听，他抱着阮弹了一声","lyricIds":[],
 "actors":[{"id":"player","x":0.36,"y":0.82,"height":0.52,"facing":"right","pose":"play","mood":"calm"},
           {"id":"guest","x":0.65,"y":0.82,"height":0.51,"facing":"left","pose":"wave","mood":"joy"}]}]}
```

`x,y` 是脚底；`height` 是身高占画面高度的比例。近景仍用这两位演员，改变取景、站位和动作；用发结、侧髻、衣襟区分身份，不用一位长鼻子、另一位大眼睛。空镜填 `actors:[]`。背景留出脚下落点和面部留白；桌边、窗框等必须挡住演员的物件用 `window.drawForeground(ctx,t,shot)` 单独画，不在前景盖住眼睛。合成器内置[小人精灵](../assets/pocket-cast.js)，不用复制脚本，也不要在 `drawArt` 里再画一次人物。旧工程依然可用原有画稿；没有明确要求，不要回退到旧的写实侧脸画法。

## 用分镜直接拍

`story_compose AUDIO LYRICS BOARD.json NEW.html` 不需要每首重写画稿。先执行 `song_plan`，在它的时间线上写镜头，不拿示例秒数代替歌曲。下例是一个**镜头片段**，脚底在布景的世界坐标，取景时演员、道具和背景一起动：

```json
{"stage":{"set":"platform","palette":"night","camera":{"from":[0.5,0.5,1],"to":[0.53,0.52,1.12]},
  "props":[{"kind":"umbrella","actor":"lan","size":148}]},
 "actors":[{"id":"yu","x":0.28,"toX":0.49,"y":0.81,"height":0.44,"facing":"right","pose":"walk"},
           {"id":"lan","x":0.63,"y":0.81,"height":0.45,"facing":"left","pose":"share"}]}
```

- **选演员，不选模型品牌。** 分镜顶层用 `castStyle:"pocket"`。例如 `cast.lan={"look":"plum","outfit":"coat","hairStyle":"ponytail","accent":"#a95c56"}`。服装可选 robe / uniform / hoodie / coat，发型可选 bun / crop / ponytail / bob。同一人穿校服还是大衣可在该镜覆盖 `outfit`；不改辨认她的发型和配色。pose 可选 idle / walk / wave / hold / play / sit / share；普通手持用 hold，递物、撑伞用 share，并检查伞沿是否高过眼睛。
- **选地点和道具。** `stage.set` 可用 platform（雨站）、classroom、room（唱片卧室）、pavilion（雪亭）。可选调色 night / day / dusk / memory / snow；原生画布 480×270，站地脚线约 y=.81。umbrella 以柄端定位；ticket、letter 以中心定位；bus 以底中定位。固定物写 x/y，移动再写 toX/toY；跟手就只写 actor。size 是世界像素宽，不是比例。前后景复用时，先决定是谁离开、回到哪里、什么东西被留下。
- **换取景，不拉伸。** `camera.from/to` 是 [世界中心x, 世界中心y, 放大倍率]。一镜只推向一个有用的信息点，站定的镜头可以完全不动。需要双线并叙时用 `stage:{"panels":[{"set":"classroom","ids":["yu"]},{"set":"room","ids":["lan"]}]}`；两人仍写在同一镜的 `actors` 里，每人站在各自画格能看见的位置。左右画格是裁切，不是压瘦；竖屏尤其要重新安排 x 与镜心。
- **把字交给道具，唱词交给原件。** 有前奏时，在需要题名的镜头给 `stage.title`，例如 `{"kind":"plaque","x":0.5,"y":0.28,"width":100}`，把匾挂在可见的梁上；或用票、信、自选道具，不要在空中悬一张封面。若确实知道对唱声部，可选 `singers:{"a":{"label":"她","color":"#ffe5bd"}}` 与 `cueSingers:{"l2":"a"}`，只加标签、不改词；不了解谁唱就不标。
- **换歌也换素材。** 海港和风筝不在内置包就配海港和风筝，不让所有歌都在站台发生。`scenePacks:{"harbor":{"back":"assets/harbor.png","front":"assets/rail.png"}}`（两层均为 480×270 的本地 PNG，透明前景可省）和 `propPacks:{"kite":{"image":"assets/kite.png","anchor":[0.52,0.91]}}`（比例握点，任意尺寸静态 PNG）。镜头用 `set:"pack:harbor"`、`kind:"pack:kite"`。自有场景的色调由美术图决定。合成页内嵌像素；不从参考片抠角色或背景。若题材需要四足动物、跳舞编队或界面变形，此包没有现成动作，不要强套；改用自绘合成或增补专属素材。

**两套可重拍的原创分镜：** [现代《雨票》](../assets/story-examples/雨票/board.json)（教室与站台分屏，合镜共伞）／[古风《檐信》](../assets/story-examples/檐信/board.json)（手中信封题名，同亭递信）。将其中一个完整目录复制到视频工程，再从工程根目录运行，例如：

```sh
node "$mvtool" story_compose 雨票/score.wav 雨票/lines.lrc 雨票/board.json 雨票/试镜.html
```

器乐和试镜字幕均为原创，不是《素颜》或《发如雪》的录音、歌词。换歌时保留画法，不沿用示例的时码和台词。

看最关键的三帧：两人最远处、发生接触、接触后的状态。遮掉唱词，若看不出道具是谁的、两人隔多远或为什么换景，优先修调度。脸、地点、动作、歌词落点和转场分别与参考对看；别把“通过程序校验”说成“画风达到某个百分比”。

## 开画前先定两件事

- **这个人怎么认？** 看过参考后，选两个在远景里仍看得见的特征，如发髻的外轮廓、短斗篷的下摆。先画侧身、停步、转头及本场用得到的一个持物姿势，共用发型、衣色、身高和足底基线。在演员表里选定身份，换镜复用这一个 ID。人物有年龄或身份变化时，只改有叙事意义的特征：例如再访同一处时，发色变浅，发束轮廓与随身物仍认得出；不靠标题“多年后”补救。只有截图时能定轮廓和配色，不能据此断言原片的动作、工具或帧率。
- **这段为什么值得演？** 用自己的话说出两句之间的变化，再选一个看得懂的动作来表现。例如“有些话留在了原处”：人往前走，手里还捏着红绳；走过桥又回身把绳系上；离开后空手和桥上的结同时留在画面里。不是把“想念”画成爱心、把“旧事”画成一张旧照片就结束。

喜欢横版国风游戏的参考时，先用侧面中全景试角色：让手、脚和道具从背景里读得出来。可以用灰绿远竹、偏暖的石路和一处小面积衣饰色分开空间；背景层次靠遮挡、明暗和疏密，不靠满屏飘粒子。环境细节要引视线：例如石岸和篱笆把路引向停步处，水面让出轮廓，抬头的视线尽头才有两只蝶。别在每个角落均匀分配高亮小物。红绳、竹林、古装和横屏都是本例选择，不是每首歌的模板。用户指定竖屏时重新构图，不把横屏画面压窄。

## 细颗粒不等于处处堆细节

先用输出尺寸同时检查一个人物中景和一个环境远景。人物的大形先分清头发、脸、衣袍三块；深色长发不需要满头反光纹，用发带、侧脸亮面、袖口和手里的物件就能认人。中远景没必要强画睫毛；情绪镜头让眼睛轻轻弯起或让小手靠近脸，不靠多画眼线和手指关节。画背景则换尺度：屋檐是连续轮廓加局部雪沿，远山和竹林压低对比，近处石路只挑部分石缝刻画。灯火中心和金属接触点才最亮，晕光越向外越淡。不要给瓦片、脸和天光同一种格子填纹。

先让美术画一个可停看的场面，再加运动：积雪墙和柱脚能定住，衣袖、薄雪、倒影才有参照。黑边、播放器叠字和参考片的署名不是美术资产；保持本片画幅，让字幕由合成器绘制。

## 从歌词时间线到可画的镜头

在现有 `board.json` 的 `shots[].visual` 写清四件事：**入镜是什么状态，什么触发变化，人或物做了什么，下一镜能看见什么结果。** 保留 `lyricIds` 和真实起止；不必新增一套字幕格式。相邻两句能在同一个地方连续演完，就让观众认得出那个地方。重复的副歌可以回到同一桥栏，但第二次桥栏上应该已经系着绳。

| 段落 | 在成片里应该能看到什么 |
| --- | --- |
| 无词前奏 | 让观众先认人、认地点、认道具的初始状态。例：人往右过桥，栏上无绳。 |
| 第一句 | 给人物一个只有此刻才做的反应：铃先摇，脚停下，脸再回过去。优先保证因果读得清，不要求每个字触发一次动作。 |
| 接着一句 | 同一件事继续：手拿绳、碰栏、松手；绳从随身物变成场景的一部分。镜头若切近，保持接触点和左右方向。 |
| 无词尾奏 | 让结果多留一会：人退开，物仍在桥上；不接着显示上一句字幕。 |

## 动作与审片

步态比较脚掌和地面的相对位置：承重脚踩住，另一只脚迈过；别让站姿横移，再用头上下抖来冒充走路。转身看东西时让视线、肩和衣摆有先后。接触前道具跟手，接触后跟支点；手先到、绳才落定，手收回时绳不能跟着消失。动作细节优先用整身姿态或相邻像素形状表现，不把胳膊拉长去凑距离。

选最能说明两句关系的一小段做试镜。先**关声并临时遮住字幕**，让审片人只描述“谁停了，为什么回头，最后哪里变了”。如果只读出了“有个人在竹林里”，就回去改构图、姿态或道具，而不是加字幕解释。再恢复原声和字幕检查进句、出句和接触落点。无字幕只是看片方法，交付仍然烧录字幕；普通修订不必重渲染整首做这项检查。

### 可运行例子

[八秒原创分镜](../assets/bamboo-crossing/board.json) · [示例词和时间](../assets/bamboo-crossing/lines.vtt) · [像素表演源码](../assets/bamboo-crossing/art.js) · [成片抽帧](../assets/bamboo-crossing/frames.jpg)

把本包的 `assets/bamboo-crossing/` 复制进视频工程，保留其中的 [cue.wav](../assets/bamboo-crossing/cue.wav)。在工程根目录执行下面命令，`mvtool` 是本包 [scripts/mv.mjs](../scripts/mv.mjs) 的路径（Windows 的变量写法见[命令例子](tools.md)）。把返回的 `renderArgs` 原样交给 `ds_video_render`。重复试验请换新的 HTML 文件名。音频是为动作写的短伴奏，不含演唱，与商业歌曲无关。

```sh
node "$mvtool" song_compose bamboo-crossing/cue.wav bamboo-crossing/lines.vtt bamboo-crossing/board.json bamboo-crossing/art.js bamboo-crossing/take-1.html
```

方法参考：[Xigua PixelMV 的视觉与动作规范](https://github.com/124zhe/xigua-pixelmv/blob/main/references/visual-and-motion.md)、[qspang/music-mv 的人物与逐句叙事](https://github.com/qspang/music-mv/blob/main/skills/lyric-led-pixel-mv/references/character-and-semantics.md)。此处的示例词、人物、场景、代码和伴奏均为本地原创；没有打包两个项目的代码、精灵或歌曲。

[Win-Hao/music-mv 的角色规范](https://github.com/Win-Hao/music-mv/blob/4be9cf255ad69abb6de6411f89a8cd34137da57e/references/character.md)把脚底、手中物和角色朝向绑定在一份共享设定里；[可运行的像素例子](https://github.com/Win-Hao/music-mv/blob/4be9cf255ad69abb6de6411f89a8cd34137da57e/examples/pixel/scene.html)将头发、脸、手与车把分层，不是把外轮廓填满就算角色。借用流程，不搬运示例人物或歌词。可借它组织同一角色的动作，不沿用偏写实的头像比例。
