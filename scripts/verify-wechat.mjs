// 微信包静态校验：结构、体积、可解析、关键能力与正式/镜像/体验包隔离边界。
//   node scripts/verify-wechat.mjs

import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const ROOT = path.resolve(import.meta.dirname, '..');
const files = ['game.js', 'game.json', 'project.config.json', 'build-info.json'];
let fail = 0;
const ok = (c, m) => {
  console.log(`${c ? '✓' : '✗'} ${m}`);
  if (!c) fail++;
};

async function dirExists(p) {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
}

async function verifyBundle(name, { expectChannel, expectQa, expectTestAccess, label }) {
  const OUT = path.join(ROOT, name);
  console.log(`\n--- ${label} (${name}/) ---`);
  let allPresent = true;
  for (const f of files) {
    try {
      const st = await stat(path.join(OUT, f));
      ok(st.isFile() && st.size > 0, `${name}/${f} 存在 (${(st.size / 1024).toFixed(1)} KB)`);
    } catch {
      ok(false, `${name}/${f} 缺失`);
      allPresent = false;
    }
  }
  if (!allPresent) return null;

  const gameJs = await readFile(path.join(OUT, 'game.js'), 'utf8');
  const gameJson = JSON.parse(await readFile(path.join(OUT, 'game.json'), 'utf8'));
  const projectJson = JSON.parse(await readFile(path.join(OUT, 'project.config.json'), 'utf8'));
  const info = JSON.parse(await readFile(path.join(OUT, 'build-info.json'), 'utf8'));

  ok(gameJson.deviceOrientation === 'portrait', `${name}/game.json 竖屏`);
  ok(projectJson.compileType === 'game', `${name}/project.config.json 是小游戏工程 (compileType=game)`);
  ok(typeof projectJson.libVersion === 'string' && projectJson.libVersion.length > 0, `${name} 基础库 ${projectJson.libVersion}`);
  ok(projectJson.appid === (info.appid || 'touristappid'), `${name} appid 与 build-info 一致 (${projectJson.appid})`);

  let parseOk = true;
  try {
    // eslint-disable-next-line no-new-func
    new Function(gameJs);
  } catch (e) {
    parseOk = false;
    console.log(`  ${name} 解析错误:`, e.message);
  }
  ok(parseOk, `${name}/game.js 可被解析`);

  const kb = Buffer.byteLength(gameJs) / 1024;
  ok(kb < 4096, `${name} 主包 ${kb.toFixed(1)} KB < 4 MB（无需分包）`);
  ok(info.buildId && gameJs.includes(info.buildId), `${name} 包内自报 buildId 与 build-info 一致 (${info.buildId})`);
  const real = createHash('sha256').update(Buffer.from(gameJs, 'utf8')).digest('hex');
  ok(info.sha256 === real, `${name} build-info 的 sha256 与最终产物一致 (${real.slice(0, 12)}…)`);

  ok(info.channel === expectChannel, `${name} channel=${info.channel} (预期 ${expectChannel})`);
  ok(info.qa === expectQa, `${name} qa=${info.qa} (预期 ${expectQa})`);
  ok(info.testAccess === expectTestAccess, `${name} testAccess=${info.testAccess} (预期 ${expectTestAccess})`);
  ok(info.hasRealQaModule === expectQa, `${name} metafile hasRealQaModule=${info.hasRealQaModule}`);
  ok(info.hasRealTestAccessModule === expectTestAccess, `${name} metafile hasRealTestAccessModule=${info.hasRealTestAccessModule}`);

  // 关键微信能力检查
  ok(gameJs.includes('wx.createRewardedVideoAd'), `${name} 包含真实激励视频调用`);
  ok(gameJs.includes('onClose') && gameJs.includes('onError') && gameJs.includes('offClose'), `${name} 包含激励视频事件绑定与解绑`);
  ok(gameJs.includes('1004') && gameJs.includes('1002') && gameJs.includes('1008'), `${name} 包含微信激励视频错误码 1002/1004/1008`);
  ok(gameJs.includes('getSystemInfoSync'), `${name} 包含设备信息适配`);
  ok(gameJs.includes('onTouchStart') && gameJs.includes('onTouchEnd'), `${name} 包含触摸适配`);
  ok(gameJs.includes('onHide') && gameJs.includes('onShow'), `${name} 包含前后台生命周期`);
  ok(gameJs.includes('setStorageSync'), `${name} 包含微信存储`);
  ok(gameJs.includes('createCanvas'), `${name} 包含小游戏画布`);

  // 原生双菜单与 5:4 封面导出
  for (const api of ['showShareMenu', 'onShareAppMessage', 'onShareTimeline', 'shareAppMessage', 'toTempFilePathSync']) {
    ok(gameJs.includes(api), `${name} 包含原生转发能力 ${api}`);
  }

  // 文案洁净度：无“引导完成”、无距离冗余、无旧“分享卡片”按钮、无皮肤旧“广告解锁”标签
  ok(!/引导完成|本局移动|个人最短|参考距离|分享卡片|tag:\s*["']广告解锁["']/.test(gameJs), `${name} 不含旧结语/距离标签/分享大按钮/广告解锁标签`);

  // 无广告位 + 转发策略时，断言真实路由为转发解锁而非回落到广告/claim
  const bundleAdConfigured = !!(info.adConfigured || info.adUnitId || (info.adUnitIds && (info.adUnitIds.hint || info.adUnitIds.skin)));
  const bundlePolicy = String(info.noAdPolicy || 'shareTrial').trim();
  if (!bundleAdConfigured && (bundlePolicy === 'share' || bundlePolicy === 'shareTrial')) {
    ok(
      gameJs.includes('转发解锁') && gameJs.includes('转发给好友免费获取') && gameJs.includes('转发给好友移除'),
      `${name} 无广告位时包含完整转发解锁文案`
    );
    ok(!/var\s+\w+\s*=\s*"claim"/.test(gameJs) && gameJs.includes('"shareTrial"'), `${name} 无广告位默认路由为 shareTrial`);
  }
  if (expectChannel === 'release' || expectChannel === 'release-mirror') {
    ok(gameJs.includes('projection.save.v3') && !gameJs.includes('projection.save.dev.v1'), `${name} 使用正式存档键 projection.save.v3`);
  }

  // 严格隔离检查
  if (!expectQa && !expectTestAccess) {
    ok(!/unlockAll|jumpTo|grantSkin|__qa|TEST_ACCESS_ONLY|ADMIN|admin=1/.test(gameJs), `${name} 无任何 QA/ADMIN/测试入口残留`);
  } else if (!expectQa && expectTestAccess) {
    ok(!/__qa|unlockAll|jumpTo|grantSkin/.test(gameJs), `${name} 无全局 __qa 残留`);
    ok(gameJs.includes('TEST_ACCESS_ONLY') && gameJs.includes('trial'), `${name} 包含 trial 环境受限测试模块`);
  }

  return info;
}

const releaseInfo = await verifyBundle('wechat', {
  expectChannel: 'release',
  expectQa: false,
  expectTestAccess: false,
  label: '正式包',
});

if (await dirExists(path.join(ROOT, 'wechat-v2-demo'))) {
  await verifyBundle('wechat-v2-demo', {
    expectChannel: 'release-mirror',
    expectQa: false,
    expectTestAccess: false,
    label: '同步镜像包',
  });
}

if (await dirExists(path.join(ROOT, 'wechat-trial'))) {
  await verifyBundle('wechat-trial', {
    expectChannel: 'trial',
    expectQa: false,
    expectTestAccess: true,
    label: '真机体验版测试包',
  });
}

if (releaseInfo) {
  const adIdsInfo = releaseInfo.adUnitIds || {};
  const anyAdConfigured = !!(releaseInfo.adConfigured || releaseInfo.adUnitId || adIdsInfo.hint || adIdsInfo.skin);
  console.log(`\n${fail ? `✗ ${fail} 项未通过` : '✓ 微信包静态检查全部通过'}`);
  console.log(`  appid       ${releaseInfo.appid || '(未配置)'}`);
  console.log(`  noAdPolicy  ${releaseInfo.noAdPolicy || 'shareTrial'}`);
  console.log(`  adUnitId    ${releaseInfo.adUnitId || '(未配置)'}`);
  console.log(`  adUnitIds   hint=${adIdsInfo.hint || '(回退 adUnitId)'} skin=${adIdsInfo.skin || '(回退 adUnitId)'}`);
  console.log(`  广告状态    ${anyAdConfigured ? '已配置真实广告位 ID' : `未配置（按 noAdPolicy=${releaseInfo.noAdPolicy || 'shareTrial'} 处理）`}`);
  console.log(`  QA 入口     ${releaseInfo.qa ? '包含（勿直接提审）' : '已移除'}`);
  console.log(`  TEST_ACCESS ${releaseInfo.testAccess ? '包含（勿直接提审）' : '已移除'}`);
}
process.exit(fail ? 1 : 0);
