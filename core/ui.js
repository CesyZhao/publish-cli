const inquirer = require('inquirer');
const util = require('util');
const exec = util.promisify(require('child_process').exec);
const fs = require('fs');
const path = require('path');
const { parseVersion, getReleaseVersion, updateVersion } = require("./version");
const { gitOperations } = require("./git");
const { setNpmRegistry, ensureNpmLoggedIn, publishToNpm, restoreNpmRegistry, setNpmToken, restoreNpmToken } = require("./npm");

// 检查Node版本并尝试切换
async function checkAndSwitchNodeVersion() {
  console.log('🔍 检查Node版本要求...');
  
  // 读取package.json获取engines.node信息
  const packageJsonPath = path.join(process.cwd(), 'package.json');
  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  
  if (!packageJson.engines || !packageJson.engines.node) {
    console.log('⚠️ package.json中未定义engines.node，跳过版本检查');
    return;
  }
  
  const requiredVersion = packageJson.engines.node;
  console.log(`📋 要求的Node版本: ${requiredVersion}`);
  
  // 获取当前node版本
  const { stdout: currentVersion } = await exec('node -v');
  console.log(`📊 当前Node版本: ${currentVersion.trim()}`);
  
  // 检查版本是否符合要求
  try {
    const semver = await import('semver');
    const satisfies = semver.default.satisfies(currentVersion.trim(), requiredVersion);
    
    if (satisfies) {
      console.log('✅ Node版本符合要求');
      return;
    } else {
      console.log(`❌ 当前Node版本不符合要求，尝试使用nvm切换...`);
      
      // 检查是否安装了nvm
      try {
        await exec('command -v nvm');
        console.log('🔧 检测到nvm，正在切换Node版本...');
        
        // 尝试使用nvm切换到满足要求的最低版本
        const minVersion = semver.default.minVersion(requiredVersion);
        await exec(`nvm install ${minVersion.version}`);
        await exec(`nvm use ${minVersion.version}`);
        
        console.log(`✅ 已切换到Node ${minVersion.version}`);
      } catch (error) {
        console.error(`❌ 未检测到nvm或切换失败，无法自动切换Node版本`);
        console.error(`💡 请手动安装满足要求的Node版本 (${requiredVersion}) 或安装nvm进行版本管理`);
        throw new Error(`Node版本不满足要求，当前版本: ${currentVersion.trim()}, 要求: ${requiredVersion}`);
      }
    }
  } catch (error) {
    console.error('❌ 检查Node版本时发生错误:', error.message);
    throw error;
  }
}

// 运行构建命令
async function runBuildCommand() {
  console.log('🏗️ 开始运行构建命令...');
  
  const packageJsonPath = path.join(process.cwd(), 'package.json');
  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  
  // 检查是否有build或dist命令
  if (packageJson.scripts && packageJson.scripts.build) {
    console.log('🔍 检测到build命令，正在运行...');
    try {
      await exec('npm run build', { stdio: 'inherit' });
      console.log('✅ build命令执行成功');
    } catch (error) {
      console.error('❌ build命令执行失败:', error.message);
      throw error;
    }
  } else if (packageJson.scripts && packageJson.scripts.dist) {
    console.log('🔍 检测到dist命令，正在运行...');
    try {
      await exec('npm run dist', { stdio: 'inherit' });
      console.log('✅ dist命令执行成功');
    } catch (error) {
      console.error('❌ dist命令执行失败:', error.message);
      throw error;
    }
  } else {
    console.error('❌ package.json中未定义build或dist命令');
    throw new Error('缺少构建命令，需要在package.json中定义build或dist脚本');
  }
}

