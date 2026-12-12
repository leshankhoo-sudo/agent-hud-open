# 京都市巴士资料：改了什么、删了什么、补了什么

对照：以前的资料（市交通局路线一览 + OpenStreetMap，提交 51bb643）→ 现在的资料（交通局自己的时刻表文件 GTFS-JP Kyoto_City_Bus_GTFS_2026_0013_01，有效期 2026-12-01 到 2027-03-31，从 ODPT 公共交通开放数据中心取得）。由 scripts/prepare_bus_odpt.py 生成，重跑结果相同。

## 总数

- 路线：105 → 121（新增 17，删除 1）
- 走法（方向和不同的停站顺序）：175 → 348；以前有 16 条路线没有路线图，现在每条都有
- 车站：707 → 715（新增 8，删除 0）
- 按上下车站算票价的路线：28 条，每一对车站都有票价（以前只给官方票价表的链接）

## 新增的路线

- **特4**（市バス特4号系統）：京都駅前～四条河原町～上賀茂神社～西賀茂車庫；2 种走法；运行日：每天
- **かわらまち・よるバス**（市バス臨4号系統）：河原町三条～京都駅；1 种走法；运行日：每天
- **特5**（市バス特5号系統）：京都駅前～岡崎公園 平安神宮～銀閣寺～岩倉；4 种走法；运行日：每天
- **臨18**（市バス臨18号系統）：パルスプラザ前～竹田駅～城南宮～東寺～四条大宮～二条駅；2 种走法；运行日：每天
- **特46**（市バス特46号系統）：西賀茂車庫前～二条駅～四条大宮～四条河原町～三条京阪；2 种走法；运行日：每天
- **特53**（市バス特53号系統）：京都外大前～西大路四条～北野白梅町～立命館大学；2 种走法；运行日：每天
- **ぎおん・よるバス**（市バス86号系統(ぎおんよるバス)）：祇園～四条河原町～四条烏丸～京都駅；1 种走法；运行日：每天
- **特南8**（市バス特南8号系統(往路)）：横大路車庫前～京阪中書島～伏見港公園；1 种走法；运行日：每天
- **西2(→西4)**（市バス西2D復路・西2B入→西4D往路号系統）：桂駅西口～西竹の里町～洛西バスターミナル；3 种走法；运行日：每天
- **西3(→特西4)**（市バス西3D復路~特西4D往路号系統）：桂駅西口～南福西町（竹林公園）～洛西バスターミナル；1 种走法；运行日：每天
- **西4(→西2)**（市バス西4D復路→西2D往路号系統）：ＪＲ桂川駅前～洛西バスターミナル～西竹の里町；1 种走法；运行日：每天
- **特西4(→西3)**（市バス特西4D復路→西3D往路号系統）：ＪＲ桂川駅前～南福西町（竹林公園）～洛西バスターミナル；1 种走法；运行日：每天
- **特西5(→西6)**（市バス特西5復路→特西6往路号系統）：洛西バスターミナル～京大桂キャンパス～桂坂中央；1 种走法；运行日：每天
- **西6(→特西5)**（市バス特西6復路→特西5往路号系統）：桂駅西口～京大桂キャンパス～桂坂中央；1 种走法；运行日：每天
- **特202**（市バス特202号系統(復路)）：九条車庫前～西大路駅～西大路四条～西ノ京円町；2 种走法；运行日：每天
- **特207**（市バス特207号系統）：九条車庫前～東寺～水族館～四条大宮；2 种走法；运行日：每天
- **臨時快速50**（市バス臨時快速50号系統）：京都駅前～二条城～北野天満宮；1 种走法；运行日：只在 12月25日

## 删除的路线

- **立命館**：时刻表里没有这个号码的车（市交通局路线一览里它是几条线的合并列表，车本身在快速202・立命館、快速205・立命館、立命館ダイレクト 里）

## 每个方向的停站顺序（以前的方向 → 现在最接近的走法）

