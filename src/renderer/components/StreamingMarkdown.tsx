/** 流式 Markdown：边渲染边追加，末尾带光标。 */
import { useEffect, useRef } from 'react'
import { MarkdownRenderer } from './MarkdownRenderer'

export interface StreamingMarkdownProps {
  text: string
  done: boolean
  className?: string
}

export function StreamingMarkdown({ text, done, className }: StreamingMarkdownProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (el) el.scrollIntoView({ block: 'end' })
  }, [text])

  return (
    <div ref={ref} className={'cm-md' + (done ? '' : ' cm-md--stream') + (className ? ' ' + className : '')}>
      <MarkdownRenderer source={text} />
    </div>
  )
}

export default StreamingMarkdown
