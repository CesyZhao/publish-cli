const inquirer = require('inquirer');
const { parseVersion, getReleaseVersion, updateVersion } = require("./version");
const { gitOperations } = require("./git");
const { setNpmRegistry, ensureNpmLoggedIn, publishToNpm, restoreNpmRegistry, setNpmToken, restoreNpmToken } = require("./npm");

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
    //指定版本号
    if (answers.releaseType === 'specific') {
      newVersion = answers.specificVersion;
    } else if (['major', 'minor', 'patch'].includes(answers.releaseType)) {
      //非预发版本
      currentVersion[answers.releaseType]++;
      newVersion = `${currentVersion.major}.${currentVersion.minor}.${currentVersion.patch}`;
    } else {
      // 预发布版本
      newVersion = getReleaseVersion(currentVersion, answers.releaseType);
    }

    console.log(`🚀准备发布版本: ${newVersion}`);

    // 1. 更新版本号
    updateVersion(newVersion);

    // 2. git增加tag并提交
    gitOperations(newVersion);

    // 3. 设置npm源
    const oldRegistryUrl = await setNpmRegistry();

    // 4. 设置npm access token
    const oldToken = await setNpmToken();

    try {
      // 5. 发布到npm
      await publishToNpm();
      
      console.log('🎉 全流程发布完成！');
    } finally {
      // 6.恢复npm access token
      await restoreNpmToken(oldToken);
      
      // 7. 恢复npm源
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