- 完全一样：89 个方向
- 站和顺序一样，但现在是更长的一趟车的一段（例如环线的一半）：51 个方向（1、6、10、11、12、15、20、32、37、43、46、51、59、78、80、85、93、北1、西4、105、106、特18、特27、特37、EX100、EX101）
- 站名和顺序一样，只是在同一个站停两个站牌（例如京都駅前），或用同名的另一个站号（地下鉄九条駅前（大石橋））：21 个方向（3、58、70、86、202、204、205、206、207、208、特13、特71、特西5、快速202・立命館）
- 4　京都駅前 → 西賀茂車庫前（40 站）→ 京都駅前 → 西賀茂車庫前（38 站）：补上 神殿町、上賀茂松本町；删掉 東北園町、左京区総合庁舎前、松ヶ崎駅前、上賀茂小学校前（车不停这里）
- 4　西賀茂車庫前 → 京都駅前（38 站）→ 西賀茂車庫前 → 京都駅前（37 站）：补上 上賀茂松本町、神殿町；删掉 上賀茂小学校前、松ヶ崎駅前、左京区総合庁舎前（车不停这里）
- 5　京都駅前 → 岩倉操車場前（36 站）→ 京都駅前 → 岩倉操車場前（36 站）：补上 烏丸松原、四条烏丸（地下鉄四条駅）、四条高倉；删掉 五条高倉、河原町五条、河原町松原（车不停这里）
- 5　岩倉操車場前 → 京都駅前（35 站）→ 岩倉操車場前 → 京都駅前（35 站）：补上 四条高倉、四条烏丸（地下鉄四条駅）、烏丸松原；删掉 河原町松原、河原町五条、五条高倉（车不停这里）
- 18　パルスプラザ前 → 二条駅西口（29 站）→ 久我石原町 → 二条駅西口（28 站）：补上 久我石原町、菱妻神社前、久我、上鳥羽塔ノ森；删掉 パルスプラザ前、城南宮東口、竹田内畑町、竹田駅西口、城南宮（车不停这里）
- 18　二条駅西口 → 久我石原町（34 站）→ 二条駅西口 → 久我石原町（29 站）：补上 城南宮道；删掉 城南宮、竹田駅西口、竹田内畑町、城南宮東口、パルスプラザ前、国道赤池（车不停这里）
- 31　岩倉操車場前 → 四条烏丸（地下鉄四条駅）（30 站）→ 岩倉操車場前 → 四条烏丸（地下鉄四条駅）（30 站）：补上 東山仁王門
- 201　みぶ操車場前 → みぶ操車場前（33 站）→ みぶ操車場前 → みぶ操車場前（33 站）：补上 東山仁王門
- 202　九条車庫前 → 九条車庫前（47 站）→ 九条車庫前 → 九条車庫前（46 站）：改停同名的另一个站号 地下鉄九条駅前（大石橋）；补上 東山仁王門
- 203　錦林車庫前 → 錦林車庫前（46 站）→ 錦林車庫前 → 錦林車庫前（46 站）：补上 東山仁王門
- 206　北大路バスターミナル（地下鉄北大路駅） → 北大路バスターミナル（地下鉄北大路駅）（58 站）→ 北大路バスターミナル（地下鉄北大路駅） → 北大路バスターミナル（地下鉄北大路駅）（58 站）：补上 東山仁王門
- 西4　ＪＲ桂川駅前 → 洛西バスターミナル（8 站）→ 新林公団住宅前 → ＪＲ桂川駅前（15 站）：补上 新林公団住宅前、洛西高校前、境谷センター前、西竹の里町、東竹の里町、東竹の里橋
- 快速205・立命館　立命館大学前（キャンパス内） → 九条車庫前（16 站）→ 立命館大学前（キャンパス内） → 九条車庫前（16 站）：补上 立命館大学前
- 快速205・立命館　立命館大学前（キャンパス内） → 京都駅前（15 站）→ 立命館大学前（キャンパス内） → 京都駅前（15 站）：补上 立命館大学前

## 车站

- 新增 川田道（Kawatamichi）
- 新增 山科西野（Yamashina Nishino）
- 新增 山科団地（Yamashina Danchi）
- 新增 星の坂２番（Hoshinosaka 2 (Get off only at night)）
- 新增 星の坂３番（Hoshinosaka 3 (Get off only at night)）
- 新增 星の坂４番（Hoshinosaka 4 (Get off only at night)）
- 新增 星の坂５番（Hoshinosaka 5 (Get off only at night)）
- 新增 星の坂６番（Hoshinosaka 6 (Get off only at night)）
- 所有车站的位置改用交通局的站牌位置；路线图改用交通局的路线形状（简化到 4 m），每个站离路线最多 23 m

## 英文站名（改用交通局的英文）