// 复制package.json到构建输出目录
async function copyPackageJsonToDist() {
  console.log('📦 正在复制package.json到构建输出目录...');
  
  const packageJsonPath = path.join(process.cwd(), 'package.json');
  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  
  // 确定输出目录
  let outputDir = 'dist';
  if (packageJson.main) {
    const mainDir = path.dirname(packageJson.main);
    if (mainDir !== '.') {
      outputDir = mainDir;
    }
  }
  if (packageJson.module) {
    const moduleDir = path.dirname(packageJson.module);
    if (moduleDir !== '.' && moduleDir !== outputDir) {
      outputDir = moduleDir;
    }
  }
  if (packageJson.types || packageJson.typings) {
    const typesDir = path.dirname(packageJson.types || packageJson.typings);
    if (typesDir !== '.' && typesDir !== outputDir) {
      outputDir = typesDir;
    }
  }
  
  // 如果outputDir仍然为'.'，默认使用'dist'
  if (outputDir === '.') {
    outputDir = 'dist';
  }
  
  // 确保输出目录存在
  const outputPath = path.join(process.cwd(), outputDir);
  
  try {
    // 检查输出目录是否存在
    await fs.promises.access(outputPath);
    
    // 复制package.json到输出目录
    const destPath = path.join(outputPath, 'package.json');
    await fs.promises.copyFile(packageJsonPath, destPath);
    
    console.log(`✅ package.json已复制到 ${outputDir}/ 目录`);
  } catch (error) {
    console.error(`❌ 输出目录 ${outputDir} 不存在或复制package.json失败: ${error.message}`);
    throw error;
  }
}

async function getUIResult (latestVersion) {
  console.log('✅ 自动发版流程已启动');
	console.log('!!! 使用前请确保仓库内已经是可发布状态 !!!');
  
  if (!latestVersion) {
    console.log('⚠️ 该包尚未在 npm 发布，将作为首次发布');
    latestVersion = '0.0.0';
  }
  
  const currentVersion = parseVersion(latestVersion);
  const choices = [
		{
			name: `Major【大版本】 (${parseInt(currentVersion.major) + 1}.0.0)`,
			value: 'major',
		},
		{
			name: `Minor【小版本】 (${currentVersion.major}.${parseInt(currentVersion.minor) + 1}.0)`,
			value: 'minor',
		},
		{
			name: `Patch【修订版本】 (${currentVersion.major}.${currentVersion.minor}.${parseInt(currentVersion.patch) + 1})`,
			value: 'patch',
		},
		{name: `Prepatch【预发修订版本】`, value: 'prepatch'},  
		{name: `Preminor【预发小版本】`, value: 'preminor'},
		{name: `Premajor【预发大版本】`, value: 'premajor'},
		{name: `Prerelease【预发版】`, value: 'prerelease'},
		{name: `Specific version【指定版本】`, value: 'specific'},
	]

  try {
    const answers = await inquirer.prompt([
      {
        type: 'list',
        name: 'releaseType',
        message: '请选择版本号的更新类型:',
        choices: choices,
      },
      {
        type: 'input',
        name: 'specificVersion',
        message: '输入具体的版本号:',
        when: (answers) => answers.releaseType === 'specific',
        validate: (input) =>
          /\d+\.\d+\.\d+(-\w+\.\d+)?/.test(input) ||
          '版本号必须符合语义化版本控制规范。',
      },
    ]);

    let newVersion = '';
    // 指定版本号
    if (answers.releaseType === 'specific') {
      newVersion = answers.specificVersion;
    } else if (['major', 'minor', 'patch'].includes(answers.releaseType)) {
      // 非预发版本
      currentVersion[answers.releaseType]++;
      newVersion = `${currentVersion.major}.${currentVersion.minor}.${currentVersion.patch}`;
    } else {
      // 预发布版本
      newVersion = getReleaseVersion(currentVersion, answers.releaseType);
    }

    console.log(`🚀 准备发布版本: ${newVersion}`);

    // 1. 更新版本号
    updateVersion(newVersion);

    // 2. git增加tag并提交
    gitOperations(newVersion);

    // 3. 检查node版本要求并尝试切换
    await checkAndSwitchNodeVersion();

    // 4. 运行构建命令
    await runBuildCommand();

    // 5. 复制package.json到构建输出目录
    await copyPackageJsonToDist();

    // 6. 设置npm源
    const oldRegistryUrl = await setNpmRegistry();

    // 7. 设置npm access token
    const oldToken = await setNpmToken();

    try {
      // 8. 发布到npm
      await publishToNpm();
      
      console.log('🎉 全流程发布完成！');
    } finally {
      // 9. 恢复npm access token
      await restoreNpmToken(oldToken);
      
      // 10. 恢复npm源
      await restoreNpmRegistry(oldRegistryUrl);
    }
  } catch (error) {
    console.error('❌ 发布流程发生错误:', error.message);
    process.exit(1);
  }
}

module.exports = {
	getUIResult,
};