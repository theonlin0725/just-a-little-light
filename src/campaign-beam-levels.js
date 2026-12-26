// 主线 20–60 关（共 41 关）光学折反篇数据。
//
// 6 大模块：
//   1. prism    棱镜折反  (Lv 20–26, 7 关)
//   2. filter   滤镜染光  (Lv 27–33, 7 关)
//   3. gate     机关联动  (Lv 34–40, 7 关)
//   4. aim      摇杆控向  (Lv 41–47, 7 关)
//   5. spectrum 色散合光  (Lv 48–54, 7 关)
//   6. finale   万象终章  (Lv 55–60, 6 关)
//
// 约束：
//   * 全部 41 关 timeLimit === 0（无倒计时突然失败，保留 3s 保持 + 0.8s 断光宽限）
//   * 所有可拖动元件与目标均严格落在 PLAY_BOUNDS { x0:24, y0:202, x1:696, y1:1106 } 内，
//     与底部 5 键交互栏热区（y >= 1128）保留 >= 22px 间距
//   * 每关附带 solution 步骤数组，供 tests/playthrough60.test.mjs 做真实通关回归

import { COLOR } from './optics.js';

const W = 720;
const H = 1280;
const bounds = { x0: 0, y0: 0, x1: W, y1: H };

const rect = (x, y, w, h) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

const block = (id, x, y, w, h, extra = {}) => ({ id, poly: rect(x, y, w, h), ...extra });
const door = (id, x, y, w, h, doorLabel = '门') => block(id, x, y, w, h, { isDoor: true, doorLabel });
const tutorial = (steps) => ({ steps });

// 常用坐标辅助（dispersion 默认红 -25°、黄 0°、蓝 +25°）
const T25 = Math.tan((25 * Math.PI) / 180); // 0.4663076581549986

export const CAMPAIGN_CHAPTERS = [
  { id: 'classic', name: '投影初章', range: [1, 19] },
  { id: 'optics', name: '光学入门', range: [20, 30] },
  { id: 'paths', name: '分路', range: [31, 35] },
  { id: 'relay', name: '联动', range: [36, 40] },
  { id: 'spectrum', name: '汇色', range: [41, 45] },
  { id: 'orbit', name: '星轨', range: [46, 50] },
  { id: 'bridge', name: '虹桥', range: [51, 55] },
  { id: 'finale', name: '万象', range: [56, 60] },
];

