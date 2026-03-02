const util = require('util');
const exec = util.promisify(require('child_process').exec);
const inquirer = require('inquirer');
const fs = require('fs');
const path = require('path');

/**
 * 确保用户已登录npm
 * @returns {Promise<string>} 返回已登录用户的名称或抛出错误
 */
async function ensureNpmLoggedIn() {
	try {
		const {stdout} = await exec('npm whoami');
		console.log(`✅ 检测到您已作为${stdout.trim()}登录到 npm。`);
		return stdout.trim();
	} catch (error) {
		console.error('❌ 检测到您还未登录 npm，或者登录已过期。');
		console.log('💡 请在终端执行 `npm login` 完成登录后，重新运行此脚本。');
		process.exit(1);
	}
}

/**
 * 异步地发布到npm
 * @returns {Promise<void>}
 */
async function publishToNpm() {
	console.log('🚀🚀🚀 正在发布到 npm...');

	try {
		const {stdout, stderr} = await exec('npm publish', { stdio: 'inherit' });

		if (stderr) {
			console.log(`✅ 发布输出: ${stderr}`);
		}

		console.log(`🎉🎉🎉 npm包发布成功: ${stdout}`);
	} catch (error) {
		console.error(`❌ 发布失败: ${error.message}`);
		throw error;
	}
}

/**
 * 设置npm的registry到指定的URL，并返回旧的registry
 * @returns {Promise<string>} 当成功时返回旧的registry URL
 */
async function setNpmRegistry() {
	try {
		const {stdout: getRegistryStdout} = await exec(`npm config get registry`);
		const oldNpmRegistry = getRegistryStdout.trim();

		const NPM_REGISTRY_URL = 'https://registry.npmjs.org/';
		await exec(`npm config set registry ${NPM_REGISTRY_URL}`);

		console.log(`✅ npm registry已设置为: ${NPM_REGISTRY_URL}`);
		return oldNpmRegistry; // 返回旧的registry，以便后续可以恢复
	} catch (error) {
		if (error.stdout) {
			console.error(`❌ 设置npm registry stdout输出流: ${error.stdout}`);
		}
		if (error.stderr) {
			console.error(`❌ 设置npm registry stderr出错: ${error.stderr}`);
		}
		console.error(`❌ 设置npm registry中发生错误: ${error.message}`);
		throw error; // 抛出错误以供调用者处理
	}
}

/**
 * 恢复npm的registry为旧的URL
 * @returns {Promise<void>}
 */
async function restoreNpmRegistry(oldNpmRegistry) {
	if (oldNpmRegistry) {
		try {
			await exec(`npm config set registry ${oldNpmRegistry}`);
			console.log(`✅ npm registry已恢复为: ${oldNpmRegistry}`);
		} catch (error) {
			if (error.stdout) {
				console.error(`✅ 恢复npm registry输出流: ${error.stdout}`);
			}
			if (error.stderr) {
				console.error(`❌ 恢复npm registry出错: ${error.stderr}`);
			}
			console.error(`❌ 恢复npm registry中发生错误: ${error.message}`);
			throw error; // 抛出错误以供调用方处理
		}
	} else {
		console.error(`❌ 未找到旧的npm registry，无法恢复。`);
		throw new Error(`❌ 未找到旧的npm registry，无法恢复。`);
	}
}

/**
 * 设置npm的access token
 * @returns {Promise<string>} 返回旧的token（如果存在）
 */
async function setNpmToken() {
	try {
		// 检查是否已经存在有效的token
		let existingToken = null;
		try {
			const { stdout: currentToken } = await exec('npm config get //registry.npmjs.org/:_authToken');
			existingToken = currentToken.trim();
			if (existingToken && existingToken !== 'null' && existingToken !== 'undefined') {
				console.log('✅ 检测到已配置的npm Access Token');
				return null; // 不需要替换已有token，返回null表示没有旧token被替换
			}
		} catch (error) {
			// 忽略错误，可能是因为没有设置过token
		}

		// 询问用户输入access token
		const answers = await inquirer.prompt([
			{
				type: 'password',
				name: 'token',
				message: '请输入您的npm Access Token:',
				mask: '*',
				validate: (input) => {
					if (!input) {
						return 'Access Token不能为空';
					}
					if (input.length < 30) {
						return 'Access Token格式似乎不正确';
					}
					return true;
				}
			}
		]);

		// 获取旧的token值（如果存在）
		let oldToken = null;
		try {
			const { stdout: currentToken } = await exec('npm config get //registry.npmjs.org/:_authToken');
			oldToken = currentToken.trim();
			if (oldToken === 'null' || oldToken === 'undefined') oldToken = null;
		} catch (error) {
			// 忽略错误，可能是因为没有设置过token
		}

		// 设置新的token
		await exec(`npm config set //registry.npmjs.org/:_authToken ${answers.token}`);

		console.log('✅ npm Access Token已设置');
		return oldToken;
	} catch (error) {
		if (error.isTtyError) {
			// 当在非TTY环境下（如CI/CD）处理
			console.error('\n❌ 无法获取用户输入，请预先配置npm访问令牌');
			throw new Error('请在环境中预先配置npm访问令牌');
		} else {
			console.error(`❌ 设置npm token时发生错误: ${error.message}`);
			throw error;
		}
	}
}

/**
 * 恢复npm的access token
 * @returns {Promise<void>}
 */
async function restoreNpmToken(oldToken) {
	// 如果oldToken为null，表示没有替换之前的token，无需恢复
	if (oldToken === null) {
		console.log('ℹ️ 未更换Access Token，无需恢复');
		return;
	}
	
	if (oldToken && oldToken !== 'null' && oldToken !== 'undefined') {
		try {
			await exec(`npm config set //registry.npmjs.org/:_authToken ${oldToken}`);
			console.log('✅ npm Access Token已恢复');
		} catch (error) {
			console.error(`❌ 恢复npm token时发生错误: ${error.message}`);
			throw error;
		}
	} else {
		try {
			// 删除token配置
			await exec('npm config delete //registry.npmjs.org/:_authToken');
			console.log('✅ npm Access Token配置已清理');
		} catch (error) {
			console.error(`❌ 清理npm token配置时发生错误: ${error.message}`);
		}
	}
}

module.exports = {
  ensureNpmLoggedIn,
  publishToNpm,
  setNpmRegistry,
  restoreNpmRegistry,
  setNpmToken,
  restoreNpmToken,
}
