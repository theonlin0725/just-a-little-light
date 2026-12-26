// 构建微信小游戏工程。
//
//   npm run build:wechat                 # 构建：wechat/（正式）+ wechat-dev/（QA）+ wechat-v2-demo/（正式镜像）
//   npm run build:wechat:release         # 只构建 wechat/
//   node scripts/build-wechat.mjs --trial-only  # 只构建 wechat-trial/（真机体验版，无全局 QA，带 envVersion==='trial' 管理员入口）
//
// wechat/          提审/上传用：qa=false, testAccess=false，编译期 stub 彻底剔除
// wechat-v2-demo/  同步镜像：qa=false, testAccess=false（避免旧导入目录看到老版本）
// wechat-dev/      开发者工具自测用：qa=true, testAccess=true（含 __qa 与 admin=1 / 5 连击）
// wechat-trial/    体验版用：qa=false, testAccess=true（仅 envVersion==='trial' 生效，无全局 __qa）

import { build } from 'esbuild';
import { mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const cfg = JSON.parse(await readFile(path.join(ROOT, 'config/wechat.config.json'), 'utf8'));
const appid = process.env.WX_APPID || cfg.appid || '';
const adUnitId = String(process.env.WX_AD_UNIT_ID || cfg.adUnitId || '').trim();
const rawAdIds = cfg.adUnitIds && typeof cfg.adUnitIds === 'object' ? cfg.adUnitIds : {};
const adUnitIds = {
  hint: String(process.env.WX_AD_UNIT_ID_HINT || rawAdIds.hint || '').trim(),
  skin: String(process.env.WX_AD_UNIT_ID_SKIN || rawAdIds.skin || '').trim(),
};
const rawNoAdPolicy = String(process.env.WX_NO_AD_POLICY || cfg.noAdPolicy || 'shareTrial').trim();
const noAdPolicy = rawNoAdPolicy === 'claim' ? 'claim' : 'shareTrial';
const adConfigured = !!(adUnitId || adUnitIds.hint || adUnitIds.skin);

const onlyRelease = process.argv.includes('--release-only');
const onlyTrial = process.argv.includes('--trial-only');
const onlyQa = !!process.env.ONLY_QA;

if ([onlyRelease, onlyTrial, onlyQa].filter(Boolean).length > 1) {
  throw new Error('--release-only / --trial-only / ONLY_QA 互斥，请只指定一个');
}

const qaStubPath = path.join(ROOT, 'config', '.qa-stub.js');
await writeFile(qaStubPath, 'export function installQa() {}\n');

const testAccessStubPath = path.join(ROOT, 'config', '.test-access-stub.js');
await writeFile(
  testAccessStubPath,
  'export function isTestAccessAllowed() { return false; }\nexport function createTestAccessController() { return null; }\n'
);

function makeStubPlugins({ qa, testAccess }) {
  const plugins = [];
  if (!qa) {
    plugins.push({
      name: 'qa-stub',
      setup(b) {
        b.onResolve({ filter: /qa-wx\.js$/ }, () => ({ path: qaStubPath }));
      },
    });
  }
  if (!testAccess) {
    plugins.push({
      name: 'test-access-stub',
      setup(b) {
        b.onResolve({ filter: /test-access\.js$/ }, () => ({ path: testAccessStubPath }));
      },
    });
  }
  return plugins;
}

async function bundleInto(
  outDir,
  {
    qa,
    testAccess,
    channel,
    minify,
    defaultMode = 'classic',
    appidOverride = null,
    projectNameOverride = null,
    preserveReadme = false,
  }
) {
  const OUT = path.join(ROOT, outDir);
  if (!preserveReadme) await rm(OUT, { recursive: true, force: true });
  else await rm(path.join(OUT, 'project.private.config.json'), { force: true });
  await mkdir(OUT, { recursive: true });

  const useAppId = appidOverride !== null ? appidOverride : appid;
  const useProjectName = projectNameOverride || cfg.projectname;

  const common = {
    entryPoints: [path.join(ROOT, 'src/main-wx.js')],
    bundle: true,
    format: 'iife',
    target: ['es2017'],
    charset: 'utf8',
    platform: 'neutral',
    outfile: path.join(OUT, 'game.js'),
    legalComments: 'none',
    minify,
    metafile: true,
    plugins: makeStubPlugins({ qa, testAccess }),
    logLevel: 'warning',
  };

  const sharedDefines = {
    __WX_AD_UNIT_ID__: JSON.stringify(adUnitId),
    __WX_AD_UNIT_IDS__: JSON.stringify(adUnitIds),
    __WX_NO_AD_POLICY__: JSON.stringify(noAdPolicy),
    __WX_QA__: qa ? 'true' : 'false',
    __WX_TEST_ACCESS__: testAccess ? 'true' : 'false',
    __WX_CHANNEL__: JSON.stringify(channel),
    __WX_DEFAULT_MODE__: JSON.stringify(defaultMode),
  };

  // 先构建一遍拿哈希，再把 buildId 写回包内，保证自报版本与产物一致
  await build({
    ...common,
    define: { ...sharedDefines, __WX_BUILD_ID__: JSON.stringify('pending') },
  });
  const first = await readFile(path.join(OUT, 'game.js'));
  const buildId = createHash('sha256').update(first).digest('hex').slice(0, 12);

  const finalRes = await build({
    ...common,
    define: { ...sharedDefines, __WX_BUILD_ID__: JSON.stringify(buildId) },
  });

  const bundledInputs = Object.keys((finalRes.metafile && finalRes.metafile.inputs) || {}).map((p) =>
    path.relative(ROOT, path.resolve(ROOT, p)).replace(/\\/g, '/')
  );

  await writeFile(
    path.join(OUT, 'game.json'),
    JSON.stringify(
      {
        deviceOrientation: 'portrait',
        showStatusBar: false,
        networkTimeout: { request: 10000, connectSocket: 10000, uploadFile: 10000, downloadFile: 10000 },
      },
      null,
      2
    )
  );

  const finalAppId = useAppId || 'touristappid';
  await writeFile(
    path.join(OUT, 'project.config.json'),
    JSON.stringify(
      {
        appid: finalAppId,
        projectname: useProjectName,
        description: cfg.description,
        compileType: 'game',
        libVersion: cfg.libVersion,
        isGameTourist: finalAppId === 'touristappid',
        setting: { urlCheck: false, es6: false, enhance: false, postcss: false, minified: false, uglyCompile: false },
        packOptions: { ignore: [], include: [] },
      },
      null,
      2
    )
  );

  const body = await readFile(path.join(OUT, 'game.js'));
  const sha256 = createHash('sha256').update(body).digest('hex');
  const info = {
    buildId,
    builtAt: new Date().toISOString(),
    channel,
    defaultMode,
    appid: useAppId || null,
    adUnitId: adUnitId || null,
    adUnitIds: {
      hint: adUnitIds.hint || null,
      skin: adUnitIds.skin || null,
    },
    noAdPolicy,
    adConfigured,
    qa,
    testAccess,
    minified: minify,
    libVersion: cfg.libVersion,
    bytes: body.length,
    sha256,
    hasRealQaModule: bundledInputs.some((p) => p === 'src/qa-wx.js'),
    hasRealTestAccessModule: bundledInputs.some((p) => p === 'src/test-access.js'),
    files: ['game.js', 'game.json', 'project.config.json'],
  };
  await writeFile(path.join(OUT, 'build-info.json'), JSON.stringify(info, null, 2));
  return { outDir, info };
}

const results = [];
if (onlyTrial) {
  results.push(
    await bundleInto('wechat-trial', {
      qa: false,
      testAccess: true,
      channel: 'trial',
      minify: true,
      defaultMode: 'classic',
    })
  );
} else if (onlyRelease) {
  results.push(
    await bundleInto('wechat', {
      qa: false,
      testAccess: false,
      channel: 'release',
      minify: true,
      defaultMode: 'classic',
    })
  );
} else if (onlyQa) {
  results.push(
    await bundleInto('wechat-dev', {
      qa: true,
      testAccess: true,
      channel: 'qa',
      minify: false,
      defaultMode: 'classic',
    })
  );
} else {
  results.push(
    await bundleInto('wechat', {
      qa: false,
      testAccess: false,
      channel: 'release',
      minify: true,
      defaultMode: 'classic',
    })
  );
  results.push(
    await bundleInto('wechat-dev', {
      qa: true,
      testAccess: true,
      channel: 'qa',
      minify: false,
      defaultMode: 'classic',
    })
  );
  results.push(
    await bundleInto('wechat-v2-demo', {
      qa: false,
      testAccess: false,
      channel: 'release-mirror',
      minify: true,
      defaultMode: 'classic',
      projectNameOverride: cfg.projectname,
      preserveReadme: true,
    })
  );
}

for (const { outDir, info } of results) {
  console.log(
    `${outDir}/  ${info.channel}  ${(info.bytes / 1024).toFixed(1)} KB  buildId=${info.buildId} qa=${info.qa} testAccess=${info.testAccess}`
  );
  console.log(`  sha256   ${info.sha256}`);
}
console.log(`  appid       ${appid || '(未配置，占位 touristappid)'}`);
console.log(`  noAdPolicy  ${noAdPolicy}`);
console.log(`  adUnitId    ${adUnitId || '(未配置)'}`);
console.log(`  adUnitIds   hint=${adUnitIds.hint || '(回退 adUnitId)'} skin=${adUnitIds.skin || '(回退 adUnitId)'}`);
if (!adConfigured) {
  console.log(`  ⚠ 尚未配置真实激励视频广告位 ID（当前按 noAdPolicy=${noAdPolicy} 处理；开通流量主后填入 adunit-xxx 自动走视频）`);
}
if (!appid) console.log('\n没有 AppID：只能本地导入体验，上传与体验版二维码需要你填入真实 AppID。');
