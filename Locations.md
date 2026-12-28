# 地图点位与署名

[回到总目录](README.md)

Map data from [Open GTA 6 Map (fbritoferreira)](https://github.com/fbritoferreira/gta6), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Copyright (c) 2026 fbritoferreira and contributors.

数据固定在 [79416f5](https://github.com/fbritoferreira/gta6/tree/79416f554b6412a4438cdbde24302a6b7cd28945/public/data)。[上游许可与免责说明](data/MapLicense.txt)适用于有关数据。这里的改编点位、分类、区域锚点和分区也按 CC BY 4.0 提供。许可不覆盖其他权利人的标志、游戏画面和地图原画。

10,240 个活动与收集坐标，外加 859 个社区命名地标。地标从 places.json 的 1,019 条记录中剔除了标明未核实的项目、已合并项和邻近同名候选，用 landmark 标记。以下为示意定位，非逐点实测。

## 使用方式

在 [Pins.json](data/Pins.json) 中按稳定编号 id 或地点英文名 name 搜索。kind 对应 [分类](data/Categories.json)。x 向右增加，y 向下增加，1 单位约 32 米。换算游戏坐标时使用 X = 32x − 16384、Y = 16384 − 32y。手册网格从 (150, 200) 开始，每格边长 50，列 A–J、行 1–12。坐标为游戏世界内的参考值。

area 缺失时按邻近区域锚点补全，near 是相对社区地标的估算方位。cue 从社区原文提取中文检索词，detail 保留可用的原说明。zones 表示可能范围。ultimate 标记仅指上游已知的终极版独有记录。部分地名为便于搜索的译名。

7,068 个地点有中文线索。关键词只表示原文提到的物件、环境或条件，不能推断全部物品都在该位置。水下深度沿用社区估计值，速度和距离条件保留原文单位。地标编号搜索不分大小写，输入完整编号可避免混入前缀相同的地点。

在[地点索引](https://zuomian726.github.io/gta6-handbook/#atlas)展开“按线索查找”，或直接查看[收藏卡与屋顶](https://zuomian726.github.io/gta6-handbook/#atlas?kind=card&q=屋顶)、[书刊与货架](https://zuomian726.github.io/gta6-handbook/#atlas?kind=magazine&q=货架)、[水下金币](https://zuomian726.github.io/gta6-handbook/#atlas?kind=doubloon&q=水下)、[前空翻挑战](https://zuomian726.github.io/gta6-handbook/#atlas?kind=stunt&q=前空翻)。

原始数据经过字段筛选、地点编号加前缀、取整、分组、补充中文分类及地标提示。Pins.json 去掉截图路径、现实地址和标志。另在 [FieldGuide.json](data/FieldGuide.json) 整理图鉴、款式、配色、实景照片与商品图的外部链接、尺寸和校验值。target 对应地图，points 列出同一车型的多个地点。图鉴点位还收录部分仅有来源地图的新线索，网页按同一上游的 [海岸线、地表、道路、铁路和路号](https://github.com/fbritoferreira/gta6/tree/79416f554b6412a4438cdbde24302a6b7cd28945/public/data)重新绘制。上游依据游戏和可打印地图标绘，本站简化坐标、分组压缩并调整图层样式，改编数据继续按 CC BY 4.0 署名。未使用原图瓦片或游戏截图。社区坐标可能有重复候选、缺漏或随机刷新的情况。收集计数以游戏为准。

查找定点跳伞时，请在 basejump 类中按 type 区分 25 个挑战与 61 条降落伞拾取记录。冥想地点也可能对应两个角色的独立进度。具体目标见[完成度](Goals.md)。

## 分类统计

| 大类 | 中文名 | kind | 候选点位 |
| --- | --- | --- | --- |
| 收集 | 火烈鸟 | flamingo | 132 |
| 收集 | 收藏卡 | card | 596 |
| 收集 | 储物箱 | scoop | 419 |
| 收集 | 扫描点 | waink | 127 |
| 收集 | 杂志与书刊 | magazine | 202 |
| 活动 | 冥想点 | meditation | 11 |
| 收集 | 水下发现 | underwater | 33 |
| 收集 | 播放列表 | playlist | 7 |
| 活动 | 篮球架 | hoop | 100 |
| 活动 | 布雷特目标 | bret | 15 |
| 活动 | 特技飞跃 | stunt | 130 |
| 活动 | 比赛 | race | 56 |
| 活动 | 无人机计时 | drone | 42 |
| 活动 | 靶场 | range | 15 |
| 活动 | 电玩与球类 | arcade | 51 |
| 行动 | 帮派据点 | gang | 41 |
| 行动 | 银行与金库 | bank | 22 |
| 行动 | 橱窗行动 | smash | 35 |
| 行动 | 小店 | store | 87 |
| 行动 | 收货与喷漆 | fence | 36 |
| 行动 | 泰隆委托 | kittylab | 20 |
| 收集 | 黄色补给箱 | loot | 1154 |
| 收集 | 金币 | doubloon | 90 |
| 收集 | 奢华腕表 | watch | 45 |
| 收集 | 服饰与装备 | clothing | 123 |
| 其他 | 彩蛋 | easteregg | 332 |
| 其他 | 其他地点 | other | 87 |
| 收集 | 隐藏包裹 | package | 441 |
| 收集 | 陨石碎片 | meteorite | 327 |
| 收集 | 宝藏套组 | treasure | 44 |
| 收集 | 漂流瓶 | bottle | 6 |
| 收集 | 换书点 | bookswap | 8 |
| 收集 | 壁画 | mural | 5 |
| 收集 | 街头艺术 | streetart | 112 |
| 收集 | 特殊载具 | vehicle | 1008 |
| 活动 | 穿桥特技 | bridge | 202 |
| 活动 | 侧飞特技 | knife | 40 |
| 活动 | 跳伞与伞具 | basejump | 86 |
| 活动 | 钓鱼点 | fishing | 39 |
| 活动 | 动物与狩猎 | hunting | 110 |
| 活动 | 随机事件 | event | 1219 |
| 行动 | 保险箱 | safe | 341 |
| 行动 | 可拖动提款机 | towatm | 121 |
| 行动 | 贷款门店 | payday | 7 |
| 行动 | 武器拾取点 | weapon | 387 |
| 地点 | 住所与车库 | safehouse | 28 |
| 地点 | 商店与服务 | shop | 635 |
| 地点 | 餐饮与夜生活 | food | 521 |
| 地点 | 旅馆 | hotel | 28 |
| 地点 | 交通设施 | transport | 586 |
| 地点 | 公共机构 | civic | 129 |
| 地点 | 休闲运动 | leisure | 75 |
| 地点 | 自然风光 | nature | 51 |
| 地点 | 城镇与地标 | building | 535 |
