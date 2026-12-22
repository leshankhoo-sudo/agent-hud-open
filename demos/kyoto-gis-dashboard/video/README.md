# 功能演示视频（Remotion）

用网站本身的真实录像做的功能演示视频，有两个版本：

- **完整导览 `Tour`**（2 分 58 秒）：网站上 How to use 播放的就是它。米色方格纸和加载动画的像素小火车：开场（车站，方格翻成网站封面）→ 四个真实数字 → 10 站，每站一张站名卡加一段真实操作 → 六张快捷键卡片 → 结尾。每站是：顶部栏、找地点、路线和巴士、筛选、地图工具、分析、行程规划、整理数据、外观和版面、快捷键。上方的铁路线一直显示现在到第几站。说明见总 README 的 7zk（2026-12-22 重做；旧的样子见 7ze）。
- **15 秒试片 `TestCut`**：开场 → 封面 → 数字 → “Sort the data”。说明见总 README 的 7zd。

画面里的箭头是视频自己画的鼠标，位置来自录像时记下的真实鼠标路径。

## 做一遍

先在上一层把网站建好并开着预览（`npm run build`，`npm run preview -- --port 4173`），然后在这个文件夹里：

```
npm install
npx remotion browser ensure     # Remotion 自己的无头 Chrome（约 130 MB，只要一次）
npm run record                  # 用 Edge 拍网站 -> raw/<片段>/（每帧 JPEG + log.json）；也可以只拍几段：npm run record -- trip look
# 完整导览
npm run cut:tour                # 按 src/tour.json 排到节拍上 -> public/clips/tour-*.mp4 和 src/tour-clips.json
npm run music:tour              # 算出每句说明要停多久 -> src/tour-pace.json，再合成配乐 -> public/audio/tour.wav
npm run render:tour             # -> out/feature-tour.mp4（1920×1080，60 fps）
npm run render:guide            # 网站上 How to use 用的版本：不加颗粒，再压成 30 fps -> ../public/media/how-to-use.mp4（Cloudflare 一个文件最多 25 MiB）
# 15 秒试片
npm run cut                     # 按 src/edit.json -> public/clips/*.mp4 和 src/clips.json
npm run music                   # -> public/audio/test-cut.wav
npm run render                  # -> out/test-cut.mp4
```

`npm run studio` 可以在浏览器里一帧一帧看、改。

## 各部分做什么

- `scripts/record.mjs`：用 Playwright 驱动 Microsoft Edge（电脑自己的显卡）操作网站，用浏览器自己的 screencast 录每一帧。Edge 用真实的 1.5 倍缩放启动，画面是 2400×1350，推近按钮也清楚；拍的时候网页放慢到 0.4 倍（时钟、计时器、CSS 动画和视频一起慢），所以回到原速大约每秒 60 帧。同时记下鼠标的路径、点击、按键，和要指出来的按钮的位置。每一段都在新的浏览器里拍。电脑忙的时候帧数不够，可以拍得更慢：`npm run record -- topbar --slow 0.22`。片段：`cover`、`topbar`、`search`、`routes`、`filters`、`tools`、`analysis`、`trip`、`sort`、`look`。
- `src/tour.json`：完整导览的剪辑表：每章的标题、副标题、拍数，以及“第几拍对应录像的哪一刻”。
- `src/steps.js`：每章的步骤：哪个事件（例如点 Journeys & Fares 的那一下）、镜头推到哪个按钮、放大多少、说明写什么。说明里的每一句话都对照过网站自己的文字或代码。
- `src/pace.js`、`scripts/pace.mjs`：说明要够时间看完。字越多停得越久，不够时画面在那一刻停住整拍（按字数自动算，不用手调），配乐跟着同一张表走。改了 `steps.js` 或 `tour.json` 以后要重跑 `npm run music:tour`。
- `src/journey.jsx`、`src/Tour.jsx`：完整导览的画面：纸、像素小火车和动物（`src/sprites.json`、`public/art/`，由 `../scripts/make_loader_art.py` 画出来）、方格转场、铁路线、录像的画框、镜头、圈、鼠标、固定位置的大字说明。
- `scripts/music_tour.py`、`scripts/synth.py`：完整导览的配乐，全部用代码合成：车轮声、拨弦、到站的铃，画面里每一次点击和按键都有一声。
- `scripts/splice.py`：只改了一章时不用整部重新渲染（约 35 分钟）：用 `--frames=360-1259` 只渲染那一段，再 `python scripts/splice.py out/guide-ch1.mp4 360` 接回 `out/guide.mp4`。
- `scripts/web_copy.py`：把 `out/guide.mp4` 压成网站用的 1280×720、30 fps（两遍，大小固定在 25 MiB 以下）。
- `src/edit.json`：试片的剪辑表。120 BPM，60 fps，一拍 30 帧，开头 1 秒引子后第 0 拍是重拍。每个镜头写“第几拍对应录像的第几秒”，也可以写事件（`"sphere+0.5"` = 双击球体后 0.5 秒），重新录了也不用改。
- `scripts/cut.py`：按剪辑表把录像排到节拍上。快进的部分把一帧时间里录到的几帧平均，得到真实的动态模糊；其他部分在相邻两帧之间过渡。快过 1.6 倍的地方，画面右上角会显示倍数。几个镜头同时剪（`--jobs N`，默认 4），也可以只剪几个：`python scripts/cut.py --tour tour-trip tour-look`。
- `scripts/music.py`：配乐全部用代码合成（没有采样，不用别人的音乐）。拨弦声用 Karplus-Strong，接近古筝，用都节音阶（D Eb G A Bb）；点击声、转场声和印章的重击都放在和画面同一拍上。
- `src/TestCut.jsx`、`src/kit.jsx`：试片的画面。鼠标、点击波纹、聚光灯和说明框都按录像里记下的真实位置画。

## 规矩

- 画面上的数字都来自网页：626 个景点记录、5,479 个交通站点、26 个市町村、644 条记录（5 条合并，13 条不收，626 条上地图，6 类）。
- 字体就是网站的 IBM Plex Sans / Mono 和 Shippori Mincho（SIL Open Font License，授权在 `public/fonts/`）。
- 不提交的：`raw/`（录像原始帧，约 1 GB）、`public/clips/`、`public/audio/`、`out/`、`node_modules/`，都可以用上面的命令重新做出来。
