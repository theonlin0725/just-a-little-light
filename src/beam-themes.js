// V2 光学 Demo 三套 UI 方案主题注册表：色板、字体阶梯、本地持久化与三星评价计算。
// 遵循微信小游戏兼容性约束：不直接碰 DOM / localStorage，持久化走 plat.getStorage / plat.setStorage。

import { COLOR, colorGlyph, colorName, toMask } from './optics.js';
import { plat } from './platform.js';

export const V2_THEME_KEY = 'projection.v2ui.v1';
export const THEME_ORDER = ['a', 'b', 'c'];

export const FONT_UI =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif';
export const FONT_TITLE = '"Songti SC", "STSong", "Noto Serif SC", "SimSun", serif';

export const CHAPTER_META = {
  prism: { short: '棱镜', code: 'PRISM' },
  filter: { short: '滤镜', code: 'FILTER' },
  gate: { short: '机关', code: 'GATE' },
  aim: { short: '摇杆', code: 'ORBIT' },
  spectrum: { short: '合光', code: 'SPECTRUM' },
};

const RYB_A = {
  [COLOR.NONE]: [160, 178, 200],
  [COLOR.RED]: [255, 94, 102],
  [COLOR.YELLOW]: [255, 224, 92],
  [COLOR.BLUE]: [86, 174, 255],
  [COLOR.ORANGE]: [255, 152, 56],
  [COLOR.PURPLE]: [201, 116, 255],
  [COLOR.GREEN]: [82, 232, 148],
  [COLOR.WHITE]: [255, 247, 230],
};

const RYB_B = {
  [COLOR.NONE]: [138, 169, 181],
  [COLOR.RED]: [255, 77, 109],
  [COLOR.YELLOW]: [255, 228, 94],
  [COLOR.BLUE]: [66, 184, 255],
  [COLOR.ORANGE]: [255, 145, 48],
  [COLOR.PURPLE]: [201, 117, 255],
  [COLOR.GREEN]: [60, 242, 160],
  [COLOR.WHITE]: [232, 255, 255],
};

const RYB_C = {
  [COLOR.NONE]: [158, 181, 189],
  [COLOR.RED]: [255, 110, 122],
  [COLOR.YELLOW]: [255, 218, 117],
  [COLOR.BLUE]: [104, 188, 255],
  [COLOR.ORANGE]: [255, 162, 77],
  [COLOR.PURPLE]: [206, 142, 255],
  [COLOR.GREEN]: [99, 230, 168],
  [COLOR.WHITE]: [255, 245, 228],
};

