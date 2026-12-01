/**
 * scripts/package.mjs —— 调 electron-builder 出安装包
 * ------------------------------------------------------------------
 * electron-builder 在打包 Windows 安装包时还要额外下载一批工具
 * （winCodeSign / nsis / nsis-resources），默认从 GitHub releases 拉，
 * 国内网络经常是下到一半被掐断：
 *     ⨯ The server aborted pending request  (got: ReadError)
 * 结果就是 release/ 里只有一份 builder-effective-config.yaml，没有安装包。
 *
 * 这里默认把「Electron 本体」和「builder 工具包」的下载源指向 npmmirror，
 * 想换回官方源或私有源，设环境变量覆盖即可：
 *     ELECTRON_MIRROR / ELECTRON_BUILDER_BINARIES_MIRROR
 */

import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { rootDir } from './compile-electron.mjs'

const MIRRORS = {
  ELECTRON_MIRROR: 'https://npmmirror.com/mirrors/electron/',
  ELECTRON_BUILDER_BINARIES_MIRROR: 'https://npmmirror.com/mirrors/electron-builder-binaries/'
}

const env = { ...process.env }
for (const [key, value] of Object.entries(MIRRORS)) {
  if (!env[key]) env[key] = value
}

const cli = path.join(rootDir, 'node_modules', 'electron-builder', 'cli.js')
if (!fs.existsSync(cli)) {
  console.error('没找到 electron-builder，先跑一次依赖安装（npm install / pnpm install）。')
  process.exit(1)
}

// 默认出 Windows 包；额外参数透传（例如 --dir 只解包、--publish never）
const extra = process.argv.slice(2)
const args = [cli, ...(extra.length ? [] : ['--win']), ...extra]

// 允许用 -c.directories.output=xxx 临时改输出目录，清理和报告都要跟着走
const override = extra
  .map((arg) => /^--?c(onfig)?\.directories\.output=(.+)$/.exec(arg)?.[2])
  .find(Boolean)
const outDir = path.join(rootDir, override ?? 'release')

/**
 * electron-builder 解包 Electron 本体时会先写 <appOutDir>.tmp 再原子改名。
 * 上一次打包被 Ctrl+C / 断网打断，这个临时目录就会留在 release/ 里，下次启动时
 * 它先去删——如果里面的文件被占用（杀软扫描、索引服务、另一个实例），
 * 就会甩出一整段 safe-delete 堆栈，看起来像代码问题。这里提前删一次，
 * 删不掉就直说是谁占着，别让人去读堆栈。
 */
function cleanStaleStage(dir) {
  for (const name of ['win-unpacked.tmp', 'win-unpacked.tmp.decompress']) {
    const target = path.join(dir, name)
    if (!fs.existsSync(target)) continue
    try {
      fs.rmSync(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 })
      console.log(`[package] 已清理上次打包的临时目录：${path.relative(rootDir, target)}`)
    } catch (err) {
      console.error(`\n[package] 清不掉上次的临时目录：${target}`)
      console.error(`[package] ${err.code ? `${err.code} ` : ''}${err.message}`)
      console.error(
        '[package] 多半是杀软 / 索引服务还占着里面的文件。重启一次电脑后重跑 npm run build 即可，' +
          '也可以手动删掉这个目录。'
      )
      console.error(
        '[package] 不想重启的话，可以换个输出目录先出包：\n' +
          `  npm run package -- -c.directories.output=release-build\n` +
          '  出完把 .exe 挪回 release/ 即可。\n'
      )
      return false
    }
  }
  return true
}

console.log(`\n[package] electron-builder ${extra.length ? extra.join(' ') : '--win'}`)
console.log(`[package] 输出目录：${path.relative(rootDir, outDir) || '.'}`)
console.log(`[package] 工具包镜像：${env.ELECTRON_BUILDER_BINARIES_MIRROR}\n`)

fs.mkdirSync(outDir, { recursive: true })
if (!cleanStaleStage(outDir)) process.exit(1)

const child = spawn(process.execPath, args, { cwd: rootDir, stdio: 'inherit', env })

child.on('close', (code) => {
  if (code !== 0) {
    console.error(
      '\n[package] 打包失败。如果是下载超时 / aborted，' +
        '多半是网络问题，重跑一次通常能续上；也可以临时关掉代理再试。\n'
    )
    process.exit(code ?? 1)
  }
  report()
})

/** 打包成功后把产物路径打出来，省得去猜在哪个目录 */
function report() {
  if (!fs.existsSync(outDir)) return

  const artifacts = fs
    .readdirSync(outDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(exe|msi|zip|7z|dmg|AppImage|deb)$/i.test(entry.name))
    .map((entry) => {
      const full = path.join(outDir, entry.name)
      const mb = (fs.statSync(full).size / 1024 / 1024).toFixed(1)
      return `  ${entry.name}  (${mb} MB)`
    })

  if (artifacts.length) {
    console.log(`\n[package] 安装包已生成 → ${outDir}`)
    console.log(artifacts.join('\n'))
    console.log('')
  } else {
    console.log(`\n[package] 打包完成，但 ${outDir} 下没有安装包，看看上面的日志。\n`)
  }
}
