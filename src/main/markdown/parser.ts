import { parseInline } from './inline'
import type {
  AtxHeadingNode,
  BlockQuoteNode,
  CodeFencedNode,
  CodeIndentedNode,
  FootnoteDefinitionNode,
  HtmlNode,
  ListItemNode,
  ListNode,
  MarkdownBlockNode,
  MarkdownNode,
  MathFlowNode,
  ParagraphNode,
  RootNode,
  SetextHeadingNode,
  TableCellNode,
  TableHeadNode,
  TableNode,
  TableRowNode,
  TableSeparatorNode,
  ThematicBreakNode
} from './types'

/**
 * 块级 Markdown 解析器（自研，不依赖第三方 Markdown 库）。
 *
 * 支持：ATX 标题 / Setext 标题 / 围栏代码 / 缩进代码 / 引用块 /
 *       列表 / 任务列表 / 表格 / 分隔线 / 硬换行 / 图片 / 自动链接 /
 *       字面量自动链接 / 数学公式（`$…$` 与 `$$…$$`）/ 脚注 / 上标下标 / 删除线。
 */

export interface ParseOptions {
  /** 是否把字面量裸 URL 解析成自动链接。默认 true。 */
  literalAutolink?: boolean
}

interface Line {
  text: string
  number: number
}

