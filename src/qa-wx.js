// 内部 QA 工具。只有 QA 构建（wechat-dev/）会把这段装进包；正式与体验包均替换成空模块。
// 这里的任何能力（跳关 / 解锁 / 模拟）都不得出现在提审包与正式包里。

import { contentStamp } from './content.js';

export function installQa({ getGame, testAccess, shareController, buildId, adUnitId, layout, ads, extra }) {
  const cur = () => (typeof getGame === 'function' ? getGame() : null);
  globalThis.__qa = {
    get game() { return cur(); },
    testAccess,
    shareController,
    stamp: contentStamp(),
    build: buildId,
    ads,
    ...(extra || {}),
    layout: () => (layout ? layout() : null),
    unlockAll() {
      if (testAccess) testAccess.enter({ openLevels: true });
      console.log('[qa] entered isolated ADMIN test access');
    },
    exitAdmin() {
      if (testAccess) testAccess.exit();
    },
    jumpTo(i) {
      const g = cur();
      if (g) g.startLevel(i);
    },
    jumpToBeam(i = 0) {
      const g = cur();
      if (g) g.startLevel(19 + Math.max(0, Math.min(40, i | 0)));
      console.log(`[qa] beam level ${20 + Math.max(0, Math.min(40, i | 0))}`);
    },
    grantSkin(id) {
      if (testAccess && !testAccess.isAdmin) testAccess.enter({ openLevels: false });
      const g = cur();
      if (g) {
        if (!g.save.skins.unlocked.includes(id)) g.save.skins.unlocked.push(id);
        g.equipSkin(id);
      }
    },
    // shareTrial 模拟回归辅助（绝不出现在正式包）
    simShareShort() {
      const g = cur();
      if (!g || !g.pendingReward) return false;
      const base = g.pendingReward.issuedMs;
      g.onAppHide(base + 200);
      return g.onAppShow(base + 700);
    },
    simShareLong() {
      const g = cur();
      if (!g || !g.pendingReward) return false;
      const base = g.pendingReward.issuedMs;
      g.onAppHide(base + 200);
      return g.onAppShow(base + 3200);
    },
    simShareNoHide() {
      const g = cur();
      if (!g || !g.pendingReward) return false;
      g.cancelPendingReward(g.pendingReward.token, '未检测到切换，可重试');
      return true;
    },
    simShareError() {
      const g = cur();
      if (!g || !g.pendingReward) return false;
      g.cancelPendingReward(g.pendingReward.token, '暂时无法转发');
      return true;
    },
    simShareExpire() {
      const g = cur();
      if (!g || !g.pendingReward) return false;
      const base = g.pendingReward.issuedMs;
      g.onAppHide(base + 200);
      return g.onAppShow(base + 65000);
    },
  };
  console.log(`[qa] ${contentStamp()} build=${buildId} adUnit=${adUnitId ? 'set' : 'empty'}`);
}
