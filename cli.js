#! /usr/bin/env node

const path = require('path');
const fs = require('fs');
const { getLatestVersion } = require('./core/version.js');
const { getCurrentPackageName } = require('./core/cwd.js');

async function main() {
  let currentPackageName;
  try {
    currentPackageName = getCurrentPackageName();
  } catch (error) {
    console.error('❌ 找不到当前工作环境下的包名');
    process.exit(1);
  }

  const version = await getLatestVersion(currentPackageName);

  await getUIResult(version);
}

main()