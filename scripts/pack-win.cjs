/**
 * Windows 安装包打包脚本（规避 Windows MAX_PATH 260 限制）。
 *
 * pnpm 的 .pnpm/<pkg>@<ver>_<hash> 目录嵌套较深，项目路径稍长时，
 * app-builder-lib 的 NSIS include 绝对路径会超过 260 字符，导致 makensis 报
 * `!include: could not open file` 失败（NSIS 3.0.4.1 非 longPathAware）。
 *
 * 这里把 NSIS 模板复制到短路径临时目录，并覆写 app-builder-lib 的
 * `nsisTemplatesDir` 导出（NsisTarget 在运行时读取该属性），其余流程与
 * `electron-builder --win` 完全一致，产物输出到项目 dist/。
 *
 * 用法：node scripts/pack-win.cjs
 */
const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')

async function main() {
  const projectDir = path.resolve(__dirname, '..')
  process.chdir(projectDir)

  const shortTpl = 'C:\\cm-nsis-tpl'
  const ebPkg = require.resolve('electron-builder/package.json', { paths: [projectDir] })
  const requireFromEb = createRequire(ebPkg)
  const nsisUtilPath = requireFromEb.resolve('app-builder-lib/out/targets/nsis/nsisUtil.js')
  const nsisUtil = require(nsisUtilPath)

  fs.rmSync(shortTpl, { recursive: true, force: true })
  fs.cpSync(nsisUtil.nsisTemplatesDir, shortTpl, { recursive: true })
  nsisUtil.nsisTemplatesDir = shortTpl
  console.log(`[pack-win] nsisTemplatesDir -> ${shortTpl}`)

  try {
    const electronBuilder = requireFromEb('electron-builder')
    const result = await electronBuilder.build({
      targets: electronBuilder.Platform.WINDOWS.createTarget(
        ['nsis', 'zip'],
        electronBuilder.Arch.x64
      ),
      config: path.join(projectDir, 'electron-builder.yml'),
      publish: 'never'
    })
    console.log('[pack-win] artifacts:', result)
  } finally {
    try {
      fs.rmSync(shortTpl, { recursive: true, force: true })
    } catch {
      /* 临时目录清理失败不影响构建结果 */
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
