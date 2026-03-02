const path = require('path');
const fs = require('fs');

function getCurrentPackageName() {
  const pkgPath = path.resolve(process.cwd(), "package.json");
  if (!fs.existsSync(pkgPath)) {
    console.error('❌ 在当前目录下找不到 package.json');
    process.exit(1);
  }

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const currentPackageName = pkg.name;

  return currentPackageName
}

module.exports = {
  getCurrentPackageName,
}