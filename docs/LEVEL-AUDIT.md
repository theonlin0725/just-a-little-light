# 60 关融合改版审查表

> 来源：`node scripts/audit-levels.mjs --md`（经典 1–19 + 光学 20–60）。

| # | 关卡 | 类型 | 章节 | 机制 | 关键指标 |
|---|---|---|---|---|---|
| 1 | 初次投光 | classic | classic | 单光源·单侧 | 解区 71460 · 窗 ∞ |
| 2 | 一线天 | classic | classic | 单光源·单侧 | 解区 40824 · 窗 ∞ |
| 3 | 双星 | classic | classic | 单光源·单侧 | 解区 28440 · 窗 ∞ |
| 4 | 走影 | classic | classic | 单光源·单侧·移动 | 解区 28800 · 窗 3.0s |
| 5 | 摆渡 | classic | classic | 单光源·单侧·移动 | 解区 18432 · 窗 3.0s |
| 6 | 双摆 | classic | classic | 单光源·单侧·移动 | 解区 5652 · 窗 3.0s |
| 7 | 潮汐 | classic | classic | 单光源·单侧·移动 | 解区 5724 · 窗 3.0s |
| 8 | 呼吸 | classic | classic | 单光源·单侧·干扰 | 解区 10368 · 窗 3.0s |
| 9 | 巡夜 | classic | classic | 单光源·单侧·干扰 | 解区 2232 · 窗 3.0s |
| 10 | 心电 | classic | classic | 单光源·单侧·干扰·移动 | 解区 10008 · 窗 3.0s |
| 11 | 双生 | classic | classic | 双光源·单侧 | 解区 3276 · 窗 ∞ |
| 12 | 两仪 | classic | classic | 双光源·单侧·双照 | 解区 61740 · 窗 ∞ |
| 13 | 交辉 | classic | classic | 双光源·单侧·双照 | 解区 4068 · 窗 ∞ |
| 14 | 合流 | classic | classic | 双光源·单侧·移动 | 解区 8748 · 窗 3.0s |
| 15 | 双岸 | classic | classic | 单光源·双侧 | 解区 147204 · 窗 ∞ |
| 16 | 双门 | classic | classic | 单光源·双侧 | 解区 47376 · 窗 ∞ |
| 17 | 潮间带 | classic | classic | 单光源·双侧·移动 | 解区 89568 · 窗 3.0s |
| 18 | 双灯双岸 | classic | classic | 双光源·双侧 | 解区 35892 · 窗 ∞ |
| 19 | 两岸尽明 | classic | classic | 双光源·双侧·干扰·移动 | 解区 64584 · 窗 3.0s |
| 20 | 初折 | beam | optics | 光学·引导 | solution 1 步 |
| 21 | 直角两折 | beam | optics | 光学·引导 | solution 2 步 |
| 22 | 一分为二 | beam | optics | 光学·引导 | solution 1 步 |
| 23 | 初染丹砂 | beam | optics | 光学·滤镜·引导 | solution 1 步 |
| 24 | 辨色截断 | beam | optics | 光学·双光源·滤镜·引导 | solution 2 步 |
| 25 | 叩门 | beam | optics | 光学·机关·引导 | solution 3 步 |
| 26 | 彩锁长明 | beam | optics | 光学·滤镜·机关·引导 | solution 3 步 |
| 27 | 移轨借光 | beam | optics | 光学·机关·引导 | solution 2 步 |
| 28 | 拨云寻向 | beam | optics | 光学·引导 | solution 1 步 |
| 29 | 虹现三色 | beam | optics | 光学·引导 | solution 1 步 |
| 30 | 双星合紫 | beam | optics | 光学·双光源·合光·引导 | solution 1 步 |
| 31 | 各赴一岸 | beam | paths | 光学·双光源·滤镜 | solution 3 步 |
| 32 | 镜背避暗 | beam | paths | 光学 | solution 2 步 |
| 33 | 先分后染 | beam | paths | 光学·滤镜 | solution 3 步 |
| 34 | 熔金生橙 | beam | paths | 光学·合光 | solution 2 步 |
| 35 | 双门候影 | beam | paths | 光学·机关·动板 | solution 5 步 |
| 36 | 调角染光 | beam | relay | 光学·滤镜 | solution 3 步 |
| 37 | 双角渡影 | beam | relay | 光学·双光源·滤镜·动板 | solution 4 步 |
| 38 | 彩盾迷津 | beam | relay | 光学·双光源·滤镜·机关 | solution 6 步 |
| 39 | 扫光启闸 | beam | relay | 光学·机关 | solution 3 步 |
| 40 | 机关密室 | beam | relay | 光学·滤镜·机关·动板 | solution 5 步 |
| 41 | 翠羽合绿 | beam | spectrum | 光学·合光·机关 | solution 3 步 |
| 42 | 殊途同归 | beam | spectrum | 光学·滤镜·机关 | solution 3 步 |
| 43 | 双灯融光 | beam | spectrum | 光学·双光源·滤镜·合光·机关·动板 | solution 5 步 |
| 44 | 拨虹分彩 | beam | spectrum | 光学 | solution 1 步 |
| 45 | 三折定角 | beam | spectrum | 光学·滤镜·动板 | solution 3 步 |
| 46 | 三原色殿 | beam | orbit | 光学·双光源·滤镜 | solution 4 步 |
| 47 | 璇玑转影 | beam | orbit | 光学·滤镜·机关 | solution 4 步 |
| 48 | 破晓前夜 | beam | orbit | 光学·滤镜·机关·动板 | solution 6 步 |
| 49 | 三折穿云 | beam | orbit | 光学 | solution 2 步 |
| 50 | 霓虹双合 | beam | orbit | 光学·双光源·合光 | solution 2 步 |
| 51 | 同晶异路 | beam | bridge | 光学·双光源·滤镜 | solution 4 步 |
| 52 | 破盾启门 | beam | bridge | 光学·滤镜·机关·动板 | solution 6 步 |
| 53 | 镜门合紫 | beam | bridge | 光学·滤镜·合光·机关 | solution 7 步 |
| 54 | 风过回廊 | beam | bridge | 光学 | solution 2 步 |
| 55 | 三折虹桥 | beam | bridge | 光学·合光·机关·动板 | solution 3 步 |
| 56 | 折分三星 | beam | finale | 光学 | solution 3 步 |
| 57 | 一守一行 | beam | finale | 光学·双光源·滤镜·机关·动板 | solution 5 步 |
| 58 | 紫殿长明 | beam | finale | 光学·双光源·滤镜·合光·机关 | solution 5 步 |
| 59 | 七彩回廊 | beam | finale | 光学·合光·机关 | solution 2 步 |
| 60 | 万象归光 | beam | finale | 光学·双光源·滤镜·合光·机关 | solution 8 步 |
