/**
 * Markdown 渲染器。
 *
 * 复用主进程的 AST 解析器（@markdown，纯 TS 无 IO 依赖），把节点映射成
 * React 元素。所有节点类型走同一套映射，避免漏渲染。
 */
import { useMemo, type ReactNode } from 'react'
import { parseMarkdown, type MarkdownNode, type RootNode, type TableCellNode } from '@markdown/index'
import { CopyButton } from './CopyButton'

export interface MarkdownRendererProps {
  source: string
  className?: string
}

function renderInline(node: MarkdownNode, key: string): ReactNode {
  const any = node as unknown as Record<string, unknown>
  const children = any.children as MarkdownNode[] | undefined
  switch ((node as unknown as { type: string }).type) {
    case 'text':
      return <span key={key}>{String(any.value ?? '')}</span>
    case 'strong':
      return <strong key={key}>{(children ?? []).map((child, i) => renderInline(child, i + 'c'))}</strong>
    case 'emphasis':
      return <em key={key}>{(children ?? []).map((child, i) => renderInline(child, i + 'c'))}</em>
    case 'strikethrough':
      return <del key={key}>{(children ?? []).map((child, i) => renderInline(child, i + 'c'))}</del>
    case 'codeInline':
      return <code key={key}>{String(any.value ?? '')}</code>
    case 'link':
      return (
        <a key={key} href={String(any.url ?? '#')} target="_blank" rel="noreferrer">
          {(children ?? []).map((child, i) => renderInline(child, i + 'c'))}
        </a>
      )
    case 'image':
      return <img key={key} src={String(any.url ?? '')} alt={String(any.alt ?? '')} />
    case 'autolink':
    case 'literalAutolink':
      return (
        <a key={key} href={String(any.url ?? '#')} target="_blank" rel="noreferrer">
          {String(any.url ?? '')}
        </a>
      )
    case 'mathInline':
      return <span key={key} className="cm-mono">{String(any.value ?? '')}</span>
    case 'hardBreak':
    case 'softBreak':
      return <br key={key} />
    case 'html':
      return <span key={key} dangerouslySetInnerHTML={{ __html: String(any.value ?? '') }} />
    default:
      return <span key={key}>{String(any.value ?? '')}</span>
  }
}

function renderBlock(node: MarkdownNode, key: string): ReactNode {
  const any = node as unknown as Record<string, unknown>
  const children = any.children as MarkdownNode[] | undefined
  const value = any.value as string | undefined

  switch ((node as unknown as { type: string }).type) {
    case 'root':
      return <div key={key}>{(children ?? []).map((child, i) => renderBlock(child, String(i)))}</div>
    case 'paragraph':
      return <p key={key}>{(children ?? []).map((child, i) => renderInline(child, String(i)))}</p>
    case 'atxHeading':
    case 'setextHeading': {
      const Tag = ('h' + Number(any.depth)) as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'
      return <Tag key={key}>{(children ?? []).map((child, i) => renderInline(child, String(i)))}</Tag>
    }
    case 'codeFenced':
      return (
        <pre key={key}>
          <code>{String(value ?? '')}</code>
          <span style={{ float: 'right', marginTop: 6 }}>
            <CopyButton text={String(value ?? '')} />
          </span>
        </pre>
      )
    case 'codeIndented':
      return <pre key={key}><code>{String(value ?? '')}</code></pre>
    case 'blockQuote':
      return <blockquote key={key}>{(children ?? []).map((child, i) => renderBlock(child, String(i)))}</blockquote>
    case 'list':
      return (
        <ul key={key}>
          {(children ?? []).map((child, i) => renderBlock(child, String(i)))}
        </ul>
      )
    case 'listItem':
      return <li key={key}>{(children ?? []).map((child, i) => renderBlock(child, String(i)))}</li>
    case 'taskListCheck':
      return <span key={key}>[{any.checked ? 'x' : ' '}]</span>
    case 'table':
      return (
        <table key={key}>
          <tbody>{(children ?? []).map((child, i) => renderBlock(child, String(i)))}</tbody>
        </table>
      )
    case 'tableHead':
      return <thead key={key}>{(children ?? []).map((child, i) => renderBlock(child, String(i)))}</thead>
    case 'tableRow': {
      const cells = (any.children as MarkdownNode[]) ?? []
      return (
        <tr key={key}>
          {cells.map((cell, i) => (
            <th key={i} style={{ textAlign: 'left' }}>
              {((cell as unknown as TableCellNode).children ?? []).map((child, j) => renderInline(child, String(j)))}
            </th>
          ))}
        </tr>
      )
    }
    case 'tableSeparator':
      return null
    case 'tableCell':
      return <td key={key}>{(children ?? []).map((child, i) => renderInline(child, String(i)))}</td>
    case 'thematicBreak':
      return <hr key={key} />
    case 'mathFlow':
      return <pre key={key} className="cm-mono">{String(value ?? '')}</pre>
    case 'footnoteDefinition':
      return (
        <div key={key} style={{ fontSize: 12, color: 'var(--cm-text-muted)' }}>
          {(children ?? []).map((child, i) => renderBlock(child, String(i)))}
        </div>
      )
    case 'html':
      return <div key={key} dangerouslySetInnerHTML={{ __html: String(value ?? '') }} />
    default:
      return <span key={key}>{String(value ?? '')}</span>
  }
}

export function MarkdownRenderer({ source, className }: MarkdownRendererProps) {
  const ast: RootNode = useMemo(() => parseMarkdown(source ?? ''), [source])
  return (
    <div className={'cm-md' + (className ? ' ' + className : '')}>
      {(ast.children ?? []).map((child, index) => renderBlock(child, String(index)))}
    </div>
  )
}

export default MarkdownRenderer
