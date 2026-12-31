#!/usr/bin/env node
/**
 * Markdown AST 解析器自检。
 *
 * 覆盖规格要求的全部块级 / 行内节点类型。
 *
 * 用法：node scripts/verify-markdown.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import url from 'node:url'
import { createRequire } from 'node:module'

const scriptDir = path.dirname(url.fileURLToPath(import.meta.url))
const projectRoot = path.resolve(scriptDir, '..')
const require = createRequire(import.meta.url)

// esbuild 在 pnpm 下未提升，用 vite 依赖链里的 esbuild
function loadEsbuild() {
  const candidates = [
    'esbuild',
    'vite/node_modules/esbuild'
  ]
  for (const candidate of candidates) {
    try {
      const resolved = require.resolve(candidate)
      return require(resolved)
    } catch {
      continue
    }
  }
  // 回退：从 .pnpm 目录里找
  const pnpmDir = path.join(projectRoot, 'node_modules/.pnpm')
  if (fs.existsSync(pnpmDir)) {
    for (const entry of fs.readdirSync(pnpmDir)) {
      if (entry.startsWith('esbuild@')) {
        const main = path.join(pnpmDir, entry, 'node_modules/esbuild/lib/main.js')
        if (fs.existsSync(main)) return require(main)
      }
    }
  }
  throw new Error('找不到 esbuild')
}

const esbuild = loadEsbuild()
const outfile = path.join(projectRoot, 'node_modules/.cache/chatmemo-markdown.mjs')
fs.mkdirSync(path.dirname(outfile), { recursive: true })
await esbuild.build({
  entryPoints: [path.join(projectRoot, 'src/main/markdown/index.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  outfile
})
const { parseMarkdown, countNodes } = await import(url.pathToFileURL(outfile).href)

const SAMPLE = `# 一级标题
## 二级标题

Setext 标题
=========

普通段落，包含 **粗体**、*斜体*、~~删除线~~、^上标^、~下标~、\`行内代码\`。

> 引用块
> 第二行

- 无序项 1
- 无序项 2
  - 嵌套项
- [x] 已完成任务
- [ ] 未完成任务

1. 有序项 1
2. 有序项 2

\`\`\`ts
const x: number = 1
console.log(x)
\`\`\`

    缩进代码块
    第二行

| 表头 A | 表头 B |
| --- | ---: |
| 单元格 1 | 单元格 2 |

---

行内数学 $E = mc^2$ 与块级数学：

$$
\\int_0^1 x dx
$$

图片 ![替代文本](https://example.com/a.png "标题")

[link text](https://example.com/doc "link title") and [reference link][ref]

[ref]: https://example.com/ref

自动链接 <https://example.com> 与字面量 https://example.org/path

脚注引用[^note]

[^note]: 脚注内容

硬换行行尾两个空格  
下一行
`

const ast = parseMarkdown(SAMPLE)
const seen = new Set()
const walk = (node) => {
  seen.add(node.type)
  const children = node.children
  if (Array.isArray(children)) for (const child of children) walk(child)
}
walk(ast)

const EXPECTED = [
  'root',
  'paragraph',
  'atxHeading',
  'setextHeading',
  'codeFenced',
  'codeIndented',
  'blockQuote',
  'list',
  'listItem',
  'table',
  'tableHead',
  'tableRow',
  'tableCell',
  'thematicBreak',
  'hardBreak',
  'softBreak',
  'text',
  'emphasis',
  'strong',
  'strikethrough',
  'superscript',
  'subscript',
  'codeInline',
  'link',
  'image',
  'autolink',
  'literalAutolink',
  'mathInline',
  'mathFlow',
  'footnoteReference',
  'footnoteDefinition'
]

const missing = EXPECTED.filter((type) => !seen.has(type))
console.log(`AST 节点类型（${seen.size} 种）：${[...seen].sort().join(', ')}`)
console.log(`节点总数：${countNodes(ast)}`)

if (missing.length) {
  console.log(`\n❌ 缺少节点类型：${missing.join(', ')}`)
  process.exit(1)
}
console.log(`\n✅ 全部 ${EXPECTED.length} 种 AST 节点类型解析正常。`)