const THEMATIC_BREAK = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/
const ATX_HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?\s*#*\s*$/
const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`]*)$/
const BULLET_ITEM = /^( {0,3})([-*+])(?:[ \t]+(.*))?$/
const ORDERED_ITEM = /^( {0,3})(\d{1,9})([.)])(?:[ \t]+(.*))?$/
const TASK_MARKER = /^\[([ xX])\]\s+/
const SETEXT_UNDERLINE = /^ {0,3}(=+|-+)\s*$/
const TABLE_DELIMITER = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/
const BLOCKQUOTE = /^ {0,3}>\s?/
const FOOTNOTE_DEF = /^\[\^([^\]]+)\]:\s*(.*)$/
const HTML_BLOCK = /^ {0,3}<(\/?[a-zA-Z][\w-]*)/

/**
 * 解析 Markdown 文档为 AST。
 */
export function parseMarkdown(source: string, options: ParseOptions = {}): RootNode {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const context: ParseContext = {
    literalAutolink: options.literalAutolink ?? true,
    footnotes: new Map()
  }
  const nodes = parseBlocks(toLines(lines), context)
  const root: RootNode = { type: 'root', children: nodes }
  return root
}

interface ParseContext {
  literalAutolink: boolean
  footnotes: Map<string, MarkdownBlockNode[]>
}

function toLines(lines: string[]): Line[] {
  return lines.map((text, index) => ({ text, number: index + 1 }))
}

/** 解析块级节点序列。 */
export function parseBlocks(lines: Line[], context: ParseContext): MarkdownBlockNode[] {
  const nodes: MarkdownBlockNode[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index]
    const trimmed = line.text.trim()

    // 空行
    if (!trimmed) {
      index += 1
      continue
    }

    // 数学块 $$...$$
    if (trimmed.startsWith('$$')) {
      const block = parseMathFlow(lines, index, context)
      if (block) {
        nodes.push(block.node)
        index = block.next
        continue
      }
    }

    // 围栏代码
    const fence = FENCE.exec(line.text)
    if (fence) {
      nodes.push(parseFencedCode(lines, index, fence[1], fence[2]))
      index = skipFenced(lines, index, fence[1])
      continue
    }

    // ATX 标题
    const atx = ATX_HEADING.exec(line.text)
    if (atx) {
      nodes.push({
        type: 'atxHeading',
        depth: atx[1].length as AtxHeadingNode['depth'],
        children: parseInline(atx[2] ?? '', { literalAutolink: context.literalAutolink })
      } satisfies AtxHeadingNode)
      index += 1
      continue
    }

    // 分隔线
    if (THEMATIC_BREAK.test(line.text)) {
      nodes.push({ type: 'thematicBreak' } satisfies ThematicBreakNode)
      index += 1
      continue
    }

    // 引用块
    if (BLOCKQUOTE.test(line.text)) {
      const block = parseBlockQuote(lines, index, context)
      nodes.push(block.node)
      index = block.next
      continue
    }

    // 缩进代码（4 空格）
    if (/^ {4}\S/.test(line.text)) {
      const block = parseIndentedCode(lines, index)
      nodes.push(block.node)
      index = block.next
      continue
    }

    // 脚注定义
    const footnote = FOOTNOTE_DEF.exec(line.text)
    if (footnote) {
      const block = parseFootnoteDefinition(lines, index, footnote[1], footnote[2], context)
      nodes.push(block.node)
      index = block.next
      continue
    }

    // 列表
    if (BULLET_ITEM.test(line.text) || ORDERED_ITEM.test(line.text)) {
      const block = parseList(lines, index, context)
      nodes.push(block.node)
      index = block.next
      continue
    }

    // 表格
    if (line.text.includes('|') && index + 1 < lines.length && TABLE_DELIMITER.test(lines[index + 1].text)) {
      const block = parseTable(lines, index, context)
      nodes.push(block.node)
      index = block.next
      continue
    }

    // HTML 块
    if (HTML_BLOCK.test(line.text)) {
      nodes.push({ type: 'html', value: line.text } satisfies HtmlNode)
      index += 1
      continue
    }

    // 段落（可能以 Setext 标题结束）
    const paragraph = parseParagraph(lines, index, context)
    nodes.push(paragraph.node)
    index = paragraph.next
  }

  return nodes
}

/** 解析段落 / Setext 标题。 */
function parseParagraph(
  lines: Line[],
  start: number,
  context: ParseContext
): { node: MarkdownBlockNode; next: number } {
  const buffer: string[] = []
  let index = start

  while (index < lines.length) {
    const text = lines[index].text
    if (!text.trim()) break
    // 段落被其它块级结构打断
    if (
      ATX_HEADING.test(text) ||
      THEMATIC_BREAK.test(text) ||
      FENCE.test(text) ||
      BLOCKQUOTE.test(text) ||
      BULLET_ITEM.test(text) ||
      ORDERED_ITEM.test(text)
    ) {
      break
    }
    // Setext 标题下划线
    const setext = SETEXT_UNDERLINE.exec(text)
    if (setext && buffer.length) {
      const depth = setext[1][0] === '=' ? 1 : 2
      return {
        node: {
          type: 'setextHeading',
          depth,
          children: parseInline(buffer.join('\n').trim(), { literalAutolink: context.literalAutolink })
        } satisfies SetextHeadingNode,
        next: index + 1
      }
    }
    buffer.push(text)
    index += 1
  }

  const value = buffer.join('\n').trim()
  if (!value) {
    return { node: { type: 'paragraph', children: [] } satisfies ParagraphNode, next: index + 1 }
  }
  return {
    node: {
      type: 'paragraph',
      children: parseInline(value, { literalAutolink: context.literalAutolink })
    } satisfies ParagraphNode,
    next: index
  }
}

/** 解析围栏代码块。 */
function parseFencedCode(
  lines: Line[],
  start: number,
  fence: string,
  info: string
): CodeFencedNode {
  const marker = fence[0]
  const length = fence.length
  const content: string[] = []
  let index = start + 1
  while (index < lines.length) {
    const text = lines[index].text
    const closing = new RegExp(`^ {0,3}\\${marker}{${length},}\\s*$`)
    if (closing.test(text)) {
      index += 1
      break
    }
    content.push(text)
    index += 1
  }
  const trimmedInfo = info.trim()
  const [lang, ...metaParts] = trimmedInfo ? trimmedInfo.split(/\s+/) : []
  return {
    type: 'codeFenced',
    lang: lang ?? null,
    meta: metaParts.length ? metaParts.join(' ') : null,
    value: content.join('\n')
  }
}

function skipFenced(lines: Line[], start: number, fence: string): number {
  const marker = fence[0]
  const length = fence.length
  const closing = new RegExp(`^ {0,3}\\${marker}{${length},}\\s*$`)
  let index = start + 1
  while (index < lines.length) {
    if (closing.test(lines[index].text)) return index + 1
    index += 1
  }
  return index
}

/** 解析缩进代码块。 */
function parseIndentedCode(lines: Line[], start: number): { node: CodeIndentedNode; next: number } {
  const content: string[] = []
  let index = start
  while (index < lines.length) {
    const text = lines[index].text
    if (!text.trim()) {
      // 连续空行属于代码块的前提是下一行仍是缩进代码
      const next = lines[index + 1]
      if (!next || !/^ {4}/.test(next.text)) break
      content.push('')
      index += 1
      continue
    }
    if (!/^ {4}/.test(text)) break
    content.push(text.slice(4))
    index += 1
  }
  return {
    node: { type: 'codeIndented', value: content.join('\n') },
    next: index
  }
}

/** 解析引用块。 */
function parseBlockQuote(
  lines: Line[],
  start: number,
  context: ParseContext
): { node: BlockQuoteNode; next: number } {
  const inner: Line[] = []
  let index = start
  while (index < lines.length) {
    const text = lines[index].text
    if (BLOCKQUOTE.test(text)) {
      inner.push({ text: text.replace(BLOCKQUOTE, ''), number: lines[index].number })
      index += 1
      continue
    }
    // 懒延续
    if (text.trim() && inner.length) {
      inner.push({ text, number: lines[index].number })
      index += 1
      continue
    }
    break
  }
  return {
    node: { type: 'blockQuote', children: parseBlocks(inner, context) },
    next: index
  }
}

/** 解析列表。 */
function parseList(
  lines: Line[],
  start: number,
  context: ParseContext
): { node: ListNode; next: number } {
  const first = lines[start].text
  const ordered = ORDERED_ITEM.test(first)
  const items: ListItemNode[] = []
  let index = start
  let spread = false

  while (index < lines.length) {
    const text = lines[index].text
    if (!text.trim()) {
      // 空行后若仍是同级列表项则继续，否则结束
      const next = lines[index + 1]
      if (!next || !next.text.trim()) break
      const nextBullet = BULLET_ITEM.exec(next.text)
      const nextNumbered = ORDERED_ITEM.exec(next.text)
      if (!nextBullet && !nextNumbered) break
      spread = true
      index += 1
      continue
    }
    const bullet = BULLET_ITEM.exec(text)
    const numbered = ORDERED_ITEM.exec(text)
    if (!bullet && !numbered) break
    if (ordered && !numbered) break
    if (!ordered && !bullet) break

    // BULLET_ITEM: 1=缩进 2=标记 3=内容；ORDERED_ITEM: 1=缩进 2=数字 3=分隔符 4=内容
    const indent = bullet ? bullet[1].length : (numbered?.[1].length ?? 0)
    const raw = bullet ? (bullet[3] ?? '') : (numbered?.[4] ?? '')
    const markerWidth = bullet ? 2 : (numbered?.[2].length ?? 1) + 2
    const contentIndent = indent + markerWidth
    const itemLines: Line[] = [{ text: raw, number: lines[index].number }]
    index += 1

    // 收集列表项的续行（含缩进的嵌套列表）
    while (index < lines.length) {
      const next = lines[index].text
      if (!next.trim()) {
        const after = lines[index + 1]
        if (after && /^\s{2,}\S/.test(after.text)) {
          itemLines.push({ text: '', number: lines[index].number })
          index += 1
          continue
        }
        break
      }
      const nextBullet = BULLET_ITEM.exec(next)
      const nextNumbered = ORDERED_ITEM.exec(next)
      const nextIndent = nextBullet
        ? nextBullet[1].length
        : nextNumbered
          ? nextNumbered[1].length
          : -1
      if (nextIndent >= 0) {
        // 缩进更深 → 属于本项内容（嵌套列表）；同级或更浅 → 兄弟项
        if (nextIndent > indent) {
          itemLines.push({ text: next.slice(indent + 2), number: lines[index].number })
          index += 1
          continue
        }
        break
      }
      if (/^\s{2,}/.test(next)) {
        itemLines.push({ text: next.slice(Math.min(contentIndent, next.length - next.trimStart().length)), number: lines[index].number })
        index += 1
        continue
      }
      if (itemLines.length && !/^\s/.test(next)) {
        // 懒延续
        itemLines.push({ text: next, number: lines[index].number })
        index += 1
        continue
      }
      break
    }

    let checked: boolean | null = null
    let itemContent = itemLines
    const task = TASK_MARKER.exec(itemLines[0]?.text ?? '')
    if (task) {
      checked = task[1].toLowerCase() === 'x'
      itemContent = [{ text: itemLines[0].text.slice(task[0].length), number: itemLines[0].number }, ...itemLines.slice(1)]
    }

    const children = parseBlocks(itemContent, context)
    if (checked !== null) {
      // 任务列表：首个子节点前插入 taskListCheck
      children.unshift({ type: 'taskListCheck', checked })
    }
    items.push({
      type: 'listItem',
      checked,
      spread,
      children
    })
  }

  const startNumber = ordered ? Number(ORDERED_ITEM.exec(first)?.[2] ?? 1) : null
  return {
    node: {
      type: 'list',
      ordered,
      start: startNumber,
      spread,
      children: items
    },
    next: index
  }
}

/** 解析表格。 */
function parseTable(
  lines: Line[],
  start: number,
  context: ParseContext
): { node: TableNode; next: number } {
  const headerCells = splitTableRow(lines[start].text)
  const delimiterCells = splitTableRow(lines[start + 1].text)
  const align = delimiterCells.map((cell) => {
    const trimmed = cell.trim()
    const left = trimmed.startsWith(':')
    const right = trimmed.endsWith(':')
    if (left && right) return 'center' as const
    if (right) return 'right' as const
    if (left) return 'left' as const
    return null
  })

  const rows: TableRowNode[] = []
  const head: TableRowNode = {
    type: 'tableRow',
    header: true,
    children: headerCells.map(
      (cell) =>
        ({
          type: 'tableCell',
          children: parseInline(cell.trim(), { literalAutolink: context.literalAutolink })
        }) satisfies TableCellNode
    )
  }
  const headNode: TableHeadNode = { type: 'tableHead', children: [head] }

  let index = start + 2
  while (index < lines.length) {
    const text = lines[index].text
    if (!text.trim() || !text.includes('|')) break
    const cells = splitTableRow(text)
    rows.push({
      type: 'tableRow',
      header: false,
      children: cells.map(
        (cell) =>
          ({
            type: 'tableCell',
            children: parseInline(cell.trim(), { literalAutolink: context.literalAutolink })
          }) satisfies TableCellNode
      )
    })
    index += 1
  }

  return {
    node: {
      type: 'table',
      align,
      children: [headNode, ...rows]
    },
    next: index
  }
}

/** 拆分表格行。 */
function splitTableRow(text: string): string[] {
  let value = text.trim()
  if (value.startsWith('|')) value = value.slice(1)
  if (value.endsWith('|')) value = value.slice(0, -1)
  const cells: string[] = []
  let buffer = ''
  let escaped = false
  for (const ch of value) {
    if (escaped) {
      buffer += ch
      escaped = false
      continue
    }
    if (ch === '\\') {
      escaped = true
      continue
    }
    if (ch === '|') {
      cells.push(buffer)
      buffer = ''
      continue
    }
    buffer += ch
  }
  cells.push(buffer)
  return cells
}

/** 解析块级数学公式。 */
function parseMathFlow(
  lines: Line[],
  start: number,
  context: ParseContext
): { node: MathFlowNode; next: number } | null {
  const first = lines[start].text.trim()
  const singleLine = /^\$\$(.+)\$\$$/.exec(first)
  if (singleLine) {
    return {
      node: { type: 'mathFlow', value: singleLine[1] },
      next: start + 1
    }
  }
  const content: string[] = []
  let index = start + 1
  while (index < lines.length) {
    const text = lines[index].text
    if (text.includes('$$')) {
      content.push(text.replace('$$', '').trim())
      index += 1
      break
    }
    content.push(text)
    index += 1
  }
  if (!content.length) return null
  void context
  return {
    node: { type: 'mathFlow', value: content.join('\n').trim() },
    next: index
  }
}

/** 解析脚注定义。 */
function parseFootnoteDefinition(
  lines: Line[],
  start: number,
  label: string,
  firstLine: string,
  context: ParseContext
): { node: FootnoteDefinitionNode; next: number } {
  const inner: Line[] = [{ text: firstLine, number: lines[start].number }]
  let index = start + 1
  while (index < lines.length) {
    const text = lines[index].text
    if (!text.trim()) break
    if (/^\s{4}/.test(text)) {
      inner.push({ text: text.slice(4), number: lines[index].number })
      index += 1
      continue
    }
    break
  }
  return {
    node: {
      type: 'footnoteDefinition',
      label,
      identifier: label.toLowerCase(),
      children: parseBlocks(inner, context)
    },
    next: index
  }
}

/** 遍历 AST 所有节点。 */
export function walk(node: MarkdownNode, visit: (node: MarkdownNode) => void): void {
  visit(node)
  const children = (node as { children?: MarkdownNode[] }).children
  if (Array.isArray(children)) {
    for (const child of children) walk(child, visit)
  }
}

/** 统计 AST 节点数量。 */
export function countNodes(node: MarkdownNode): number {
  let total = 0
  walk(node, () => {
    total += 1
  })
  return total
}

export { TableSeparatorNode }