export const BEAM_THEMES = {
  a: {
    id: 'a',
    code: 'A',
    shortName: '月影',
    label: 'A 月影',
    title: '光学新章',
    subtitle: '月影极简 · 精致光学派',
    bgStops: ['#080E1A', '#060A12', '#04060B'],
    panel: 'rgba(14, 22, 36, 0.94)',
    panelBorder: 'rgba(232, 205, 155, 0.24)',
    cta: '#EFCC86',
    ctaHi: '#FFE6B3',
    ctaText: '#141923',
    secondary: 'rgba(21, 33, 51, 0.85)',
    secondaryBorder: 'rgba(212, 228, 247, 0.18)',
    accent: '#8EE8F8',
    gold: '#EFCC86',
    success: '#7CF0C4',
    warn: '#FF7B6B',
    text: '#F4ECE0',
    sub: '#9EB0C7',
    muted: '#6E8199',
    boardBorder: 'rgba(165, 205, 255, 0.08)',
    ryb: RYB_A,
  },
  b: {
    id: 'b',
    code: 'B',
    shortName: '星曜',
    label: 'B 星曜',
    title: '星曜光学局',
    subtitle: '暗夜霓虹星象派',
    bgStops: ['#06111B', '#040B12', '#03080E'],
    astrolabe: '#4AC8D9',
    panel: 'rgba(12, 30, 45, 0.92)',
    panelBorder: 'rgba(143, 245, 223, 0.26)',
    cta: '#8FF5DF',
    ctaHi: '#BAFFEE',
    ctaText: '#071A22',
    secondary: 'rgba(14, 34, 50, 0.88)',
    secondaryBorder: 'rgba(143, 245, 223, 0.24)',
    accent: '#8FF5DF',
    gold: '#FFD88A',
    violet: '#C78BFF',
    success: '#3CF2A0',
    warn: '#FF4D6D',
    text: '#ECF9F4',
    sub: '#8AA9B5',
    muted: '#4B6470',
    ryb: RYB_B,
  },
  c: {
    id: 'c',
    code: 'C',
    shortName: '琉璃',
    label: 'C 琉璃',
    title: '光学图鉴',
    subtitle: '触感手作玻璃派',
    bgOuter: '#0B131C',
    bgVignette: '#05090E',
    slate: '#13202E',
    innerShadow: '#080F17',
    brass: '#D4B47C',
    stoneTop: '#253749',
    stoneBot: '#16222E',
    stoneBevel: '#4C6882',
    copperDoor: '#5B3C26',
    amberCore: '#F2B56B',
    panel: 'rgba(24, 39, 54, 0.95)',
    panelBorder: 'rgba(243, 212, 176, 0.26)',
    cta: '#F3D4B0',
    ctaTop: '#FFF0D6',
    ctaBot: '#D9B47E',
    ctaText: '#14222D',
    secondary: 'rgba(24, 39, 54, 0.92)',
    secondaryBorder: 'rgba(243, 212, 176, 0.26)',
    accent: '#8BE3D0',
    gold: '#F3D4B0',
    jade: '#8BE3D0',
    success: '#8BE3D0',
    warn: '#FF6E7A',
    text: '#F6EFE2',
    sub: '#9EB5BD',
    muted: '#6C838C',
    ryb: RYB_C,
  },
};

export function normalizeTheme(id) {
  if (typeof id === 'string') {
    const k = id.trim().toLowerCase();
    if (k === 'a' || k === 'b' || k === 'c') return k;
  }
  return 'a';
}

export function getTheme(id) {
  return BEAM_THEMES[normalizeTheme(id)];
}

export function loadBeamTheme() {
  try {
    const raw = plat.getStorage(V2_THEME_KEY);
    return normalizeTheme(raw);
  } catch {
    return 'a';
  }
}

export function saveBeamTheme(id) {
  const clean = normalizeTheme(id);
  try {
    plat.setStorage(V2_THEME_KEY, clean);
  } catch {
    /* 隐私模式或存储不可用 */
  }
  return clean;
}

export function themeColorRgb(themeId, mask) {
  const theme = getTheme(themeId);
  const m = toMask(mask);
  return theme.ryb[m] || theme.ryb[COLOR.WHITE];
}

export function themeColorCss(themeId, mask, alpha = 1) {
  const [r, g, b] = themeColorRgb(themeId, mask);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function calcBeamStars(level, elapsed) {
  if (!level || !level.parTime) return 3;
  const t = Math.max(0, Number(elapsed) || 0);
  if (t <= level.parTime) return 3;
  if (t <= level.parTime * 1.5) return 2;
  return 1;
}

export function elementBriefLabel(el) {
  if (!el) return '';
  if (el.kind === 'reflect90') return '90° 反射镜';
  if (el.kind === 'deflect45L') return '45° 左偏棱镜';
  if (el.kind === 'deflect45R') return '45° 右偏棱镜';
  if (el.kind === 'splitter') return '分光棱镜';
  if (el.kind === 'dispersion') return '色散棱镜';
  if (el.color !== undefined && el.joystick === undefined && el.requiredColor === undefined) {
    const m = toMask(el.color);
    return `${colorName(m)}滤镜 ${colorGlyph(m)}`;
  }
  if (el.minInputs !== undefined) return '合光晶格';
  if (el.angle !== undefined) return el.joystick ? '可移摇杆灯座' : '可移光源';
  return '光学元件';
}