const SOURCE = [
  /* ==================== 模块一 · 棱镜折反（Lv 20–26） ==================== */
  {
    id: 20,
    key: 'beam-prism',
    name: '初折',
    chapter: 'prism',
    tier: 5,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 18,
    hint: '拖动 45° 棱镜到光路上，让白光向上偏折绕过石墙。',
    bounds,
    lights: [{ id: 'l0', x: 120, y: 640, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [block('wall', 460, 620, 40, 200)],
    prisms: [{ id: 'p0', kind: 'deflect45L', x: 360, y: 820, angle: 0, r: 30, draggable: true }],
    filters: [],
    combiners: [],
    gates: [],
    crystals: [{ id: 'c0', x: 600, y: 400, r: 26, requiredColor: COLOR.WHITE, acceptAny: true }],
    snapPoints: [{ x: 360, y: 640 }],
    tutorial: tutorial([
      {
        toast: '拖动棱镜进框，完成 1 次折射',
        dashedZones: [{ id: 'z0', x: 360, y: 640, r: 36, snapRadius: 24, acceptId: 'p0' }],
        gesture: { id: 'p0', to: { x: 360, y: 640 } },
        completeWhen: 'any:inZone:p0:z0|allLit',
      },
      { toast: '水晶亮了，保持 3 秒过关', completeWhen: 'allLit' },
    ]),
    solution: [{ move: 'p0', x: 360, y: 640 }],
  },

  {
    id: 21,
    key: 'beam-prism-2',
    name: '直角两折',
    chapter: 'prism',
    tier: 5,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 24,
    hint: '90° 棱镜把光拐直角，再用 45° 棱镜接力完成 2 次折反。',
    bounds,
    lights: [{ id: 'l0', x: 160, y: 960, angle: -90, color: COLOR.WHITE, draggable: false }],
    blocks: [
      block('ceiling', 110, 430, 320, 36),
      block('midwall', 320, 690, 40, 290),
      block('stopwall', 540, 540, 36, 120),
    ],
    prisms: [
      { id: 'p0', kind: 'reflect90', x: 250, y: 820, angle: -45, r: 30, draggable: true },
      { id: 'p1', kind: 'deflect45L', x: 450, y: 760, angle: 0, r: 30, draggable: true },
    ],
    filters: [],
    combiners: [],
    gates: [],
    crystals: [{ id: 'c0', x: 600, y: 400, r: 26, requiredColor: COLOR.WHITE, acceptAny: true }],
    snapPoints: [{ x: 160, y: 580 }, { x: 420, y: 580 }],
    tutorial: tutorial([
      {
        toast: '先拖 90° 棱镜进框，把光右拐',
        dashedZones: [{ id: 'z0', x: 160, y: 580, r: 36, snapRadius: 24, acceptId: 'p0' }],
        gesture: { id: 'p0', to: { x: 160, y: 580 } },
        completeWhen: 'any:inZone:p0:z0|allLit',
      },
      {
        toast: '再拖 45° 棱镜接力，二次折射亮晶',
        dashedZones: [{ id: 'z1', x: 420, y: 580, r: 36, snapRadius: 24, acceptId: 'p1' }],
        gesture: { id: 'p1', to: { x: 420, y: 580 } },
        completeWhen: 'any:inZone:p1:z1|allLit',
      },
      { toast: '两折贯通！保持 3 秒过关', completeWhen: 'allLit' },
    ]),
    solution: [
      { move: 'p0', x: 160, y: 580 },
      { move: 'p1', x: 420, y: 580 },
    ],
  },

  {
    id: 22,
    key: 'beam-prism-z',
    name: 'Z 字回廊',
    chapter: 'prism',
    tier: 5,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 18,
    hint: '先用右偏 45° 棱镜把光向下折穿出缺口，再用左偏 45° 棱镜拉平射向水晶。',
    bounds,
    lights: [{ id: 'l0', x: 100, y: 460, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [
      block('wallMid', 350, 310, 40, 230),
      block('wallTopRight', 480, 310, 40, 310),
      block('wallBot', 200, 740, 360, 36),
    ],
    prisms: [
      { id: 'p0', kind: 'deflect45R', x: 180, y: 880, angle: 0, r: 30, draggable: true },
      { id: 'p1', kind: 'deflect45L', x: 380, y: 880, angle: 0, r: 30, draggable: true },
    ],
    filters: [],
    combiners: [],
    gates: [],
    crystals: [{ id: 'c0', x: 620, y: 680, r: 28, requiredColor: COLOR.WHITE, acceptAny: true }],
    snapPoints: [{ x: 240, y: 460 }, { x: 460, y: 680 }],
    tutorial: null,
    solution: [
      { move: 'p0', x: 240, y: 460 },
      { move: 'p1', x: 460, y: 680 },
    ],
  },

  {
    id: 23,
    key: 'beam-prism-back',
    name: '镜背避暗',
    chapter: 'prism',
    tier: 5,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 22,
    hint: '90° 棱镜只有亮银面反光，暗背会吸光！选对朝向的两镜完成上折再右折。',
    bounds,
    lights: [{ id: 'l0', x: 120, y: 780, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [
      block('wallR', 440, 620, 36, 260),
      block('wallTop', 180, 340, 220, 36),
    ],
    prisms: [
      // p0: 右(0°)→上(-90°)，mirror angle=135°
      { id: 'p0', kind: 'reflect90', x: 240, y: 940, angle: 135, r: 30, draggable: true },
      // p1: 上(-90°)→右(0°)，mirror angle=-45°
      { id: 'p1', kind: 'reflect90', x: 380, y: 940, angle: -45, r: 30, draggable: true },
      // p_decoy: 背面朝右入射光，放错会被吸收
      { id: 'p2', kind: 'reflect90', x: 540, y: 940, angle: -45, r: 30, draggable: true },
    ],
    filters: [],
    combiners: [],
    gates: [],
    crystals: [{ id: 'c0', x: 600, y: 480, r: 28, requiredColor: COLOR.WHITE, acceptAny: true }],
    snapPoints: [{ x: 300, y: 780 }, { x: 300, y: 480 }],
    tutorial: null,
    solution: [
      { move: 'p0', x: 300, y: 780 },
      { move: 'p1', x: 300, y: 480 },
    ],
  },

  {
    id: 24,
    key: 'beam-prism-3',
    name: '三折穿云',
    chapter: 'prism',
    tier: 5,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 24,
    hint: '三面 U 型石室开口在右侧：用 3 颗 90° 棱镜完成「右→下→左」三次折反绕入！',
    bounds,
    lights: [{ id: 'l0', x: 130, y: 960, angle: -90, color: COLOR.WHITE, draggable: false }],
    blocks: [
      block('fortLeft', 230, 480, 36, 400),
      block('fortTop', 230, 480, 260, 36),
      block('fortBot', 230, 844, 260, 36),
    ],
    prisms: [
      { id: 'p0', kind: 'reflect90', x: 240, y: 990, angle: -45, r: 30, draggable: true },
      { id: 'p1', kind: 'reflect90', x: 360, y: 990, angle: 45, r: 30, draggable: true },
      { id: 'p2', kind: 'reflect90', x: 480, y: 990, angle: 135, r: 30, draggable: true },
    ],
    filters: [],
    combiners: [],
    gates: [],
    crystals: [{ id: 'c0', x: 360, y: 740, r: 28, requiredColor: COLOR.WHITE, acceptAny: true }],
    snapPoints: [{ x: 130, y: 360 }, { x: 590, y: 360 }, { x: 590, y: 740 }],
    tutorial: null,
    solution: [
      { move: 'p0', x: 130, y: 360 },
      { move: 'p1', x: 590, y: 360 },
      { move: 'p2', x: 590, y: 740 },
    ],
  },

  {
    id: 25,
    key: 'beam-splitter-1',
    name: '一分为二',
    chapter: 'prism',
    tier: 6,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 16,
    hint: '把菱形分光棱镜拖进光路，白光会一拆为二同时点亮两颗水晶。',
    bounds,
    lights: [{ id: 'l0', x: 110, y: 660, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [],
    prisms: [{ id: 'p0', kind: 'splitter', x: 340, y: 880, angle: -45, r: 30, draggable: true }],
    filters: [],
    combiners: [],
    gates: [],
    crystals: [
      { id: 'c0', x: 340, y: 340, r: 28, requiredColor: COLOR.WHITE, acceptAny: true },
      { id: 'c1', x: 610, y: 660, r: 28, requiredColor: COLOR.WHITE, acceptAny: true },
    ],
    snapPoints: [{ x: 340, y: 660 }],
    tutorial: tutorial([
      {
        toast: '拖分光棱镜进框，一束拆两束',
        dashedZones: [{ id: 'z0', x: 340, y: 660, r: 38, snapRadius: 24, acceptId: 'p0' }],
        gesture: { id: 'p0', to: { x: 340, y: 660 } },
        completeWhen: 'any:inZone:p0:z0|allLit',
      },
      { toast: '双晶齐亮！稳住 3 秒过关', completeWhen: 'allLit' },
    ]),
    solution: [{ move: 'p0', x: 340, y: 660 }],
  },

  {
    id: 26,
    key: 'beam-splitter-relay',
    name: '折分双星',
    chapter: 'prism',
    tier: 6,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 26,
    hint: '分光棱镜一路直穿右侧水晶；向上分出的光束再经一次分光与右折，点亮三颗水晶！',
    bounds,
    lights: [{ id: 'l0', x: 110, y: 740, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [
      block('midWall', 330, 570, 34, 120),
      block('topWall', 330, 300, 34, 140),
    ],
    prisms: [
      // p0 分光：右→直穿(c0) + 上(240,520)
      { id: 'p0', kind: 'splitter', x: 180, y: 950, angle: -45, r: 30, draggable: true },
      // p1 分光：上→直穿(c2) + 右(540,520)
      { id: 'p1', kind: 'splitter', x: 340, y: 950, angle: -45, r: 30, draggable: true },
      // p2 右→上 (135°) 命中 c1
      { id: 'p2', kind: 'reflect90', x: 500, y: 950, angle: 135, r: 30, draggable: true },
    ],
    filters: [],
    combiners: [],
    gates: [],
    crystals: [
      { id: 'c0', x: 610, y: 740, r: 26, requiredColor: COLOR.WHITE, acceptAny: true },
      { id: 'c1', x: 540, y: 300, r: 26, requiredColor: COLOR.WHITE, acceptAny: true },
      { id: 'c2', x: 240, y: 280, r: 26, requiredColor: COLOR.WHITE, acceptAny: true },
    ],
    snapPoints: [{ x: 240, y: 740 }, { x: 240, y: 520 }, { x: 540, y: 520 }],
    tutorial: null,
    solution: [
      { move: 'p0', x: 240, y: 740 },
      { move: 'p1', x: 240, y: 520 },
      { move: 'p2', x: 540, y: 520 },
    ],
  },

  /* ==================== 模块二 · 滤镜染光（Lv 27–33） ==================== */
  {
    id: 27,
    key: 'beam-filter-1',
    name: '初染丹砂',
    chapter: 'filter',
    tier: 6,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 15,
    hint: '白光点不亮红水晶，把红滤镜 △ 拖进光路染色。',
    bounds,
    lights: [{ id: 'l0', x: 120, y: 620, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [],
    prisms: [],
    filters: [{ id: 'f0', color: COLOR.RED, x: 340, y: 820, r: 28, draggable: true }],
    combiners: [],
    gates: [],
    crystals: [{ id: 'c0', x: 590, y: 620, r: 28, requiredColor: COLOR.RED }],
    snapPoints: [{ x: 340, y: 620 }],
    tutorial: tutorial([
      {
        toast: '白光亮不了红晶：拖红滤镜进框',
        dashedZones: [{ id: 'z0', x: 340, y: 620, r: 36, snapRadius: 24, acceptId: 'f0' }],
        gesture: { id: 'f0', to: { x: 340, y: 620 } },
        completeWhen: 'any:inZone:f0:z0|crystal:c0:lit',
      },
      { toast: '同色光才点亮！保持 3 秒', completeWhen: 'allLit' },
    ]),
    solution: [{ move: 'f0', x: 340, y: 620 }],
  },

  {
    id: 28,
    key: 'beam-filter-2',
    name: '辨色截断',
    chapter: 'filter',
    tier: 6,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 22,
    hint: '按形状和颜色对号入座；异色滤镜叠在同一路会把光吸收截断。',
    bounds,
    lights: [
      { id: 'l0', x: 120, y: 480, angle: 0, color: COLOR.WHITE, draggable: false },
      { id: 'l1', x: 120, y: 720, angle: 0, color: COLOR.WHITE, draggable: false },
    ],
    blocks: [],
    prisms: [],
    filters: [
      { id: 'f_blue', color: COLOR.BLUE, x: 220, y: 930, r: 28, draggable: true },
      { id: 'f_yellow', color: COLOR.YELLOW, x: 360, y: 930, r: 28, draggable: true },
      { id: 'f_red', color: COLOR.RED, x: 500, y: 930, r: 28, draggable: true },
    ],
    combiners: [],
    gates: [],
    crystals: [
      { id: 'c0', x: 600, y: 480, r: 28, requiredColor: COLOR.BLUE },
      { id: 'c1', x: 600, y: 720, r: 28, requiredColor: COLOR.YELLOW },
    ],
    snapPoints: [{ x: 360, y: 480 }, { x: 360, y: 720 }],
    tutorial: tutorial([
      {
        toast: '按图形配对：拖蓝滤镜 ◇ 进上框',
        dashedZones: [{ id: 'z0', x: 360, y: 480, r: 36, snapRadius: 24, acceptId: 'f_blue' }],
        gesture: { id: 'f_blue', to: { x: 360, y: 480 } },
        completeWhen: 'any:inZone:f_blue:z0|crystal:c0:lit',
      },
      {
        toast: '再拖黄滤镜 ✦ 进下框（红是干扰）',
        dashedZones: [{ id: 'z1', x: 360, y: 720, r: 36, snapRadius: 24, acceptId: 'f_yellow' }],
        gesture: { id: 'f_yellow', to: { x: 360, y: 720 } },
        completeWhen: 'any:inZone:f_yellow:z1|crystal:c1:lit',
      },
      { toast: '双色齐亮！保持 3 秒过关', completeWhen: 'allLit' },
    ]),
    solution: [
      { move: 'f_blue', x: 360, y: 480 },
      { move: 'f_yellow', x: 360, y: 720 },
    ],
  },

  {
    id: 29,
    key: 'beam-filter-split',
    name: '先分后染',
    chapter: 'filter',
    tier: 7,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 18,
    hint: '先放滤镜再分光会让两路变成同一色；先用白光分光，再分别染色！',
    bounds,
    lights: [{ id: 'l0', x: 110, y: 620, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [],
    prisms: [{ id: 'p0', kind: 'splitter', x: 220, y: 920, angle: -45, r: 30, draggable: true }],
    filters: [
      { id: 'f_red', color: COLOR.RED, x: 360, y: 920, r: 28, draggable: true },
      { id: 'f_blue', color: COLOR.BLUE, x: 500, y: 920, r: 28, draggable: true },
    ],
    combiners: [],
    gates: [],
    crystals: [
      { id: 'c0', x: 300, y: 340, r: 28, requiredColor: COLOR.RED },
      { id: 'c1', x: 600, y: 620, r: 28, requiredColor: COLOR.BLUE },
    ],
    snapPoints: [{ x: 300, y: 620 }, { x: 300, y: 480 }, { x: 460, y: 620 }],
    tutorial: null,
    solution: [
      { move: 'p0', x: 300, y: 620 },
      { move: 'f_red', x: 300, y: 480 },
      { move: 'f_blue', x: 460, y: 620 },
    ],
  },

  {
    id: 30,
    key: 'beam-filter-fold',
    name: '红折绕壁',
    chapter: 'filter',
    tier: 7,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 22,
    hint: '用两颗 90° 棱镜绕过中央隔断，再挂上红滤镜点亮红水晶。',
    bounds,
    lights: [{ id: 'l0', x: 110, y: 400, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [
      block('wallA', 300, 320, 36, 300),
      block('wallB', 420, 440, 36, 240),
    ],
    prisms: [
      // 右→下: angle 45°
      { id: 'p0', kind: 'reflect90', x: 180, y: 920, angle: 45, r: 30, draggable: true },
      // 下→右: angle -135°? Wait: d_in=(0,1), d_out=(1,0), d_out-d_in=(1,-1) angle=-45°, mirror=-135°
      { id: 'p1', kind: 'reflect90', x: 340, y: 920, angle: -135, r: 30, draggable: true },
    ],
    filters: [{ id: 'f_red', color: COLOR.RED, x: 520, y: 920, r: 28, draggable: true }],
    combiners: [],
    gates: [],
    crystals: [{ id: 'c0', x: 610, y: 760, r: 28, requiredColor: COLOR.RED }],
    snapPoints: [{ x: 200, y: 400 }, { x: 200, y: 760 }, { x: 520, y: 760 }],
    tutorial: null,
    solution: [
      { move: 'p0', x: 200, y: 400 },
      { move: 'p1', x: 200, y: 760 },
      { move: 'f_red', x: 520, y: 760 },
    ],
  },

  {
    id: 31,
    key: 'beam-filter-tracks',
    name: '蓝黄双轨',
    chapter: 'filter',
    tier: 7,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 28,
    hint: '白光居中向上分光后分走左右两轨，各经一次折反并挂上蓝、黄滤镜亮双晶。',
    bounds,
    lights: [{ id: 'l0', x: 360, y: 880, angle: -90, color: COLOR.WHITE, draggable: false }],
    blocks: [
      block('capL', 200, 460, 36, 170),
      block('capR', 484, 460, 36, 170),
    ],
    prisms: [
      // 分光: 上(-90°) -> 直穿 + 右(0°) across -45°
      { id: 'p0', kind: 'splitter', x: 160, y: 980, angle: -45, r: 30, draggable: true },
      // 左上角: 上(-90°) -> 左(180°): d_out-d_in=(-1,1) => 135°, mirror = 45°
      { id: 'p1', kind: 'reflect90', x: 280, y: 980, angle: 45, r: 30, draggable: true },
      // 右上折: 右(0°) -> 上(-90°): d_out-d_in=(-1,-1) => -135°, mirror = 135°
      { id: 'p2', kind: 'reflect90', x: 440, y: 980, angle: 135, r: 30, draggable: true },
    ],
    filters: [
      { id: 'f_blue', color: COLOR.BLUE, x: 160, y: 800, r: 28, draggable: true },
      { id: 'f_yellow', color: COLOR.YELLOW, x: 560, y: 800, r: 28, draggable: true },
    ],
    combiners: [],
    gates: [],
    crystals: [
      { id: 'c0', x: 120, y: 380, r: 28, requiredColor: COLOR.BLUE },
      { id: 'c1', x: 580, y: 340, r: 28, requiredColor: COLOR.YELLOW },
    ],
    snapPoints: [
      { x: 360, y: 660 },
      { x: 360, y: 380 },
      { x: 580, y: 660 },
      { x: 260, y: 380 },
      { x: 580, y: 500 },
    ],
    tutorial: null,
    solution: [
      { move: 'p0', x: 360, y: 660 },
      { move: 'p1', x: 360, y: 380 },
      { move: 'p2', x: 580, y: 660 },
      { move: 'f_blue', x: 260, y: 380 },
      { move: 'f_yellow', x: 580, y: 500 },
    ],
  },

  {
    id: 32,
    key: 'beam-filter-3fold',
    name: '三折绯光',
    chapter: 'filter',
    tier: 7,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 28,
    hint: '先染红再折反或折反后再染红都行——用 3 颗棱镜穿双隔断，把红光送入深处红晶。',
    bounds,
    lights: [{ id: 'l0', x: 110, y: 340, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [
      block('mid1', 120, 480, 340, 34),
      block('mid2', 260, 660, 360, 34),
    ],
    prisms: [
      // 右→下: 45°
      { id: 'p0', kind: 'reflect90', x: 160, y: 960, angle: 45, r: 30, draggable: true },
      // 下→左: 135°
      { id: 'p1', kind: 'reflect90', x: 280, y: 960, angle: 135, r: 30, draggable: true },
      // 左→下: d_in=(-1,0), d_out=(0,1), d_out-d_in=(1,1)=>45°, mirror=-45°
      { id: 'p2', kind: 'reflect90', x: 400, y: 960, angle: -45, r: 30, draggable: true },
    ],
    filters: [{ id: 'f_red', color: COLOR.RED, x: 540, y: 960, r: 28, draggable: true }],
    combiners: [],
    gates: [],
    crystals: [{ id: 'c0', x: 140, y: 800, r: 28, requiredColor: COLOR.RED }],
    snapPoints: [{ x: 580, y: 340 }, { x: 580, y: 580 }, { x: 140, y: 580 }, { x: 350, y: 580 }],
    tutorial: null,
    solution: [
      { move: 'p0', x: 580, y: 340 },
      { move: 'p1', x: 580, y: 580 },
      { move: 'p2', x: 140, y: 580 },
      { move: 'f_red', x: 350, y: 580 },
    ],
  },

  {
    id: 33,
    key: 'beam-filter-triad',
    name: '三原色殿',
    chapter: 'filter',
    tier: 7,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 30,
    hint: '两盏白灯配一颗分光棱镜出三路白光，再给红、黄、蓝三颗水晶各配对应滤镜。',
    bounds,
    lights: [
      { id: 'l0', x: 100, y: 400, angle: 0, color: COLOR.WHITE, draggable: false },
      { id: 'l1', x: 100, y: 660, angle: 0, color: COLOR.WHITE, draggable: false },
    ],
    blocks: [block('pillar', 420, 480, 34, 110)],
    prisms: [{ id: 'p0', kind: 'splitter', x: 140, y: 950, angle: 45, r: 30, draggable: true }],
    filters: [
      { id: 'f_red', color: COLOR.RED, x: 280, y: 950, r: 28, draggable: true },
      { id: 'f_yellow', color: COLOR.YELLOW, x: 420, y: 950, r: 28, draggable: true },
      { id: 'f_blue', color: COLOR.BLUE, x: 560, y: 950, r: 28, draggable: true },
    ],
    combiners: [],
    gates: [],
    crystals: [
      { id: 'c_r', x: 610, y: 400, r: 26, requiredColor: COLOR.RED },
      { id: 'c_y', x: 610, y: 660, r: 26, requiredColor: COLOR.YELLOW },
      { id: 'c_b', x: 300, y: 820, r: 26, requiredColor: COLOR.BLUE },
    ],
    snapPoints: [
      { x: 300, y: 660 },
      { x: 360, y: 400 },
      { x: 490, y: 660 },
      { x: 300, y: 740 },
    ],
    tutorial: null,
    solution: [
      { move: 'p0', x: 300, y: 660 },
      { move: 'f_red', x: 360, y: 400 },
      { move: 'f_yellow', x: 490, y: 660 },
      { move: 'f_blue', x: 300, y: 740 },
    ],
  },

  /* ==================== 模块三 · 机关联动（Lv 34–40） ==================== */
  {
    id: 34,
    key: 'beam-gate-1',
    name: '叩门',
    chapter: 'gate',
    tier: 8,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 22,
    hint: '只有 1 颗棱镜：先向左框照射锁存机关永久开门，再把同一颗棱镜右移点亮水晶！',
    bounds,
    lights: [{ id: 'l0', x: 120, y: 740, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [
      block('chamberL', 440, 310, 24, 244),
      block('chamberR', 596, 310, 24, 244),
      door('door', 460, 520, 140, 34, '门'),
    ],
    prisms: [{ id: 'p0', kind: 'reflect90', x: 360, y: 940, angle: 135, r: 30, draggable: true }],
    filters: [],
    combiners: [],
    gates: [
      {
        id: 'g0',
        kind: 'latch',
        x: 260,
        y: 420,
        r: 28,
        requiredColor: COLOR.WHITE,
        acceptAny: true,
        chargeTime: 0.8,
        actions: [{ type: 'openDoor', targetBlockId: 'door' }],
      },
    ],
    crystals: [{ id: 'c0', x: 530, y: 390, r: 28, requiredColor: COLOR.WHITE, acceptAny: true }],
    snapPoints: [{ x: 260, y: 740 }, { x: 530, y: 740 }],
    tutorial: tutorial([
      {
        toast: '拖棱镜进左框，照机关永久开门',
        dashedZones: [{ id: 'z0', x: 260, y: 740, r: 36, snapRadius: 24, acceptId: 'p0' }],
        gesture: { id: 'p0', to: { x: 260, y: 740 } },
        completeWhen: 'gate:g0:opened',
      },
      {
        toast: '门永久开了！移同一棱镜去右框亮晶',
        dashedZones: [{ id: 'z1', x: 530, y: 740, r: 36, snapRadius: 24, acceptId: 'p0' }],
        gesture: { id: 'p0', to: { x: 530, y: 740 } },
        completeWhen: 'any:inZone:p0:z1|allLit',
      },
      { toast: '稳住 3 秒即可通关', completeWhen: 'allLit' },
    ]),
    solution: [
      { move: 'p0', x: 260, y: 740 },
      { wait: 1.1 },
      { move: 'p0', x: 530, y: 740 },
    ],
  },

  {
    id: 35,
    key: 'beam-gate-2',
    name: '彩锁长明',
    chapter: 'gate',
    tier: 8,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 24,
    hint: '常亮机关断光会关门！用分光棱镜一路持续供光，并挂红滤镜匹配红色机关。',
    bounds,
    lights: [{ id: 'l0', x: 110, y: 620, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [door('door', 480, 550, 34, 140, '常门')],
    prisms: [{ id: 'p0', kind: 'splitter', x: 240, y: 890, angle: -45, r: 30, draggable: true }],
    filters: [{ id: 'f_red', color: COLOR.RED, x: 420, y: 890, r: 28, draggable: true }],
    combiners: [],
    gates: [
      {
        id: 'g0',
        kind: 'hold',
        x: 320,
        y: 380,
        r: 28,
        requiredColor: COLOR.RED,
        chargeTime: 0.5,
        holdGrace: 0.3,
        actions: [{ type: 'openDoor', targetBlockId: 'door' }],
      },
    ],
    crystals: [{ id: 'c0', x: 610, y: 620, r: 28, requiredColor: COLOR.WHITE, acceptAny: true }],
    snapPoints: [{ x: 320, y: 620 }, { x: 320, y: 500 }],
    tutorial: tutorial([
      {
        toast: '常亮门需持续照着：拖分光镜进框',
        dashedZones: [{ id: 'z0', x: 320, y: 620, r: 36, snapRadius: 24, acceptId: 'p0' }],
        gesture: { id: 'p0', to: { x: 320, y: 620 } },
        completeWhen: 'any:inZone:p0:z0|gate:g0:opened',
      },
      {
        toast: '红机关要红光：拖红滤镜进上支路框',
        dashedZones: [{ id: 'z1', x: 320, y: 500, r: 36, snapRadius: 24, acceptId: 'f_red' }],
        gesture: { id: 'f_red', to: { x: 320, y: 500 } },
        completeWhen: 'gate:g0:opened',
      },
      { toast: '常亮门开启，光穿门点亮水晶！', completeWhen: 'allLit' },
    ]),
    solution: [
      { move: 'p0', x: 320, y: 620 },
      { move: 'f_red', x: 320, y: 500 },
      { wait: 0.8 },
    ],
  },

  {
    id: 36,
    key: 'beam-gate-chain',
    name: '破盾启门',
    chapter: 'gate',
    tier: 8,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 28,
    hint: '先用分光+黄滤镜开左锁存机关破盾，再右移分光并挂蓝滤镜在前方守常亮门亮蓝晶！',
    bounds,
    lights: [{ id: 'l0', x: 110, y: 740, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [
      door('shield', 350, 680, 30, 120, '盾'),
      door('door2', 540, 680, 30, 120, '常门'),
    ],
    prisms: [{ id: 'p0', kind: 'splitter', x: 200, y: 960, angle: -45, r: 30, draggable: true }],
    filters: [
      { id: 'f_yellow', color: COLOR.YELLOW, x: 360, y: 960, r: 28, draggable: true },
      { id: 'f_blue', color: COLOR.BLUE, x: 520, y: 960, r: 28, draggable: true },
    ],
    combiners: [],
    gates: [
      {
        id: 'g_latch',
        kind: 'latch',
        x: 260,
        y: 420,
        r: 28,
        requiredColor: COLOR.YELLOW,
        chargeTime: 0.7,
        actions: [{ type: 'dropShield', targetBlockId: 'shield' }],
      },
      {
        id: 'g_hold',
        kind: 'hold',
        x: 450,
        y: 420,
        r: 28,
        requiredColor: COLOR.BLUE,
        chargeTime: 0.5,
        holdGrace: 0.3,
        actions: [{ type: 'openDoor', targetBlockId: 'door2' }],
      },
    ],
    crystals: [{ id: 'c0', x: 640, y: 740, r: 28, requiredColor: COLOR.BLUE }],
    snapPoints: [{ x: 260, y: 740 }, { x: 260, y: 580 }, { x: 450, y: 740 }, { x: 310, y: 740 }],
    tutorial: null,
    solution: [
      { move: 'p0', x: 260, y: 740 },
      { move: 'f_yellow', x: 260, y: 580 },
      { wait: 1.0 },
      { move: 'f_blue', x: 310, y: 740 },
      { move: 'p0', x: 450, y: 740 },
      { wait: 0.8 },
    ],
  },

  {
    id: 37,
    key: 'beam-gate-double',
    name: '双门接力',
    chapter: 'gate',
    tier: 8,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 30,
    hint: '只有 2 颗 90° 棱镜：先后照开外门与内门两道锁存闸，再重新排成折线穿过双门亮晶！',
    bounds,
    lights: [{ id: 'l0', x: 110, y: 720, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [
      door('door1', 350, 660, 28, 120, '外门'),
      door('door2', 510, 660, 28, 120, '内门'),
      block('wallTop', 160, 300, 30, 120),
    ],
    prisms: [
      // p0: 右→上 (135°), p1: 上→右 (-45°)
      { id: 'p0', kind: 'reflect90', x: 220, y: 950, angle: 135, r: 30, draggable: true },
      { id: 'p1', kind: 'reflect90', x: 420, y: 950, angle: -45, r: 30, draggable: true },
    ],
    filters: [],
    combiners: [],
    gates: [
      {
        id: 'g1',
        kind: 'latch',
        x: 260,
        y: 380,
        r: 28,
        requiredColor: COLOR.WHITE,
        acceptAny: true,
        chargeTime: 0.6,
        actions: [{ type: 'openDoor', targetBlockId: 'door1' }],
      },
      {
        id: 'g2',
        kind: 'latch',
        x: 430,
        y: 440,
        r: 28,
        requiredColor: COLOR.WHITE,
        acceptAny: true,
        chargeTime: 0.6,
        actions: [{ type: 'openDoor', targetBlockId: 'door2' }],
      },
    ],
    crystals: [{ id: 'c0', x: 620, y: 720, r: 28, requiredColor: COLOR.WHITE, acceptAny: true }],
    snapPoints: [{ x: 260, y: 720 }, { x: 260, y: 440 }, { x: 430, y: 720 }],
    tutorial: null,
    solution: [
      // 1) p0 at (260,720) hits g1 (260,380) -> opens door1
      { move: 'p0', x: 260, y: 720 },
      { wait: 0.9 },
      // 2) p1 at (260,440) -> right to g2 (430,440) -> opens door2
      { move: 'p1', x: 260, y: 440 },
      { wait: 0.9 },
      // 3) move p0 out of the way -> light goes straight through both open doors to c0!
      { move: 'p0', x: 220, y: 950 },
    ],
  },

  {
    id: 38,
    key: 'beam-gate-slide',
    name: '移轨借光',
    chapter: 'gate',
    tier: 8,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 22,
    hint: '拖分光棱镜向上照亮机关，隐藏在墙侧的 90° 棱镜会沿滑轨推入光路，接力点亮水晶！',
    bounds,
    lights: [{ id: 'l0', x: 110, y: 660, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [block('shield', 520, 480, 34, 240)],
    prisms: [
      { id: 'p0', kind: 'splitter', x: 260, y: 920, angle: -45, r: 30, draggable: true },
      // 滑轨棱镜：初始躲在上方 (460,420)，触发后滑到 (460,660) 把直行白光拐向上? Wait d_in=(1,0)->up is angle 135°
      { id: 'p_rail', kind: 'reflect90', x: 460, y: 410, angle: 135, r: 30, draggable: false, rail: true },
    ],
    filters: [],
    combiners: [],
    gates: [
      {
        id: 'g_slide',
        kind: 'latch',
        x: 260,
        y: 380,
        r: 28,
        requiredColor: COLOR.WHITE,
        acceptAny: true,
        chargeTime: 0.6,
        slideDuration: 0.5,
        actions: [{ type: 'slideTrack', targetPrismId: 'p_rail', to: { x: 460, y: 660 } }],
      },
    ],
    crystals: [{ id: 'c0', x: 460, y: 296, r: 28, requiredColor: COLOR.WHITE, acceptAny: true }],
    snapPoints: [{ x: 260, y: 660 }],
    tutorial: tutorial([
      {
        toast: '拖分光镜进框，触发滑轨推镜',
        dashedZones: [{ id: 'z0', x: 260, y: 660, r: 38, snapRadius: 24, acceptId: 'p0' }],
        gesture: { id: 'p0', to: { x: 260, y: 660 } },
        completeWhen: 'gate:g_slide:opened',
      },
      { toast: '棱镜滑入光路！稳住 3 秒过关', completeWhen: 'allLit' },
    ]),
    solution: [
      { move: 'p0', x: 260, y: 660 },
      { wait: 1.4 },
    ],
  },

  {
    id: 39,
    key: 'beam-gate-colorshield',
    name: '彩盾迷津',
    chapter: 'gate',
    tier: 8,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 30,
    hint: '上路红光分光破盾亮红晶，下路蓝光分光守门亮蓝晶，双线并行！',
    bounds,
    lights: [
      { id: 'l_r', x: 110, y: 480, angle: 0, color: COLOR.WHITE, draggable: false },
      { id: 'l_b', x: 110, y: 740, angle: 0, color: COLOR.WHITE, draggable: false },
    ],
    blocks: [
      door('shieldR', 440, 420, 30, 120, '红盾'),
      door('doorB', 500, 680, 30, 120, '蓝门'),
    ],
    prisms: [
      { id: 'p_r', kind: 'splitter', x: 180, y: 960, angle: -45, r: 30, draggable: true },
      { id: 'p_b', kind: 'splitter', x: 320, y: 960, angle: -45, r: 30, draggable: true },
    ],
    filters: [
      { id: 'f_red', color: COLOR.RED, x: 460, y: 960, r: 28, draggable: true },
      { id: 'f_blue', color: COLOR.BLUE, x: 600, y: 960, r: 28, draggable: true },
    ],
    combiners: [],
    gates: [
      {
        id: 'g_red',
        kind: 'latch',
        x: 260,
        y: 310,
        r: 28,
        requiredColor: COLOR.RED,
        chargeTime: 0.6,
        actions: [{ type: 'dropShield', targetBlockId: 'shieldR' }],
      },
      {
        id: 'g_blue',
        kind: 'hold',
        x: 380,
        y: 590,
        r: 28,
        requiredColor: COLOR.BLUE,
        chargeTime: 0.5,
        holdGrace: 0.3,
        actions: [{ type: 'openDoor', targetBlockId: 'doorB' }],
      },
    ],
    crystals: [
      { id: 'c_r', x: 590, y: 480, r: 26, requiredColor: COLOR.RED },
      { id: 'c_b', x: 610, y: 740, r: 26, requiredColor: COLOR.BLUE },
    ],
    snapPoints: [{ x: 180, y: 480 }, { x: 260, y: 480 }, { x: 180, y: 740 }, { x: 380, y: 740 }],
    tutorial: null,
    solution: [
      { move: 'f_red', x: 180, y: 480 },
      { move: 'p_r', x: 260, y: 480 },
      { wait: 0.9 },
      { move: 'f_blue', x: 180, y: 740 },
      { move: 'p_b', x: 380, y: 740 },
      { wait: 0.8 },
    ],
  },

  {
    id: 40,
    key: 'beam-gate-vault',
    name: '机关密室',
    chapter: 'gate',
    tier: 9,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 34,
    hint: '三阶段联动：先照左门锁存并触发滑轨推镜，再移分光配合蓝滤镜守常亮门，借滑镜穿门亮晶！',
    bounds,
    lights: [{ id: 'l0', x: 110, y: 760, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [
      door('outerDoor', 320, 700, 30, 120, '外门'),
      door('holdDoor', 540, 420, 100, 30, '常门'),
    ],
    prisms: [
      { id: 'p0', kind: 'splitter', x: 200, y: 960, angle: -45, r: 30, draggable: true },
      // 滑轨镜初始在 (590,940)，触发后滑到 (590,760) 把向右光拐向上 (angle 135°)
      { id: 'p_rail', kind: 'reflect90', x: 590, y: 940, angle: 135, r: 30, draggable: false, rail: true },
    ],
    filters: [{ id: 'f_blue', color: COLOR.BLUE, x: 420, y: 960, r: 28, draggable: true }],
    combiners: [],
    gates: [
      {
        id: 'g_open',
        kind: 'latch',
        x: 220,
        y: 360,
        r: 28,
        requiredColor: COLOR.WHITE,
        acceptAny: true,
        chargeTime: 0.6,
        slideDuration: 0.5,
        actions: [
          { type: 'openDoor', targetBlockId: 'outerDoor' },
          { type: 'slideTrack', targetPrismId: 'p_rail', to: { x: 590, y: 760 } },
        ],
      },
      {
        id: 'g_hold',
        kind: 'hold',
        x: 420,
        y: 360,
        r: 28,
        requiredColor: COLOR.BLUE,
        chargeTime: 0.5,
        holdGrace: 0.3,
        actions: [{ type: 'openDoor', targetBlockId: 'holdDoor' }],
      },
    ],
    crystals: [{ id: 'c0', x: 590, y: 310, r: 28, requiredColor: COLOR.BLUE }],
    snapPoints: [{ x: 220, y: 760 }, { x: 420, y: 760 }, { x: 320, y: 760 }],
    tutorial: null,
    solution: [
      { move: 'p0', x: 220, y: 760 },
      { wait: 1.3 },
      { move: 'f_blue', x: 320, y: 760 },
      { move: 'p0', x: 420, y: 760 },
      { wait: 0.8 },
    ],
  },

  /* ==================== 模块四 · 摇杆控向（Lv 41–47） ==================== */
  {
    id: 41,
    key: 'beam-joystick-1',
    name: '拨云寻向',
    chapter: 'aim',
    tier: 9,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 18,
    hint: '按住灯座下方外圈的摇杆圆柄，沿弧线拨动到正下方（-90°），松手自动锁定方向。',
    bounds,
    lights: [
      {
        id: 'l0',
        x: 360,
        y: 980,
        angle: -125,
        color: COLOR.WHITE,
        draggable: false,
        joystick: true,
        angleRange: [-150, -30],
        snapAngles: [-120, -90, -60],
      },
    ],
    blocks: [],
    prisms: [
      { id: 'p0', kind: 'deflect45R', x: 360, y: 720, angle: 0, r: 30, draggable: false },
      { id: 'p1', kind: 'deflect45L', x: 580, y: 500, angle: 0, r: 30, draggable: false },
    ],
    filters: [],
    combiners: [],
    gates: [],
    crystals: [{ id: 'c0', x: 580, y: 310, r: 28, requiredColor: COLOR.WHITE, acceptAny: true }],
    snapPoints: [],
    tutorial: tutorial([
      {
        toast: '拨动下方摇杆柄到高亮槽（松手自锁）',
        gesture: { id: 'l0', fromHandle: true, targetAngle: -90, to: { x: 360, y: 1056 } },
        completeWhen: 'any:angleNear:l0:-90:4|allLit',
      },
      { toast: '光经两次折射亮晶！保持 3 秒', completeWhen: 'allLit' },
    ]),
    solution: [{ angle: 'l0', deg: -90 }],
  },

  {
    id: 42,
    key: 'beam-joystick-2',
    name: '调角染光',
    chapter: 'aim',
    tier: 9,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 26,
    hint: '先用摇杆把光斜射右上（-45°）绕开横墙，松手后再摆入 45° 棱镜与蓝滤镜。',
    bounds,
    lights: [
      {
        id: 'l0',
        x: 200,
        y: 970,
        angle: -110,
        color: COLOR.WHITE,
        draggable: false,
        joystick: true,
        angleRange: [-135, -25],
        snapAngles: [-90, -45],
      },
    ],
    blocks: [block('pillar', 200, 520, 260, 36)],
    prisms: [{ id: 'p0', kind: 'deflect45L', x: 540, y: 840, angle: 0, r: 30, draggable: true }],
    filters: [{ id: 'f_blue', color: COLOR.BLUE, x: 360, y: 840, r: 28, draggable: true }],
    combiners: [],
    gates: [],
    crystals: [{ id: 'c0', x: 540, y: 310, r: 28, requiredColor: COLOR.BLUE }],
    snapPoints: [{ x: 540, y: 630 }, { x: 540, y: 460 }],
    tutorial: tutorial([
      {
        toast: '先拨摇杆朝右上 -45° 绕开横墙',
        gesture: { id: 'l0', fromHandle: true, targetAngle: -45 },
        completeWhen: 'any:angleNear:l0:-45:4|allLit',
      },
      {
        toast: '松手自锁！拖 45° 棱镜进框向上折',
        dashedZones: [{ id: 'z0', x: 540, y: 630, r: 36, snapRadius: 24, acceptId: 'p0' }],
        gesture: { id: 'p0', to: { x: 540, y: 630 } },
        completeWhen: 'any:inZone:p0:z0|allLit',
      },
      {
        toast: '再拖蓝滤镜进框，点亮蓝水晶',
        dashedZones: [{ id: 'z1', x: 540, y: 460, r: 36, snapRadius: 24, acceptId: 'f_blue' }],
        gesture: { id: 'f_blue', to: { x: 540, y: 460 } },
        completeWhen: 'allLit',
      },
    ]),
    solution: [
      { angle: 'l0', deg: -45 },
      { move: 'p0', x: 540, y: 630 },
      { move: 'f_blue', x: 540, y: 460 },
    ],
  },

  {
    id: 43,
    key: 'beam-joystick-sweep',
    name: '扫光启闸',
    chapter: 'aim',
    tier: 9,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 20,
    hint: '先拨摇杆向左扫亮锁存机关开门，再向右拨经固定棱镜折入室中点亮水晶！',
    bounds,
    lights: [
      {
        id: 'l0',
        x: 360,
        y: 960,
        angle: -90,
        color: COLOR.WHITE,
        draggable: false,
        joystick: true,
        angleRange: [-150, -30],
        snapAngles: [-135, -90, -45],
      },
    ],
    blocks: [
      block('wallMid', 340, 420, 40, 260),
      door('gateDoor', 480, 560, 120, 32, '门'),
    ],
    prisms: [
      // 从 (360,960) 射 -45° 到 (540,780)，deflect45L 转 -90° 向上穿门至 (540,360)
      { id: 'p_r', kind: 'deflect45L', x: 540, y: 780, angle: 0, r: 30, draggable: false },
    ],
    filters: [],
    combiners: [],
    gates: [
      {
        id: 'g0',
        kind: 'latch',
        x: 180,
        y: 780,
        r: 28,
        requiredColor: COLOR.WHITE,
        acceptAny: true,
        chargeTime: 0.6,
        actions: [{ type: 'openDoor', targetBlockId: 'gateDoor' }],
      },
    ],
    crystals: [{ id: 'c0', x: 540, y: 360, r: 28, requiredColor: COLOR.WHITE, acceptAny: true }],
    snapPoints: [],
    tutorial: null,
    solution: [
      { angle: 'l0', deg: -135 },
      { wait: 0.9 },
      { angle: 'l0', deg: -45 },
    ],
  },

  {
    id: 44,
    key: 'beam-joystick-routes',
    name: '殊途同归',
    chapter: 'aim',
    tier: 10,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 24,
    hint: '一关双解！左路：拨 -150° 开门再 -135°+红滤镜；右路：拨 -45° 接右棱镜与红滤镜！',
    bounds,
    lights: [
      {
        id: 'l0',
        x: 360,
        y: 990,
        angle: -90,
        color: COLOR.WHITE,
        draggable: true,
        joystick: true,
        angleRange: [-150, -30],
        snapAngles: [-150, -135, -90, -45],
        bounds: { x0: 200, y0: 950, x1: 520, y1: 1010 },
      },
    ],
    blocks: [
      block('mid', 340, 460, 40, 360),
      door('leftDoor', 120, 650, 80, 32, '门'),
    ],
    prisms: [
      { id: 'pL1', kind: 'deflect45R', x: 160, y: 790, angle: 0, r: 30, draggable: false },
      { id: 'pL2', kind: 'deflect45R', x: 160, y: 520, angle: 0, r: 30, draggable: false },
      { id: 'pR2', kind: 'deflect45L', x: 560, y: 520, angle: 0, r: 30, draggable: false },
      { id: 'p_move1', kind: 'deflect45L', x: 460, y: 770, angle: 0, r: 30, draggable: true },
    ],
    filters: [{ id: 'f_red', color: COLOR.RED, x: 260, y: 770, r: 28, draggable: true }],
    combiners: [],
    gates: [
      {
        id: 'g0',
        kind: 'latch',
        x: 160,
        y: 875,
        r: 28,
        requiredColor: COLOR.WHITE,
        acceptAny: true,
        chargeTime: 0.6,
        actions: [{ type: 'openDoor', targetBlockId: 'leftDoor' }],
      },
    ],
    crystals: [{ id: 'c0', x: 360, y: 320, r: 28, requiredColor: COLOR.RED }],
    snapPoints: [{ x: 560, y: 790 }, { x: 560, y: 650 }, { x: 160, y: 660 }],
    tutorial: null,
    solution: [
      // Right route: move p_move1 to (560,790), f_red to (560,650), aim -45°
      { angle: 'l0', deg: -45 },
      { move: 'p_move1', x: 560, y: 790 },
      { move: 'f_red', x: 560, y: 650 },
    ],
  },

  {
    id: 45,
    key: 'beam-joystick-dual',
    name: '双角交锋',
    chapter: 'aim',
    tier: 10,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 26,
    hint: '两盏固定摇杆灯座分别调角穿过各自折反镜与红、蓝滤镜，同步点亮双晶。',
    bounds,
    lights: [
      {
        id: 'l0',
        x: 200,
        y: 960,
        angle: -90,
        color: COLOR.WHITE,
        draggable: false,
        joystick: true,
        angleRange: [-135, -35],
        snapAngles: [-120, -90, -45],
      },
      {
        id: 'l1',
        x: 520,
        y: 960,
        angle: -90,
        color: COLOR.WHITE,
        draggable: false,
        joystick: true,
        angleRange: [-145, -45],
        snapAngles: [-135, -90, -60],
      },
    ],
    blocks: [block('midWall', 344, 480, 32, 310)],
    prisms: [
      // l0(-45°): (200,960)->(460,700) hits wall; instead cross under or stay on own side!
      // l0(-45°) goes up-right: at x=300, y=860, deflect45L -> up (-90°) to (300,360)!
      { id: 'p0', kind: 'deflect45L', x: 300, y: 860, angle: 0, r: 30, draggable: false },
      // l1(-135°) goes up-left: at x=420, y=860, deflect45R -> up (-90°) to (420,360)!
      { id: 'p1', kind: 'deflect45R', x: 420, y: 860, angle: 0, r: 30, draggable: false },
    ],
    filters: [
      { id: 'f_red', color: COLOR.RED, x: 140, y: 740, r: 28, draggable: true },
      { id: 'f_blue', color: COLOR.BLUE, x: 580, y: 740, r: 28, draggable: true },
    ],
    combiners: [],
    gates: [],
    crystals: [
      { id: 'c_r', x: 300, y: 360, r: 28, requiredColor: COLOR.RED },
      { id: 'c_b', x: 420, y: 360, r: 28, requiredColor: COLOR.BLUE },
    ],
    snapPoints: [{ x: 300, y: 600 }, { x: 420, y: 600 }],
    tutorial: null,
    solution: [
      { angle: 'l0', deg: -45 },
      { angle: 'l1', deg: -135 },
      { move: 'f_red', x: 300, y: 600 },
      { move: 'f_blue', x: 420, y: 600 },
    ],
  },

  {
    id: 46,
    key: 'beam-joystick-3fold',
    name: '三折定角',
    chapter: 'aim',
    tier: 10,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 28,
    hint: '拨准摇杆 -90° 送光进 3 折接力，再挂上黄滤镜点亮密室黄晶！',
    bounds,
    lights: [
      {
        id: 'l0',
        x: 160,
        y: 960,
        angle: -120,
        color: COLOR.WHITE,
        draggable: false,
        joystick: true,
        angleRange: [-135, -45],
        snapAngles: [-120, -90, -45],
      },
    ],
    blocks: [
      block('boxL', 250, 500, 32, 300),
      block('boxT', 250, 500, 260, 32),
      block('boxB', 250, 768, 260, 32),
    ],
    prisms: [
      { id: 'p0', kind: 'reflect90', x: 160, y: 370, angle: -45, r: 30, draggable: false },
      { id: 'p1', kind: 'reflect90', x: 580, y: 370, angle: 45, r: 30, draggable: true },
      { id: 'p2', kind: 'reflect90', x: 580, y: 660, angle: 135, r: 30, draggable: false },
    ],
    filters: [{ id: 'f_yellow', color: COLOR.YELLOW, x: 440, y: 940, r: 28, draggable: true }],
    combiners: [],
    gates: [],
    crystals: [{ id: 'c0', x: 370, y: 660, r: 28, requiredColor: COLOR.YELLOW }],
    snapPoints: [{ x: 580, y: 370 }, { x: 370, y: 370 }],
    tutorial: null,
    solution: [
      { angle: 'l0', deg: -90 },
      { move: 'p1', x: 580, y: 370 },
      { move: 'f_yellow', x: 370, y: 370 },
    ],
  },

  {
    id: 47,
    key: 'beam-joystick-slide',
    name: '璇玑转影',
    chapter: 'aim',
    tier: 10,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 32,
    hint: '先拨摇杆 -135° 用白光开红门并推滑轨镜就位，再拨 -45° 配蓝滤镜借滑镜亮蓝晶！',
    bounds,
    lights: [
      {
        id: 'l0',
        x: 360,
        y: 960,
        angle: -90,
        color: COLOR.WHITE,
        draggable: false,
        joystick: true,
        angleRange: [-150, -30],
        snapAngles: [-135, -90, -45],
      },
    ],
    blocks: [
      block('mid', 344, 420, 32, 300),
      door('door', 500, 480, 110, 30, '门'),
    ],
    prisms: [
      // 滑轨镜初始在 (560,920)，触发后滑到 (560,760)
      { id: 'p_rail', kind: 'deflect45L', x: 560, y: 920, angle: 0, r: 30, draggable: false, rail: true },
    ],
    filters: [{ id: 'f_blue', color: COLOR.BLUE, x: 180, y: 940, r: 28, draggable: true }],
    combiners: [],
    gates: [
      {
        id: 'g0',
        kind: 'latch',
        x: 180,
        y: 780,
        r: 28,
        requiredColor: COLOR.WHITE,
        acceptAny: true,
        chargeTime: 0.6,
        slideDuration: 0.5,
        actions: [
          { type: 'openDoor', targetBlockId: 'door' },
          { type: 'slideTrack', targetPrismId: 'p_rail', to: { x: 560, y: 760 } },
        ],
      },
    ],
    crystals: [{ id: 'c0', x: 560, y: 340, r: 28, requiredColor: COLOR.BLUE }],
    snapPoints: [{ x: 560, y: 620 }],
    tutorial: null,
    solution: [
      { angle: 'l0', deg: -135 },
      { wait: 1.3 },
      { angle: 'l0', deg: -45 },
      { move: 'f_blue', x: 560, y: 620 },
    ],
  },

  /* ==================== 模块五 · 色散合光（Lv 48–54） ==================== */
  {
    id: 48,
    key: 'beam-spectrum-1',
    name: '虹现三色',
    chapter: 'spectrum',
    tier: 10,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 18,
    hint: '把色散三棱镜拖进白光，白光将分解为红、黄、蓝三束飞向三颗水晶。',
    bounds,
    lights: [{ id: 'l0', x: 100, y: 640, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [],
    prisms: [{ id: 'p0', kind: 'dispersion', x: 340, y: 840, angle: 0, r: 32, draggable: true }],
    filters: [],
    combiners: [],
    gates: [],
    crystals: [
      { id: 'c0', x: 620, y: 510, r: 25, requiredColor: COLOR.RED },
      { id: 'c1', x: 620, y: 640, r: 25, requiredColor: COLOR.YELLOW },
      { id: 'c2', x: 620, y: 770, r: 25, requiredColor: COLOR.BLUE },
    ],
    snapPoints: [{ x: 340, y: 640 }],
    tutorial: tutorial([
      {
        toast: '拖色散棱镜进白光，分出红黄蓝',
        dashedZones: [{ id: 'z0', x: 340, y: 640, r: 38, snapRadius: 24, acceptId: 'p0' }],
        gesture: { id: 'p0', to: { x: 340, y: 640 } },
        completeWhen: 'any:inZone:p0:z0|allLit',
      },
      { toast: '三色齐亮！保持 3 秒过关', completeWhen: 'allLit' },
    ]),
    solution: [{ move: 'p0', x: 340, y: 640 }],
  },

  {
    id: 49,
    key: 'beam-combine-2',
    name: '虹现合紫',
    chapter: 'spectrum',
    tier: 10,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 28,
    hint: '色散棱镜拆出红黄蓝（黄光直亮黄晶），再用两颗 90° 棱镜把红、蓝折进合光晶格合紫！',
    bounds,
    lights: [{ id: 'l0', x: 360, y: 1020, angle: -90, color: COLOR.WHITE, draggable: false }],
    blocks: [],
    prisms: [
      { id: 'p_disp', kind: 'dispersion', x: 200, y: 950, angle: -90, r: 32, draggable: true },
      { id: 'p_left', kind: 'reflect90', x: 150, y: 760, angle: -80, r: 30, draggable: true },
      { id: 'p_right', kind: 'reflect90', x: 570, y: 760, angle: 80, r: 30, draggable: true },
    ],
    filters: [],
    combiners: [{ id: 'm0', x: 360, y: 500, r: 32, outAngle: -90, minInputs: 2, draggable: false }],
    gates: [],
    crystals: [
      { id: 'c_y', x: 360, y: 670, r: 24, requiredColor: COLOR.YELLOW },
      { id: 'c_p', x: 360, y: 320, r: 28, requiredColor: COLOR.PURPLE },
    ],
    snapPoints: [{ x: 360, y: 880 }, { x: 239, y: 620 }, { x: 481, y: 620 }],
    tutorial: tutorial([
      {
        toast: '拖色散棱镜进白光，分出红黄蓝',
        dashedZones: [{ id: 'z0', x: 360, y: 880, r: 38, snapRadius: 24, acceptId: 'p_disp' }],
        gesture: { id: 'p_disp', to: { x: 360, y: 880 } },
        completeWhen: 'any:inZone:p_disp:z0|crystal:c_y:lit',
      },
      {
        toast: '拖左棱镜，把红光折进合光晶格',
        dashedZones: [{ id: 'z1', x: 239, y: 620, r: 36, snapRadius: 24, acceptId: 'p_left' }],
        gesture: { id: 'p_left', to: { x: 239, y: 620 } },
        completeWhen: 'any:inZone:p_left:z1|crystal:c_p:lit',
      },
      {
        toast: '再拖右棱镜引蓝入格：红+蓝=紫！',
        dashedZones: [{ id: 'z2', x: 481, y: 620, r: 36, snapRadius: 24, acceptId: 'p_right' }],
        gesture: { id: 'p_right', to: { x: 481, y: 620 } },
        completeWhen: 'any:inZone:p_right:z2|crystal:c_p:lit',
      },
      { toast: '紫光耀眼！保持 3 秒过关', completeWhen: 'allLit' },
    ]),
    solution: [
      { move: 'p_disp', x: 360, y: 880 },
      { move: 'p_left', x: 239, y: 620 },
      { move: 'p_right', x: 481, y: 620 },
    ],
  },

  {
    id: 50,
    key: 'beam-combine-orange',
    name: '熔金生橙',
    chapter: 'spectrum',
    tier: 11,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 26,
    hint: '红与黄汇入合光晶格熔出橙光 ☀，蓝支路直穿右侧蓝水晶！',
    bounds,
    lights: [{ id: 'l0', x: 360, y: 1020, angle: -90, color: COLOR.WHITE, draggable: false }],
    blocks: [],
    // dispersion at (360,880), red(-115°) goes left-up: dx=-T25*260=-121 at y=620 -> (239,620)
    // yellow(-90°) goes straight up to combiner at (360,500)
    // blue(-65°) goes right-up: at y=580 dx=T25*300=140 -> (500,580)
    prisms: [
      { id: 'p_disp', kind: 'dispersion', x: 180, y: 950, angle: -90, r: 32, draggable: true },
      { id: 'p_left', kind: 'reflect90', x: 140, y: 760, angle: -80, r: 30, draggable: true },
    ],
    filters: [],
    combiners: [{ id: 'm0', x: 360, y: 500, r: 32, outAngle: -90, minInputs: 2, draggable: false }],
    gates: [],
    crystals: [
      { id: 'c_orange', x: 360, y: 310, r: 28, requiredColor: COLOR.ORANGE },
      { id: 'c_blue', x: 547, y: 480, r: 26, requiredColor: COLOR.BLUE },
    ],
    snapPoints: [{ x: 360, y: 880 }, { x: 239, y: 620 }],
    tutorial: null,
    solution: [
      { move: 'p_disp', x: 360, y: 880 },
      { move: 'p_left', x: 239, y: 620 },
    ],
  },

  {
    id: 51,
    key: 'beam-combine-green',
    name: '翠羽合绿',
    chapter: 'spectrum',
    tier: 11,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 30,
    hint: '红支路先开左红锁存门，再让黄+蓝汇合出翠绿光 ❖ 穿门点亮绿晶！',
    bounds,
    lights: [{ id: 'l0', x: 360, y: 1020, angle: -90, color: COLOR.WHITE, draggable: false }],
    blocks: [
      block('vL', 276, 260, 24, 150),
      block('vR', 420, 260, 24, 150),
      door('door', 300, 380, 120, 30, '门'),
    ],
    prisms: [
      { id: 'p_disp', kind: 'dispersion', x: 580, y: 940, angle: -90, r: 32, draggable: true },
      { id: 'p_right', kind: 'reflect90', x: 580, y: 740, angle: 80, r: 30, draggable: true },
    ],
    filters: [],
    combiners: [{ id: 'm0', x: 360, y: 490, r: 32, outAngle: -90, minInputs: 2, draggable: false }],
    gates: [
      {
        id: 'g0',
        kind: 'latch',
        x: Math.round(360 - T25 * 260),
        y: 620,
        r: 28,
        requiredColor: COLOR.RED,
        chargeTime: 0.7,
        actions: [{ type: 'openDoor', targetBlockId: 'door' }],
      },
    ],
    crystals: [{ id: 'c_green', x: 360, y: 290, r: 28, requiredColor: COLOR.GREEN }],
    snapPoints: [{ x: 360, y: 880 }, { x: 481, y: 620 }],
    tutorial: null,
    solution: [
      { move: 'p_disp', x: 360, y: 880 },
      { wait: 1.0 },
      { move: 'p_right', x: 481, y: 620 },
    ],
  },

  {
    id: 52,
    key: 'beam-combine-drag',
    name: '移晶聚彩',
    chapter: 'spectrum',
    tier: 11,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 18,
    hint: '这次合光晶格本身可以拖动！把它移到红蓝光束交汇处，直接合出紫光 ✡！',
    bounds,
    lights: [
      { id: 'l_red', x: 140, y: 760, angle: -45, color: COLOR.RED, draggable: false },
      { id: 'l_blue', x: 580, y: 760, angle: -135, color: COLOR.BLUE, draggable: false },
    ],
    blocks: [block('lowWall', 280, 740, 160, 32)],
    prisms: [],
    filters: [],
    combiners: [{ id: 'm0', x: 360, y: 920, r: 32, outAngle: -90, minInputs: 2, draggable: true }],
    gates: [],
    crystals: [{ id: 'c_p', x: 360, y: 310, r: 28, requiredColor: COLOR.PURPLE }],
    snapPoints: [{ x: 360, y: 540 }],
    tutorial: tutorial([
      {
        toast: '拖合光晶格到红蓝交汇处',
        dashedZones: [{ id: 'z0', x: 360, y: 540, r: 40, snapRadius: 24, acceptId: 'm0' }],
        gesture: { id: 'm0', to: { x: 360, y: 540 } },
        completeWhen: 'any:inZone:m0:z0|allLit',
      },
      { toast: '紫光冲天！保持 3 秒过关', completeWhen: 'allLit' },
    ]),
    solution: [{ move: 'm0', x: 360, y: 540 }],
  },

  {
    id: 53,
    key: 'beam-combine-dual',
    name: '霓虹双合',
    chapter: 'spectrum',
    tier: 11,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 30,
    hint: '三束原色光经分光后交错射向两枚合光晶格：左格合橙 ☀，右格合绿 ❖！',
    bounds,
    lights: [
      { id: 'l_r', x: 100, y: 680, angle: -45, color: COLOR.RED, draggable: false },
      { id: 'l_y', x: 360, y: 980, angle: -90, color: COLOR.YELLOW, draggable: false },
      { id: 'l_b', x: 620, y: 800, angle: -135, color: COLOR.BLUE, draggable: false },
    ],
    blocks: [],
    prisms: [
      // p_split (splitter, -45°): 上(-90°)→直穿至(360,520) + 右(0°)至 m_g(460,640)
      { id: 'p_sl', kind: 'splitter', x: 190, y: 950, angle: -45, r: 30, draggable: true },
      // p_left (reflect90, 45°): 上(-90°)→左(180°)至 m_o(260,520)
      { id: 'p_sr', kind: 'reflect90', x: 530, y: 950, angle: 45, r: 30, draggable: true },
    ],
    filters: [],
    combiners: [
      { id: 'm_o', x: 260, y: 520, r: 30, outAngle: -90, minInputs: 2, draggable: false },
      { id: 'm_g', x: 460, y: 640, r: 30, outAngle: -90, minInputs: 2, draggable: false },
    ],
    gates: [],
    crystals: [
      { id: 'c_o', x: 260, y: 310, r: 28, requiredColor: COLOR.ORANGE },
      { id: 'c_g', x: 460, y: 310, r: 28, requiredColor: COLOR.GREEN },
    ],
    snapPoints: [{ x: 360, y: 640 }, { x: 360, y: 520 }],
    tutorial: null,
    solution: [
      { move: 'p_sl', x: 360, y: 640 },
      { move: 'p_sr', x: 360, y: 520 },
    ],
  },

  {
    id: 54,
    key: 'beam-combine-corridor',
    name: '七彩回廊',
    chapter: 'spectrum',
    tier: 11,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 34,
    hint: '白光色散分出红黄蓝：蓝光开锁存门，红与黄经棱镜汇合合成橙光穿门亮橙晶！',
    bounds,
    lights: [{ id: 'l0', x: 110, y: 620, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [
      block('cT', 470, 500, 150, 26),
      block('cB', 470, 714, 150, 26),
      door('door', 470, 526, 28, 188, '门'),
    ],
    // dispersion at (220,620) angle 0°:
    //   red(-25°): at x=360, y=620-140*T25=555
    //   yellow(0°): hits combiner at (380,620) directly!
    //   blue(+25°): at x=360, y=620+140*T25=685 -> hits gate!
    prisms: [
      { id: 'p_disp', kind: 'dispersion', x: 180, y: 920, angle: 0, r: 32, draggable: true },
      { id: 'p_red', kind: 'reflect90', x: 360, y: 920, angle: 32.5, r: 30, draggable: true },
    ],
    filters: [],
    combiners: [{ id: 'm0', x: 380, y: 620, r: 30, outAngle: 0, minInputs: 2, draggable: false }],
    gates: [
      {
        id: 'g0',
        kind: 'latch',
        x: Math.round(220 + 210),
        y: Math.round(620 + 210 * T25),
        r: 28,
        requiredColor: COLOR.BLUE,
        chargeTime: 0.7,
        actions: [{ type: 'openDoor', targetBlockId: 'door' }],
      },
    ],
    crystals: [{ id: 'c_orange', x: 600, y: 620, r: 28, requiredColor: COLOR.ORANGE }],
    snapPoints: [{ x: 220, y: 620 }, { x: 380, y: 545 }],
    tutorial: null,
    solution: [
      { move: 'p_disp', x: 220, y: 620 },
      { wait: 1.0 },
      { move: 'p_red', x: 380, y: 545 },
    ],
  },

  /* ==================== 模块六 · 万象终章（Lv 55–60） ==================== */
  {
    id: 55,
    key: 'beam-final-fan',
    name: '拨虹分彩',
    chapter: 'finale',
    tier: 12,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 26,
    hint: '拨动摇杆把白光对准中央色散棱镜，三条彩束会随角度同步扇动，同时点亮红黄蓝三晶！',
    bounds,
    lights: [
      {
        id: 'l0',
        x: 360,
        y: 980,
        angle: -118,
        color: COLOR.WHITE,
        draggable: false,
        joystick: true,
        angleRange: [-135, -45],
        snapAngles: [-120, -90, -60],
      },
    ],
    blocks: [block('leftGuard', 160, 480, 32, 160), block('rightGuard', 528, 480, 32, 160)],
    prisms: [{ id: 'p_disp', kind: 'dispersion', x: 360, y: 760, angle: -90, r: 32, draggable: true }],
    filters: [],
    combiners: [],
    gates: [],
    // From (360,760) going -90°:
    //   red(-115°): dist 340 -> x=360-340*sin25=216, y=760-340*cos25=452
    //   yellow(-90°): (360, 400)
    //   blue(-65°): (504, 452)
    crystals: [
      { id: 'c_r', x: Math.round(360 - 340 * Math.sin((25 * Math.PI) / 180)), y: Math.round(760 - 340 * Math.cos((25 * Math.PI) / 180)), r: 28, requiredColor: COLOR.RED },
      { id: 'c_y', x: 360, y: 380, r: 28, requiredColor: COLOR.YELLOW },
      { id: 'c_b', x: Math.round(360 + 340 * Math.sin((25 * Math.PI) / 180)), y: Math.round(760 - 340 * Math.cos((25 * Math.PI) / 180)), r: 28, requiredColor: COLOR.BLUE },
    ],
    snapPoints: [{ x: 360, y: 760 }],
    tutorial: null,
    solution: [
      { angle: 'l0', deg: -90 },
      { move: 'p_disp', x: 360, y: 760 },
    ],
  },

  {
    id: 56,
    key: 'beam-final-purplegate',
    name: '镜门合紫',
    chapter: 'finale',
    tier: 12,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 34,
    hint: '① 摇杆拨 -120° 挂红滤镜开红锁存门；② 拨正 -90° 摆入色散与双镜，引红蓝合紫穿门！',
    bounds,
    lights: [
      {
        id: 'l0',
        x: 360,
        y: 990,
        angle: -65,
        color: COLOR.WHITE,
        draggable: false,
        joystick: true,
        angleRange: [-135, -45],
        snapAngles: [-120, -90, -60],
      },
    ],
    blocks: [
      block('vL', 276, 260, 24, 150),
      block('vR', 420, 260, 24, 150),
      door('door', 300, 380, 120, 30, '门'),
    ],
    prisms: [
      { id: 'p_disp', kind: 'dispersion', x: 580, y: 920, angle: -90, r: 32, draggable: true },
      { id: 'p_left', kind: 'reflect90', x: 140, y: 760, angle: -80, r: 30, draggable: true },
      { id: 'p_right', kind: 'reflect90', x: 580, y: 720, angle: 80, r: 30, draggable: true },
    ],
    filters: [{ id: 'f_red', color: COLOR.RED, x: 140, y: 930, r: 28, draggable: true }],
    combiners: [{ id: 'm0', x: 360, y: 470, r: 32, outAngle: -90, minInputs: 2, draggable: false }],
    gates: [
      {
        id: 'g0',
        kind: 'latch',
        x: 200,
        y: 713,
        r: 28,
        requiredColor: COLOR.RED,
        chargeTime: 0.7,
        actions: [{ type: 'openDoor', targetBlockId: 'door' }],
      },
    ],
    crystals: [
      { id: 'c_y', x: 360, y: 650, r: 24, requiredColor: COLOR.YELLOW },
      { id: 'c_p', x: 360, y: 290, r: 28, requiredColor: COLOR.PURPLE },
    ],
    snapPoints: [{ x: 280, y: 851 }, { x: 360, y: 850 }, { x: 239, y: 590 }, { x: 481, y: 590 }],
    tutorial: null,
    solution: [
      { angle: 'l0', deg: -120 },
      { move: 'f_red', x: 280, y: 851 },
      { wait: 1.0 },
      { angle: 'l0', deg: -90 },
      { move: 'p_disp', x: 360, y: 850 },
      { move: 'p_left', x: 239, y: 590 },
      { move: 'p_right', x: 481, y: 590 },
    ],
  },

  {
    id: 57,
    key: 'beam-final-duallight',
    name: '双灯融光',
    chapter: 'finale',
    tier: 12,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 34,
    hint: '一灯分光守常亮门并送蓝光，另一灯送黄光，把合光晶格拖到交汇处合成绿光穿门！',
    bounds,
    lights: [
      { id: 'l_b', x: 110, y: 640, angle: 0, color: COLOR.WHITE, draggable: false },
      { id: 'l_y', x: 360, y: 980, angle: -90, color: COLOR.WHITE, draggable: false },
    ],
    blocks: [
      block('cL', 290, 260, 24, 150),
      block('cR', 406, 260, 24, 150),
      door('door', 314, 380, 92, 30, '常门'),
    ],
    prisms: [
      { id: 'p_split', kind: 'splitter', x: 160, y: 920, angle: -45, r: 30, draggable: true },
    ],
    filters: [
      { id: 'f_blue', color: COLOR.BLUE, x: 240, y: 920, r: 28, draggable: true },
      { id: 'f_yellow', color: COLOR.YELLOW, x: 520, y: 920, r: 28, draggable: true },
    ],
    combiners: [{ id: 'm0', x: 560, y: 740, r: 32, outAngle: -90, minInputs: 2, draggable: true }],
    gates: [
      {
        id: 'g0',
        kind: 'hold',
        x: 220,
        y: 380,
        r: 28,
        requiredColor: COLOR.BLUE,
        chargeTime: 0.5,
        holdGrace: 0.3,
        actions: [{ type: 'openDoor', targetBlockId: 'door' }],
      },
    ],
    crystals: [{ id: 'c_g', x: 360, y: 290, r: 28, requiredColor: COLOR.GREEN }],
    snapPoints: [
      { x: 220, y: 640 },
      { x: 160, y: 640 },
      { x: 360, y: 820 },
      { x: 360, y: 640 },
    ],
    tutorial: null,
    solution: [
      { move: 'f_blue', x: 160, y: 640 },
      { move: 'p_split', x: 220, y: 640 },
      { move: 'f_yellow', x: 360, y: 820 },
      { move: 'm0', x: 360, y: 640 },
      { wait: 0.8 },
    ],
  },

  {
    id: 58,
    key: 'beam-final-rainbowbridge',
    name: '三折虹桥',
    chapter: 'finale',
    tier: 12,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 36,
    hint: '色散棱镜的蓝光触发滑轨推镜就位，红与黄汇入合光晶格熔出橙光，经三折虹桥亮双晶！',
    bounds,
    lights: [{ id: 'l0', x: 110, y: 640, angle: 0, color: COLOR.WHITE, draggable: false }],
    blocks: [block('shield', 490, 560, 32, 160)],
    prisms: [
      { id: 'p_disp', kind: 'dispersion', x: 180, y: 940, angle: 0, r: 32, draggable: true },
      { id: 'p_red', kind: 'reflect90', x: 360, y: 940, angle: 32.5, r: 30, draggable: true },
      // 滑轨镜：蓝光触发后从 (580,920) 滑到 (580,640) 接住橙光上折至 (580,340)!
      { id: 'p_rail', kind: 'reflect90', x: 580, y: 920, angle: 135, r: 30, draggable: false, rail: true },
    ],
    filters: [],
    combiners: [{ id: 'm0', x: 380, y: 640, r: 30, outAngle: 0, minInputs: 2, draggable: false }],
    gates: [
      {
        id: 'g_slide',
        kind: 'latch',
        x: 410,
        y: Math.round(640 + 190 * T25),
        r: 28,
        requiredColor: COLOR.BLUE,
        chargeTime: 0.7,
        slideDuration: 0.5,
        actions: [
          { type: 'dropShield', targetBlockId: 'shield' },
          { type: 'slideTrack', targetPrismId: 'p_rail', to: { x: 580, y: 640 } },
        ],
      },
    ],
    crystals: [{ id: 'c_orange', x: 580, y: 340, r: 28, requiredColor: COLOR.ORANGE }],
    snapPoints: [{ x: 220, y: 640 }, { x: 380, y: 565 }],
    tutorial: null,
    solution: [
      { move: 'p_disp', x: 220, y: 640 },
      { wait: 1.4 },
      { move: 'p_red', x: 380, y: 565 },
    ],
  },

  {
    id: 59,
    key: 'beam-final-dawn',
    name: '破晓前夜',
    chapter: 'finale',
    tier: 12,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 38,
    hint: '可动摇杆灯座：平移配调角先开左红门并触发滑轨，再右移挂蓝滤镜经滑镜点亮蓝晶！',
    bounds,
    lights: [
      {
        id: 'l0',
        x: 360,
        y: 990,
        angle: -90,
        color: COLOR.WHITE,
        draggable: true,
        joystick: true,
        angleRange: [-140, -40],
        snapAngles: [-120, -90, -60],
        bounds: { x0: 180, y0: 940, x1: 540, y1: 1010 },
      },
    ],
    blocks: [
      block('divider', 344, 440, 32, 320),
      door('door', 440, 480, 120, 30, '门'),
    ],
    prisms: [
      // 滑轨镜初始在 (580,920)，触发后滑到 (500,660) 把垂直向上蓝光折向? No straight up goes through door!
      // Put a solid wall blocking x=500, y=620? Let's make light at x=500 straight up hit door, and gate at x=220!
      { id: 'p_rail', kind: 'deflect45R', x: 590, y: 800, angle: 0, r: 30, draggable: false, rail: true },
    ],
    filters: [
      { id: 'f_red', color: COLOR.RED, x: 160, y: 860, r: 28, draggable: true },
      { id: 'f_blue', color: COLOR.BLUE, x: 560, y: 920, r: 28, draggable: true },
    ],
    combiners: [],
    gates: [
      {
        id: 'g_red',
        kind: 'latch',
        x: 220,
        y: 420,
        r: 28,
        requiredColor: COLOR.RED,
        chargeTime: 0.7,
        slideDuration: 0.5,
        actions: [
          { type: 'openDoor', targetBlockId: 'door' },
          { type: 'slideTrack', targetPrismId: 'p_rail', to: { x: 500, y: 680 } },
        ],
      },
    ],
    crystals: [
      { id: 'c_b', x: 620, y: 560, r: 28, requiredColor: COLOR.BLUE },
    ],
    snapPoints: [{ x: 220, y: 680 }, { x: 500, y: 820 }],
    tutorial: null,
    solution: [
      { move: 'l0', x: 220, y: 990 },
      { angle: 'l0', deg: -90 },
      { move: 'f_red', x: 220, y: 680 },
      { wait: 1.4 },
      { move: 'l0', x: 500, y: 990 },
      { move: 'f_blue', x: 500, y: 820 },
    ],
  },

  {
    id: 60,
    key: 'beam-finale',
    name: '万象归光',
    chapter: 'finale',
    tier: 12,
    mode: 'beam',
    hold: 3,
    timeLimit: 0,
    parTime: 36,
    hint: '① 摇杆拨 -120° 并挂红滤镜开红锁存门；② 拨正 -90°，摆入色散与右棱镜，让黄+蓝合绿穿门！',
    bounds,
    lights: [
      {
        id: 'l0',
        x: 360,
        y: 990,
        angle: -65,
        color: COLOR.WHITE,
        draggable: false,
        joystick: true,
        angleRange: [-135, -45],
        snapAngles: [-120, -90, -60],
      },
    ],
    blocks: [
      block('vaultL', 276, 260, 24, 150),
      block('vaultR', 420, 260, 24, 150),
      door('door', 300, 380, 120, 30, '门'),
    ],
    prisms: [
      { id: 'p_disp', kind: 'dispersion', x: 580, y: 920, angle: -90, r: 32, draggable: true },
      { id: 'p_right', kind: 'reflect90', x: 580, y: 720, angle: 80, r: 30, draggable: true },
    ],
    filters: [{ id: 'f_red', color: COLOR.RED, x: 140, y: 930, r: 28, draggable: true }],
    combiners: [{ id: 'm0', x: 360, y: 470, r: 32, outAngle: -90, minInputs: 2, draggable: false }],
    gates: [
      {
        id: 'g0',
        kind: 'latch',
        x: 200,
        y: 713,
        r: 28,
        requiredColor: COLOR.RED,
        chargeTime: 0.7,
        actions: [{ type: 'openDoor', targetBlockId: 'door' }],
      },
    ],
    crystals: [
      { id: 'c_red', x: 220, y: 550, r: 25, requiredColor: COLOR.RED },
      { id: 'c_green', x: 360, y: 290, r: 28, requiredColor: COLOR.GREEN },
    ],
    snapPoints: [{ x: 280, y: 851 }, { x: 360, y: 850 }, { x: 481, y: 590 }],
    tutorial: null,
    solution: [
      { angle: 'l0', deg: -120 },
      { move: 'f_red', x: 280, y: 851 },
      { wait: 1.0 },
      { angle: 'l0', deg: -90 },
      { move: 'p_disp', x: 360, y: 850 },
      { move: 'p_right', x: 481, y: 590 },
    ],
  },
];

/* ==================== 主线 20–60 关融合编排配方 ==================== */

const clone = (v) => JSON.parse(JSON.stringify(v));
const src = (id) => clone(SOURCE.find((l) => l.id === id));

const ORDER = [
  // 20–30 光学入门（11 关）
  20, 21, 25, 27, 28, 34, 35, 38, 41, 48, 52,
  // 31–35 分路
  28, 23, 29, 50, 37,
  // 36–40 联动
  42, 45, 39, 43, 40,
  // 41–45 汇色
  51, 44, 57, 55, 46,
  // 46–50 星轨
  33, 47, 59, 24, 53,
  // 51–55 虹桥
  30, 36, 56, 22, 58,
  // 56–60 万象
  26, 35, 49, 54, 60,
];

const MOVERS = {
  35: [350, 440, 'y'],
  37: [300, 450, 'x'],
  40: [220, 530, 'x'],
  43: [290, 640, 'y'],
  45: [580, 565, 'x'],
  48: [220, 550, 'x'],
  52: [260, 500, 'x'],
  55: [580, 470, 'x'],
  57: [510, 510, 'x'],
};

function shutter([x, y, axis]) {
  const a = axis === 'x' ? 12 : 16;
  const b = axis === 'x' ? 16 : 12;
  return {
    id: 'mv0',
    shape: [
      { x: -a, y: -b },
      { x: a, y: -b },
      { x: a, y: b },
      { x: -a, y: b },
    ],
    path: [-60, 60].map((d) => ({
      x: x + (axis === 'x' ? d : 0),
      y: y + (axis === 'y' ? d : 0),
    })),
    mode: 'pingpong',
    period: 12,
    phase: 0.25,
  };
}

const META = {
  20: { name: '初折', chapter: 'optics', diff: 1, hint: '把 45° 棱镜拖进光路，让白光向上绕过石墙。' },
  21: { name: '直角两折', chapter: 'optics', diff: 2, hint: '先铺水平光路，再用 45° 棱镜把光折向水晶。' },
  22: { name: '一分为二', chapter: 'optics', diff: 1, hint: '拖入分光棱镜，直行不丢的同时另开支路点亮双晶。' },
  23: { name: '初染丹砂', chapter: 'optics', diff: 1, hint: '把红滤镜 △ 放进白光里，染红点亮红水晶。' },
  24: { name: '辨色截断', chapter: 'optics', diff: 2, hint: '先移走上路挡光的红片，再给下路放上黄片 ✦。' },
  25: { name: '叩门', chapter: 'optics', diff: 2, hint: '同一面镜先照开左锁存门，再移到右边照亮水晶。' },
  26: { name: '彩锁长明', chapter: 'optics', diff: 2, hint: '分光持续供光并用红滤镜保持常亮门开启。' },
  27: { name: '移轨借光', chapter: 'optics', diff: 1, hint: '放下分光镜照亮开关，滑轨棱镜会自动推入光路。' },
  28: { name: '拨云寻向', chapter: 'optics', diff: 1, hint: '拨动灯座外柄到下方 -90° 刻度，松手即自锁。' },
  29: { name: '虹现三色', chapter: 'optics', diff: 1, hint: '把色散棱镜拖进白光，一拆三同时点亮红黄蓝。' },
  30: { name: '双星合紫', chapter: 'optics', diff: 2, hint: '拖动合光晶格放在红蓝交点上，合成紫光 ✡。' },

  31: { name: '各赴一岸', chapter: 'paths', diff: 2, parTime: 24, hint: '上路转镜并染红亮红晶，下路直行染蓝亮蓝晶。' },
  32: { name: '镜背避暗', chapter: 'paths', diff: 3, hint: '90° 镜只反亮银面，选对朝向的两镜完成上折再右折。' },
  33: { name: '先分后染', chapter: 'paths', diff: 4, hint: '先用白光分光拆成两路，再分别挂红、蓝滤镜。' },
  34: { name: '熔金生橙', chapter: 'paths', diff: 2, hint: '色散分出红黄蓝，折红光与黄光在晶格合成橙光 ☀。' },
  35: { name: '双门候影', chapter: 'paths', diff: 4, hint: '先开外门锁存，趁动板让开充第二锁，再撤回首镜直射亮晶。' },

  36: { name: '调角染光', chapter: 'relay', diff: 2, hint: '先拨摇杆 -45° 绕开横墙，再接 45° 棱镜与蓝滤镜。' },
  37: { name: '双角渡影', chapter: 'relay', diff: 3, hint: '右蓝路先定好作参照，左红路等移动阴影让开。' },
  38: { name: '彩盾迷津', chapter: 'relay', diff: 4, hint: '上路红光破盾亮红晶，下路蓝光分光常亮守门亮蓝晶。' },
  39: { name: '扫光启闸', chapter: 'relay', diff: 2, hint: '先左拨摇杆 -135° 开锁存门，再右拨 -45° 穿门亮晶。' },
  40: { name: '机关密室', chapter: 'relay', diff: 4, hint: '趁窗口照左门并推滑轨镜，再复用分光配合蓝片守常亮门。' },

  41: { name: '翠羽合绿', chapter: 'spectrum', diff: 2, hint: '红支路先开红锁存门，黄+蓝汇入晶格合绿 ❖ 穿门。' },
  42: { name: '殊途同归', chapter: 'spectrum', diff: 3, hint: '双解：左路拨 -150° 开门再 -135° 挂红片，或右路拨 -45° 补镜挂红片。' },
  43: { name: '双灯融光', chapter: 'spectrum', diff: 4, hint: '蓝光分光兼顾守门与合色，黄光入可动晶格合绿穿门，避开动板。' },
  44: { name: '拨虹分彩', chapter: 'spectrum', diff: 2, hint: '色散镜已就位，拨动摇杆对准 -90° 一次点亮红黄蓝。' },
  45: { name: '三折定角', chapter: 'spectrum', diff: 5, hint: '拨 -90° 补入中镜打通 3 折，挂黄片并等动板让开。' },

  46: { name: '三原色殿', chapter: 'orbit', diff: 2, hint: '双白灯配分光出三路，分别挂红、黄、蓝滤镜亮三晶。' },
  47: { name: '璇玑转影', chapter: 'orbit', diff: 3, hint: '先左拨 -135° 开门并推滑轨镜，再右拨 -45° 挂蓝片亮晶。' },
  48: { name: '破晓前夜', chapter: 'orbit', diff: 4, hint: '灯芯先左移挂红片趁窗口开门推滑镜，再右移挂蓝片穿门亮晶。' },
  49: { name: '三折穿云', chapter: 'orbit', diff: 2, hint: '首镜已固定，补入两面 90° 镜从右侧绕入中央石室。' },
  50: { name: '霓虹双合', chapter: 'orbit', diff: 5, hint: '黄光分光分赴左右，分别与红、蓝同步合出橙 ☀ 和绿 ❖。' },

  51: { name: '同晶异路', chapter: 'bridge', diff: 3, parTime: 32, hint: '主灯两折染红绕壁，第二灯染蓝直上，两束光直接在紫晶合色。' },
  52: { name: '破盾启门', chapter: 'bridge', diff: 4, hint: '趁移动挡板让开先黄光破盾，再移分光配合蓝片守门亮蓝晶。' },
  53: { name: '镜门合紫', chapter: 'bridge', diff: 5, hint: '先拨 -120° 挂红片开红门，再拨正 -90° 色散引红蓝合紫穿门。' },
  54: { name: '风过回廊', chapter: 'bridge', diff: 2, hint: '用两颗 45° 棱镜折出 Z 字通道绕过双墙。' },
  55: { name: '三折虹桥', chapter: 'bridge', diff: 5, hint: '蓝光破盾并推滑轨镜就位，红黄合橙折上等待动板让开。' },

  56: { name: '折分三星', chapter: 'finale', diff: 3, hint: '保留直行支路，向上再分一次光并右折点亮三颗星。' },
  57: { name: '一守一行', chapter: 'finale', diff: 4, parTime: 36, hint: '左灯红光持续守门，右灯移芯到蓝路调 -90° 并挂蓝片亮蓝晶。' },
  58: { name: '紫殿长明', chapter: 'finale', diff: 5, parTime: 42, hint: '第二灯挂蓝片持续守门，主灯色散并引红蓝入晶格合紫。' },
  59: { name: '七彩回廊', chapter: 'finale', diff: 2, hint: '色散镜已就位且蓝路自动开门，摆入斜镜把红光折下与黄合橙。' },
  60: { name: '万象归光', chapter: 'finale', diff: 5, parTime: 48, hint: '右灯黄光常亮守桥，主灯先 -120° 染红开门，再 -90° 色散合绿穿门。' },
};

const zone = (id, acceptId, x, y) => ({ id, acceptId, x, y, r: 36, snapRadius: 24 });
const dragStep = (toast, id, x, y, idx, completeWhen) => ({
  toast,
  gesture: { id, to: { x, y } },
  dashedZones: [zone(`z${idx}`, id, x, y)],
  completeWhen,
});

const TUTORIALS = {
  20: tutorial([dragStep('把棱镜拖进光路', 'p0', 360, 640, 0, 'allLit')]),
  21: tutorial([
    dragStep('先让光右拐', 'p0', 160, 580, 0, 'any:inZone:p0:z0|allLit'),
    dragStep('再把光折向水晶', 'p1', 420, 580, 1, 'allLit'),
  ]),
  22: tutorial([dragStep('在这里分出第二束光', 'p0', 340, 660, 0, 'allLit')]),
  23: tutorial([dragStep('把红滤镜放进白光', 'f0', 340, 620, 0, 'allLit')]),
  24: tutorial([
    dragStep('移开红片，让蓝光通过', 'f_red', 500, 930, 0, 'any:crystal:c0:lit|allLit'),
    dragStep('下路放黄片', 'f_yellow', 360, 720, 1, 'allLit'),
  ]),
  25: tutorial([
    dragStep('先照左锁，等门打开', 'p0', 260, 740, 0, 'any:gate:g0:opened|allLit'),
    dragStep('把同一面镜移到右边', 'p0', 530, 740, 1, 'allLit'),
  ]),
  26: tutorial([
    dragStep('分一束光给上方机关', 'p0', 320, 620, 0, 'any:inZone:p0:z0|gate:g0:opened|allLit'),
    dragStep('给支路染红，留在这里', 'f_red', 320, 500, 1, 'any:gate:g0:opened|allLit'),
  ]),
  27: tutorial([dragStep('照亮开关，让镜子滑入光路', 'p0', 260, 660, 0, 'any:gate:g_slide:opened|allLit')]),
  28: tutorial([
    {
      toast: '把外柄拨到下方刻度',
      gesture: { id: 'l0', fromHandle: true, targetAngle: -90, to: { x: 360, y: 1056 } },
      completeWhen: 'allLit',
    },
  ]),
  29: tutorial([dragStep('让白光穿过色散镜', 'p0', 340, 640, 0, 'allLit')]),
  30: tutorial([dragStep('把晶格放在红蓝交点', 'm0', 360, 540, 0, 'allLit')]),
};

function make(n) {
  const sourceId = ORDER[n - 20];
  const l = src(sourceId);
  const mv = (move, x, y) => ({ move, x, y });
  const turn = (angle, deg) => ({ angle, deg });
  const light = (id, x, y, angle) => ({ id, x, y, angle, color: 7, draggable: false });
  const filter = (id, x, y, color) => ({ id, x, y, r: 28, color, draggable: true });
  const guard = (x, y, c, bx, by, w, h) => {
    l.blocks.push({
      id: 'guardDoor',
      isDoor: true,
      doorLabel: '常门',
      poly: [
        { x: bx, y: by },
        { x: bx + w, y: by },
        { x: bx + w, y: by + h },
        { x: bx, y: by + h },
      ],
    });
    l.gates.push({
      id: 'guard',
      kind: 'hold',
      x,
      y,
      r: 28,
      requiredColor: c,
      chargeTime: 0.5,
      holdGrace: 0.3,
      actions: [{ type: 'openDoor', targetBlockId: 'guardDoor' }],
    });
  };

  l.id = n;
  l.sourceId = sourceId;
  l.mode = 'beam';
  l.hold = 3;
  l.timeLimit = 0;

  if (n > 30) delete l.tutorial;
  if (n === 24) {
    Object.assign(l.filters.find((f) => f.id === 'f_red'), { x: 275, y: 480 });
    Object.assign(l.filters.find((f) => f.id === 'f_blue'), { x: 420, y: 480, draggable: false });
    l.solution = [mv('f_red', 500, 930), mv('f_yellow', 360, 720)];
  }
  if (n === 31) {
    l.key = 'join-two-lanes';
    l.lights = [light('A', 110, 540, 0), light('B', 110, 760, 0)];
    l.prisms = [{ id: 'turn', kind: 'reflect90', x: 210, y: 940, angle: 135, r: 30, draggable: true }];
    l.filters = [filter('fr', 360, 940, 1), filter('fb', 510, 940, 4)];
    l.crystals = [
      { id: 'cr', x: 410, y: 290, r: 28, requiredColor: 1 },
      { id: 'cb', x: 610, y: 760, r: 28, requiredColor: 4 },
    ];
    l.solution = [mv('turn', 410, 540), mv('fr', 410, 410), mv('fb', 370, 760)];
  }
  if (n === 42) {
    l.alternateSolution = [turn('l0', -150), { wait: 0.9 }, turn('l0', -135), mv('f_red', 160, 600)];
  }
  if (n === 44) {
    l.prisms[0].draggable = false;
    l.solution = l.solution.slice(0, 1);
  }
  if (n === 49) {
    Object.assign(l.prisms[0], { x: 130, y: 360, draggable: false });
    l.solution.shift();
  }
  if (n === 51) {
    l.key = 'join-purple-target';
    l.lights.push(light('B', 610, 980, -90));
    l.filters.push(filter('fb', 450, 1040, 4));
    l.crystals[0].requiredColor = 5;
    l.solution.push(mv('fb', 610, 870));
  }
  if (n === 57) {
    l.key = 'join-two-keepers';
    l.blocks = [];
    l.gates = [];
    l.prisms = [];
    l.lights = [
      light('A', 150, 960, -90),
      {
        ...light('B', 380, 950, -120),
        draggable: true,
        joystick: true,
        angleRange: [-135, -45],
        snapAngles: [-90, -45],
        bounds: { x0: 340, x1: 560, y0: 940, y1: 980 },
      },
    ];
    l.filters = [filter('fr', 250, 800, 1), filter('fb', 630, 780, 4)];
    l.crystals = [{ id: 'cb', x: 510, y: 290, r: 28, requiredColor: 4 }];
    guard(150, 380, 1, 440, 395, 140, 28);
    l.solution = [mv('fr', 150, 640), { wait: 0.8 }, mv('B', 510, 950), turn('B', -90), mv('fb', 510, 700)];
  }
  if (n === 58) {
    l.key = 'join-purple-guard';
    l.lights.push(light('B', 96, 530, -90));
    l.filters.push(filter('fb', 96, 920, 4));
    guard(96, 270, 4, 296, 396, 128, 24);
    l.solution.unshift(mv('fb', 96, 390), { wait: 0.8 });
  }
  if (n === 59) {
    Object.assign(l.prisms[0], { x: 220, y: 620, draggable: false });
    l.solution.shift();
  }
  if (n === 60) {
    l.key = 'join-last';
    l.lights.push(light('B', 638, 980, -90));
    l.filters.push(filter('fy', 490, 1010, 2));
    guard(638, 300, 2, 395, 680, 84, 24);
    l.solution.unshift(mv('fy', 638, 500), { wait: 0.8 });
  }
  if (n === 35) l.solution[3].wait = 3;
  if (n === 40 || n === 48 || n === 52) {
    const w = l.solution.find((a) => a.wait);
    if (w) w.wait = n === 52 ? 3 : 3.5;
  }
  if (MOVERS[n]) l.movers = [shutter(MOVERS[n])];

  const meta = META[n];
  l.name = meta.name;
  l.chapter = meta.chapter;
  l.designDifficulty = meta.diff;
  l.hint = meta.hint;
  if (meta.parTime) l.parTime = meta.parTime;
  l.snapPoints = l.solution.filter((s) => s.move).map(({ x, y }) => ({ x, y }));
  if (TUTORIALS[n]) l.tutorial = clone(TUTORIALS[n]);
  return l;
}

export const CAMPAIGN_BEAM_LEVELS = ORDER.map((_, i) => make(i + 20));
