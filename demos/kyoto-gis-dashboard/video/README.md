# 功能演示视频（Remotion）

用网站本身的真实录像做的功能演示视频。现在是 15 秒的试片：开场 → 封面 → 四个网页上的真实数字 → 章节卡 → “Sort the data” 的完整操作（点按钮、翻面、双击球体、排序、済 印章）。说明见总 README 的 7zd。

## 做一遍

先在上一层把网站建好并开着预览（`npm run build`，`npm run preview -- --port 4173`），然后在这个文件夹里：

```
npm install
npx remotion browser ensure     # Remotion 自己的无头 Chrome（约 130 MB，只要一次）
npm run record                  # 用 Edge 拍网站 -> raw/<片段>/（每帧 JPEG + log.json）
npm run cut                     # 按节拍重新排时间 -> public/clips/*.mp4 和 src/clips.json
npm run music                   # 合成配乐 -> public/audio/test-cut.wav
npm run render                  # -> out/test-cut.mp4（1920×1080，60 fps）
```

`npm run studio` 可以在浏览器里一帧一帧看、改。

## 各部分做什么

- `scripts/record.mjs`：用 Playwright 驱动 Microsoft Edge（电脑自己的显卡）操作网站，用浏览器自己的 screencast 录每一帧。Edge 用真实的 1.5 倍缩放启动，画面是 2400×1350，推近按钮也清楚；拍的时候网页放慢到 0.4 倍（时钟、计时器、CSS 动画和视频一起慢），所以回到原速大约每秒 60 帧。同时记下鼠标的路径、点击，和要指出来的按钮的位置。
- `src/edit.json`：剪辑表。120 BPM，60 fps，一拍 30 帧，开头 1 秒引子后第 0 拍是重拍。每个镜头写“第几拍对应录像的第几秒”，也可以写事件（`"sphere+0.5"` = 双击球体后 0.5 秒），重新录了也不用改。
- `scripts/cut.py`：按剪辑表把录像排到节拍上。快进的部分把一帧时间里录到的几帧平均，得到真实的动态模糊；其他部分在相邻两帧之间过渡。快过 1.6 倍的地方，画面右上角会显示 FAST-FORWARD 和倍数。
- `scripts/music.py`：配乐全部用代码合成（没有采样，不用别人的音乐）。拨弦声用 Karplus-Strong，接近古筝，用都节音阶（D Eb G A Bb）；点击声、转场声和印章的重击都放在和画面同一拍上。
- `src/TestCut.jsx`、`src/kit.jsx`：画面。鼠标、点击波纹、聚光灯和说明框都按录像里记下的真实位置画。

## 规矩

- 画面上的数字都来自网页：626 个景点记录、5,479 个交通站点、26 个市町村、644 条记录（5 条合并，13 条不收，626 条上地图，6 类）。
- 字体就是网站的 IBM Plex Sans / Mono 和 Shippori Mincho（SIL Open Font License，授权在 `public/fonts/`）。
- 不提交的：`raw/`（录像原始帧，约 1 GB）、`public/clips/`、`public/audio/`、`out/`、`node_modules/`，都可以用上面的命令重新做出来。
