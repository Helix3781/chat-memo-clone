import type {
  AutolinkNode,
  CodeInlineNode,
  EmphasisNode,
  FootnoteReferenceNode,
  HardBreakNode,
  ImageNode,
  LinkNode,
  LinkReferenceNode,
  LiteralAutolinkNode,
  MarkdownInlineNode,
  MathInlineNode,
  SoftBreakNode,
  StrikethroughNode,
  StrongNode,
  SubscriptNode,
  SuperscriptNode,
  TextNode
} from './types'

/**
 * 行内解析器。
 *
 * 支持：强调 / 强强调 / 删除线 / 上标 / 下标 / 行内代码 / 链接 / 图片 /
 *      自动链接（`<url>`）/ 字面量自动链接（裸 URL）/ 行内数学（`$…$`）/
 *      脚注引用 / 硬换行（行尾两空格或反斜杠）/ 软换行。
 */

const URL_PATTERN = /^(https?:\/\/|www\.)[^\s<>()[\]"]+/i
const AUTOLINK_PATTERN = /^<((?:https?|mailto|ftp):[^\s<>]+)>/i

export interface InlineParseOptions {
  /** 是否解析字面量自动链接。 */
  literalAutolink?: boolean
}

/**
 * 解析一段行内文本。
 */
export function parseInline(source: string, options: InlineParseOptions = {}): MarkdownInlineNode[] {
  const literalAutolink = options.literalAutolink ?? true
  const nodes: MarkdownInlineNode[] = []
  let buffer = ''
  let index = 0

  const flush = (): void => {
    if (buffer) {
      nodes.push({ type: 'text', value: buffer } satisfies TextNode)
      buffer = ''
    }
  }

  while (index < source.length) {
    const rest = source.slice(index)

    // 转义
    if (source[index] === '\\' && index + 1 < source.length) {
      const next = source[index + 1]
      if (next === '\n') {
        flush()
        nodes.push({ type: 'hardBreak' } satisfies HardBreakNode)
        index += 2
        continue
      }
      buffer += next
      index += 2
      continue
    }

    // 硬换行：行尾两个空格
    if (source[index] === ' ' && source[index + 1] === ' ' && /[ \t]*\n/.test(rest.slice(2))) {
      flush()
      nodes.push({ type: 'hardBreak' } satisfies HardBreakNode)
      index += 2
      continue
    }

    // 软换行
    if (source[index] === '\n') {
      flush()
      nodes.push({ type: 'softBreak' } satisfies SoftBreakNode)
      index += 1
      continue
    }

    // 行内代码
    if (source[index] === '`') {
      const match = /^(`+)([\s\S]*?)\1(?!`)/.exec(rest)
      if (match) {
        flush()
        nodes.push({
          type: 'codeInline',
          value: match[2].trim()
        } satisfies CodeInlineNode)
        index += match[0].length
        continue
      }
    }

    // 行内数学 $...$
    if (source[index] === '$' && source[index + 1] !== '$') {
      const match = /^\$([^$\n]+?)\$/.exec(rest)
      if (match) {
        flush()
        nodes.push({ type: 'mathInline', value: match[1] } satisfies MathInlineNode)
        index += match[0].length
        continue
      }
    }

    // 自动链接 <url>
    if (source[index] === '<') {
      const match = AUTOLINK_PATTERN.exec(rest)
      if (match) {
        flush()
        nodes.push({ type: 'autolink', url: match[1] } satisfies AutolinkNode)
        index += match[0].length
        continue
      }
    }

    // 图片 ![alt](url "title")
    if (source[index] === '!' && source[index + 1] === '[') {
      const parsed = parseLinkLike(rest, 1, true)
      if (parsed) {
        flush()
        nodes.push(parsed.node as ImageNode)
        index += parsed.length
        continue
      }
    }

    // 链接 [text](url "title") / 引用链接 [text][ref]
    if (source[index] === '[') {
      const parsed = parseLinkLike(rest, 0, false)
      if (parsed) {
        flush()
        nodes.push(parsed.node as LinkNode | LinkReferenceNode)
        index += parsed.length
        continue
      }
      const reference = /^\[([^\]]+)\]\[([^\]]*)\]/.exec(rest)
      if (reference) {
        flush()
        const label = reference[1]
        nodes.push({
          type: 'linkReference',
          label,
          identifier: (reference[2] || label).toLowerCase(),
          children: parseInline(label)
        } satisfies LinkReferenceNode)
        index += reference[0].length
        continue
      }
      // 脚注引用 [^label]
      const footnote = /^\[\^([^\]]+)\]/.exec(rest)
      if (footnote) {
        flush()
        nodes.push({
          type: 'footnoteReference',
          label: footnote[1],
          identifier: footnote[1].toLowerCase()
        } satisfies FootnoteReferenceNode)
        index += footnote[0].length
        continue
      }
    }

    // 删除线 ~~text~~
    if (source.startsWith('~~', index)) {
      const end = source.indexOf('~~', index + 2)
      if (end > index + 2) {
        flush()
        nodes.push({
          type: 'strikethrough',
          children: parseInline(source.slice(index + 2, end))
        } satisfies StrikethroughNode)
        index = end + 2
        continue
      }
    }

    // 上标 ^text^ / 下标 ~text~
    if (source[index] === '^' || source[index] === '~') {
      const marker = source[index]
      const end = source.indexOf(marker, index + 1)
      if (end > index + 1 && !/\s/.test(source.slice(index + 1, end))) {
        flush()
        const inner = source.slice(index + 1, end)
        nodes.push(
          marker === '^'
            ? ({ type: 'superscript', children: parseInline(inner) } satisfies SuperscriptNode)
            : ({ type: 'subscript', children: parseInline(inner) } satisfies SubscriptNode)
        )
        index = end + 1
        continue
      }
    }

    // 强强调 **text** / __text__
    if (source.startsWith('**', index) || source.startsWith('__', index)) {
      const marker = source.slice(index, index + 2)
      const end = findClosing(source, index + 2, marker)
      if (end > index + 2) {
        flush()
        nodes.push({
          type: 'strong',
          children: parseInline(source.slice(index + 2, end))
        } satisfies StrongNode)
        index = end + 2
        continue
      }
    }

    // 强调 *text* / _text_
    if (source[index] === '*' || source[index] === '_') {
      const marker = source[index]
      const end = findClosing(source, index + 1, marker)
      if (end > index + 1) {
        flush()
        nodes.push({
          type: 'emphasis',
          children: parseInline(source.slice(index + 1, end))
        } satisfies EmphasisNode)
        index = end + 1
        continue
      }
    }

    // 字面量自动链接（裸 URL）
    if (literalAutolink && (source[index] === 'h' || source[index] === 'w')) {
      const match = URL_PATTERN.exec(rest)
      if (match) {
        flush()
        nodes.push({
          type: 'literalAutolink',
          url: match[0]
        } satisfies LiteralAutolinkNode)
        index += match[0].length
        continue
      }
    }

    buffer += source[index]
    index += 1
  }

  flush()
  return nodes
}

