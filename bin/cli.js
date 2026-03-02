#! /usr/bin/env node

const { getLatestVersion } = require('../core/version.js');
const { getCurrentPackageName } = require('../core/cwd.js');
const { getUIResult } = require('../core/ui.js');
const { ensureNpmLoggedIn } = require('../core/npm.js');

async function main() {
  // 1. 优先校验 npm 登录状态
  await ensureNpmLoggedIn();

  let currentPackageName;
  try {
    currentPackageName = getCurrentPackageName();
  } catch (error) {
    console.error('❌ 找不到当前工作环境下的包名:', error);
    process.exit(1);
  }

  const version = await getLatestVersion(currentPackageName);

  await getUIResult(version);
}

main()