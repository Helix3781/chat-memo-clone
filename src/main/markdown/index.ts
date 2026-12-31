import { parseMarkdown, type ParseOptions } from './parser'
import type { RootNode } from './types'

export * from './types'
export { parseMarkdown, parseBlocks, walk, countNodes, type ParseOptions } from './parser'
export { parseInline, type InlineParseOptions } from './inline'

/** 把 AST 渲染为纯文本（用于搜索索引与摘要）。 */
export function astToPlainText(root: RootNode): string {
  const parts: string[] = []
  const visit = (node: RootNode['children'][number]): void => {
    const anyNode = node as unknown as Record<string, unknown>
    if (typeof anyNode.value === 'string') {
      parts.push(anyNode.value)
    }
    const children = anyNode.children
    if (Array.isArray(children)) {
      for (const child of children) visit(child as never)
    }
  }
  for (const child of root.children) visit(child)
  return parts.join('\n')
}

/** 一次性解析：返回 AST 与纯文本。 */
export function parseMarkdownToAst(source: string, options?: ParseOptions): {
  ast: RootNode
  text: string
} {
  const ast = parseMarkdown(source, options)
  return { ast, text: astToPlainText(ast) }
}