- 府立医大病院前：Furitsu Idaibyoin-mae (Univ. Hospital / Kyoto Prefectural Univ. of Medicine) → Furitsu Idaibyoin-mae (University Hospital / Kyoto Prefectural University of Medicine)
- 府立大学前：Furitsu Daigaku-mae (Kyoto Prefectural Univ.) → Furitsu Daigaku-mae (Kyoto Prefectural University)
- 佛教大学前：Bukkyo Daigaku-mae (Bukkyo Univ.) → Bukkyo Daigaku-mae (Bukkyo University)
- 烏丸丸太町（地下鉄丸太町駅）：Karasuma Marutamachi → Karasuma Marutamachi (Subway Marutamachi Station)
- 竹田駅西口：Subway Takeda Station (Nishiguchi) → Takeda Station (Nishiguchi)
- 竹田駅東口：Subway Takeda Station (Higashiguchi) → Takeda Station (Higashiguchi)
- 立命館大学前：Ritsumeikan Daigaku-mae (Ritsumeikan Univ.) → Ritsumeikan Daigaku-mae (Ritsumeikan University)
- 龍谷大学前：Ryukoku Daigaku-mae (Ryukoku Univ.) → Ryukoku Daigaku-mae (Ryukoku University)
- 教育大学前：Kyoiku Daigaku-mae (Kyoto Univ. of Education) → Kyoiku Daigaku-mae (Kyoto University of Education)
- 京都先端科学大学前：Kyoto Sentankagaku Daigaku-mae (Kyoto Univ. of Advanced Science) → Kyoto Sentankagaku Daigaku-mae (Kyoto University of Advanced Science)
- 大覚寺：Daikakuji Temple → Daikakuji (Daikakuji Temple)
- 西京極運動公園前：Nishikyogoku Undokoen-mae (Nishikyogoku Athletic Park) → Nishikyogoku Undokoen-mae (Nishikyogoku Athletic and Sports Park)
- 京大正門前：Kyodai Seimon-mae (Kyoto Univ.) → Kyodai Seimon-mae (Kyoto University)
- ＪＲ長岡京駅（東口）：JR Nagaokakyo Station → JR Nagaokakyo Station (Higashiguchi)
- 同志社前：Doshisha-mae (Doshisha Univ.) → Doshisha-mae (Doshisha University)
- 京大病院前：Kyodai Byoin-mae (Kyoto Univ. Hospital) → Kyodai Byoin-mae (Kyoto University Hospital)
- 北大路バスターミナル（地下鉄北大路駅）：Kitaoji BusTerminal (Subway Kitaoji Station) → Kitaoji Bus Terminal (Subway Kitaoji Station)
- 南横大路（さすてな京都前）：Minami-Yokooji (SUSTAINA KYOTO) → Minami-Yokooji (Sustaina Kyoto-mae)
- 東竹の里橋：Higashi Takenosatohashi → Higashitakenosatohashi
- 京大桂キャンパス前：Kyodai Katsura Campus-mae (Kyoto Univ. Katsura Campus) → Kyodai Katsura Campus-mae (Kyoto University Katsura Campus)

## 票价

- 19：以前写“按站计价”，时刻表的票价规则里每一对站都是 ¥230，所以现在写一票价 ¥230
- 20：以前写“按站计价”，时刻表的票价规则里每一对站都是 ¥230，所以现在写一票价 ¥230
- 22：以前写“按站计价”，时刻表的票价规则里每一对站都是 ¥230，所以现在写一票价 ¥230
- 南3：以前写“按站计价”，时刻表的票价规则里每一对站都是 ¥230，所以现在写一票价 ¥230
- 南8：以前写“按站计价”，时刻表的票价规则里每一对站都是 ¥230，所以现在写一票价 ¥230
- 小孩票价：官方票价说明写“大人的一半，十円以下进位”，按这个算（¥230→¥120，¥500→¥250，¥190→¥100）
- 按站计价的路线：“Where to?” 和行程规划会显示那两个站之间的票价

## 特别日子

- 这些平日按星期日・假日的班表开：2026-12-29, 2026-12-30, 2026-12-31, 2027-01-01, 2027-01-11, 2027-02-11, 2027-02-23, 2027-03-22
- 每种走法都写上运行日（例如“只在 1月1日–3日”“每天，1月1日–3日除外”“只在平日”），只在某些日子开的走法收在“Less frequent ways”里

## 没有改的

- 路线说明（经由）、市交通局的路线页面链接：以前有的照旧；新路线用时刻表的行先（目的地）显示，市交通局没有它们的页面，所以没有链接
- 地图上的车站点和巴士站的连结（按站名）照旧；新车站没有地图上的点，用站牌的位置来找
