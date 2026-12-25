// 教学文案：按"玩法机制"配置，而不是按关卡散落 if。
//
// 规则：
//   - 某机制在 first 这一关第一次出现 → 显示它的简短说明；
//   - 后续关卡（哪怕机制重复出现、组合出现）→ 不再显示；
//   - 首次引入关的判断依据是关卡数据本身，与玩家是否看过、从哪个入口进来无关。
//
// 新增机制时只改这张表，不用碰渲染和状态机。

export const MECHANICS = [
  // 基础规则：拖动 + 全部点亮 + 连续保持 3 秒
  { id: 'basic', first: 1, text: '拖动光源，照亮水晶' },
  { id: 'multi', first: 3, text: '让两颗水晶一起亮' },
  { id: 'mover', first: 4, text: '等影子移开再停住' },
  { id: 'roamer', first: 8, text: '亮圈后会膨胀，等它缩回去' },
  { id: 'dualLight', first: 11, text: '两盏光各自点亮同色形水晶' },
  { id: 'bothLights', first: 12, text: '双色水晶需要两盏光同时照亮' },
  { id: 'twoSides', first: 15, text: '上下两岸要一起亮' },
];

/** 这一关是否是某个机制的"首次引入关"；是就返回那条教学配置 */
export function mechanismForLevel(levelId) {
  return MECHANICS.find((m) => m.first === levelId) || null;
}

/** 基础通关规则只在基础教学关用文字解释一次 */
export function isBasicTutorial(levelId) {
  const m = mechanismForLevel(levelId);
  return !!m && m.id === 'basic';
}

/** 双光源的操作说明只在双光源首次引入关显示 */
export function teachesDualLight(levelId) {
  const m = mechanismForLevel(levelId);
  return !!m && m.id === 'dualLight';
}
