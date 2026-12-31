/**
 * Markdown AST 节点类型。
 *
 * 节点名与原软件 i18n key 中的 AST 名称保持一致（atxHeading / codeFenced /
 * blockQuote / taskListCheck / tableRow / thematicBreak / mathFlow …），
 * 以便 renderer 侧的组件映射表可以一一对应。
 */

export type MarkdownNodeType =
  /** 文档根。 */
  | 'root'
  /** 段落。 */
  | 'paragraph'
  /** ATX 标题（`# 标题`）。 */
  | 'atxHeading'
  /** Setext 标题（`标题\n===`）。 */
  | 'setextHeading'
  /** 围栏代码块。 */
  | 'codeFenced'
  /** 缩进代码块。 */
  | 'codeIndented'
  /** 引用块。 */
  | 'blockQuote'
  /** 列表容器。 */
  | 'list'
  /** 列表项。 */
  | 'listItem'
  /** 任务列表复选框。 */
  | 'taskListCheck'
  /** 表格。 */
  | 'table'
  /** 表头行。 */
  | 'tableHead'
  /** 表体行。 */
  | 'tableRow'
  /** 表格分隔行。 */
  | 'tableSeparator'
  /** 表格单元格。 */
  | 'tableCell'
  /** 分隔线。 */
  | 'thematicBreak'
  /** 硬换行。 */
  | 'hardBreak'
  /** 软换行。 */
  | 'softBreak'
  /** 行内文本。 */
  | 'text'
  /** 强调（`*` / `_`）。 */
  | 'emphasis'
  /** 强强调。 */
  | 'strong'
  /** 删除线。 */
  | 'strikethrough'
  /** 上标。 */
  | 'superscript'
  /** 下标。 */
  | 'subscript'
  /** 行内代码。 */
  | 'codeInline'
  /** 链接。 */
  | 'link'
  /** 图片。 */
  | 'image'
  /** 自动链接（`<https://…>`）。 */
  | 'autolink'
  /** 字面量自动链接（裸 URL）。 */
  | 'literalAutolink'
  /** 行内数学（`$…$`）。 */
  | 'mathInline'
  /** 块级数学（`$$…$$`）。 */
  | 'mathFlow'
  /** 脚注引用。 */
  | 'footnoteReference'
  /** 脚注定义。 */
  | 'footnoteDefinition'
  /** HTML 块。 */
  | 'html'
  /** 引用标记（`[text][ref]`）。 */
  | 'linkReference'
  /** 未知节点。 */
  | 'unknown'

export interface MarkdownPosition {
  start: { line: number; column: number; offset: number }
  end: { line: number; column: number; offset: number }
}

export interface MarkdownNodeBase {
  type: MarkdownNodeType
  position?: MarkdownPosition
}

export interface RootNode extends MarkdownNodeBase {
  type: 'root'
  children: MarkdownNode[]
}

export interface ParagraphNode extends MarkdownNodeBase {
  type: 'paragraph'
  children: MarkdownInlineNode[]
}

export interface AtxHeadingNode extends MarkdownNodeBase {
  type: 'atxHeading'
  depth: 1 | 2 | 3 | 4 | 5 | 6
  children: MarkdownInlineNode[]
}

export interface SetextHeadingNode extends MarkdownNodeBase {
  type: 'setextHeading'
  depth: 1 | 2
  children: MarkdownInlineNode[]
}

export interface CodeFencedNode extends MarkdownNodeBase {
  type: 'codeFenced'
  lang: string | null
  meta: string | null
  value: string
}

export interface CodeIndentedNode extends MarkdownNodeBase {
  type: 'codeIndented'
  value: string
}

export interface BlockQuoteNode extends MarkdownNodeBase {
  type: 'blockQuote'
  children: MarkdownNode[]
}

export interface ListNode extends MarkdownNodeBase {
  type: 'list'
  ordered: boolean
  start: number | null
  spread: boolean
  children: ListItemNode[]
}

export interface ListItemNode extends MarkdownNodeBase {
  type: 'listItem'
  checked: boolean | null
  spread: boolean
  children: MarkdownNode[]
}

export interface TaskListCheckNode extends MarkdownNodeBase {
  type: 'taskListCheck'
  checked: boolean
}