/** 找到成对标记的结束位置。 */
function findClosing(source: string, from: number, marker: string): number {
  let index = from
  while (index < source.length) {
    if (source[index] === '\\') {
      index += 2
      continue
    }
    if (source.startsWith(marker, index)) {
      if (marker.length === 1 && /\s/.test(source[index - 1] ?? ' ')) {
        index += marker.length
        continue
      }
      return index
    }
    index += 1
  }
  return -1
}

/** 解析 `[text](url "title")` 形式的链接或图片。 */
function parseLinkLike(
  rest: string,
  offset: number,
  isImage: boolean
): { node: ImageNode | LinkNode; length: number } | null {
  const start = isImage ? 1 : 0
  const labelEnd = findMatchingBracket(rest, start)
  if (labelEnd < 0) return null
  if (rest[labelEnd + 1] !== '(') return null
  const urlEnd = findMatchingParen(rest, labelEnd + 1)
  if (urlEnd < 0) return null
  const label = rest.slice(start + 1, labelEnd)
  const target = rest.slice(labelEnd + 2, urlEnd).trim()
  const { url, title } = splitUrlTitle(target)
  const length = urlEnd + 1 + offset
  if (isImage) {
    return { node: { type: 'image', url, title, alt: label }, length }
  }
  return { node: { type: 'link', url, title, children: parseInline(label) }, length }
}

function findMatchingBracket(source: string, from: number): number {
  let depth = 0
  for (let index = from; index < source.length; index += 1) {
    const ch = source[index]
    if (ch === '\\') {
      index += 1
      continue
    }
    if (ch === '[') depth += 1
    else if (ch === ']') {
      depth -= 1
      if (depth === 0) return index
    }
  }
  return -1
}

function findMatchingParen(source: string, from: number): number {
  let depth = 0
  for (let index = from; index < source.length; index += 1) {
    const ch = source[index]
    if (ch === '\\') {
      index += 1
      continue
    }
    if (ch === '(') depth += 1
    else if (ch === ')') {
      depth -= 1
      if (depth === 0) return index
    }
  }
  return -1
}

function splitUrlTitle(target: string): { url: string; title: string | null } {
  const match = /^(<[^>]*>|\S+)(?:\s+["'(](.*)["')])?$/.exec(target)
  if (!match) return { url: target, title: null }
  const url = match[1].startsWith('<') ? match[1].slice(1, -1) : match[1]
  return { url, title: match[2] ?? null }
}