export interface TableNode extends MarkdownNodeBase {
  type: 'table'
  align: Array<'left' | 'center' | 'right' | null>
  children: MarkdownNode[]
}

export interface TableRowNode extends MarkdownNodeBase {
  type: 'tableRow'
  header: boolean
  children: TableCellNode[]
}

export interface TableCellNode extends MarkdownNodeBase {
  type: 'tableCell'
  children: MarkdownInlineNode[]
}

export interface TableHeadNode extends MarkdownNodeBase {
  type: 'tableHead'
  children: TableRowNode[]
}

export interface TableSeparatorNode extends MarkdownNodeBase {
  type: 'tableSeparator'
  cells: string[]
}

export interface ThematicBreakNode extends MarkdownNodeBase {
  type: 'thematicBreak'
}

export interface HardBreakNode extends MarkdownNodeBase {
  type: 'hardBreak'
}

export interface SoftBreakNode extends MarkdownNodeBase {
  type: 'softBreak'
}

export interface TextNode extends MarkdownNodeBase {
  type: 'text'
  value: string
}

export interface EmphasisNode extends MarkdownNodeBase {
  type: 'emphasis'
  children: MarkdownInlineNode[]
}

export interface StrongNode extends MarkdownNodeBase {
  type: 'strong'
  children: MarkdownInlineNode[]
}

export interface StrikethroughNode extends MarkdownNodeBase {
  type: 'strikethrough'
  children: MarkdownInlineNode[]
}

export interface SuperscriptNode extends MarkdownNodeBase {
  type: 'superscript'
  children: MarkdownInlineNode[]
}

export interface SubscriptNode extends MarkdownNodeBase {
  type: 'subscript'
  children: MarkdownInlineNode[]
}

export interface CodeInlineNode extends MarkdownNodeBase {
  type: 'codeInline'
  value: string
}

export interface LinkNode extends MarkdownNodeBase {
  type: 'link'
  url: string
  title: string | null
  children: MarkdownInlineNode[]
}

export interface ImageNode extends MarkdownNodeBase {
  type: 'image'
  url: string
  title: string | null
  alt: string | null
}

export interface AutolinkNode extends MarkdownNodeBase {
  type: 'autolink'
  url: string
}

export interface LiteralAutolinkNode extends MarkdownNodeBase {
  type: 'literalAutolink'
  url: string
}

export interface MathInlineNode extends MarkdownNodeBase {
  type: 'mathInline'
  value: string
}

export interface MathFlowNode extends MarkdownNodeBase {
  type: 'mathFlow'
  value: string
}

export interface FootnoteReferenceNode extends MarkdownNodeBase {
  type: 'footnoteReference'
  label: string
  identifier: string
}

export interface FootnoteDefinitionNode extends MarkdownNodeBase {
  type: 'footnoteDefinition'
  label: string
  identifier: string
  children: MarkdownNode[]
}

export interface HtmlNode extends MarkdownNodeBase {
  type: 'html'
  value: string
}

export interface LinkReferenceNode extends MarkdownNodeBase {
  type: 'linkReference'
  label: string
  identifier: string
  children: MarkdownInlineNode[]
}

export interface UnknownNode extends MarkdownNodeBase {
  type: 'unknown'
  value: string
}

export type MarkdownInlineNode =
  | TextNode
  | EmphasisNode
  | StrongNode
  | StrikethroughNode
  | SuperscriptNode
  | SubscriptNode
  | CodeInlineNode
  | LinkNode
  | ImageNode
  | AutolinkNode
  | LiteralAutolinkNode
  | MathInlineNode
  | HardBreakNode
  | SoftBreakNode
  | FootnoteReferenceNode
  | HtmlNode
  | LinkReferenceNode
  | UnknownNode

export type MarkdownBlockNode =
  | RootNode
  | ParagraphNode
  | AtxHeadingNode
  | SetextHeadingNode
  | CodeFencedNode
  | CodeIndentedNode
  | BlockQuoteNode
  | ListNode
  | ListItemNode
  | TaskListCheckNode
  | TableNode
  | TableHeadNode
  | TableRowNode
  | TableSeparatorNode
  | ThematicBreakNode
  | MathFlowNode
  | FootnoteDefinitionNode
  | HtmlNode
  | UnknownNode

export type MarkdownNode = MarkdownBlockNode | MarkdownInlineNode
