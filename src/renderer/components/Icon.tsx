/**
 * 自绘 SVG 图标占位（不使用任何品牌资源）。
 *
 * 统一 16×16 视口、`currentColor` 描边，按 `name` 映射到几何图形。
 */
import type { CSSProperties } from 'react'

export type IconName =
  | 'home'
  | 'library'
  | 'daily'
  | 'import'
  | 'model'
  | 'browser'
  | 'mcp'
  | 'interop'
  | 'account'
  | 'pro'
  | 'settings'
  | 'support'
  | 'search'
  | 'check'
  | 'close'
  | 'chevronDown'
  | 'chevronRight'
  | 'chevronLeft'
  | 'copy'
  | 'share'
  | 'reveal'
  | 'warning'
  | 'info'
  | 'error'
  | 'spinner'
  | 'plus'
  | 'trash'
  | 'refresh'
  | 'edit'
  | 'annotation'
  | 'eye'
  | 'file'
  | 'image'
  | 'video'
  | 'language'
  | 'moon'
  | 'sun'
  | 'brain'
  | 'reminder'
  | 'arrowRight'
  | 'arrowUp'
  | 'arrowDown'
  | 'menu'
  | 'quit'
  | 'external'
  | 'plusCircle'

const STROKE_PATHS: Record<IconName, string> = {
  home: 'M8 3.5 3.5 8v6.5h3.5v-4h2v4h3.5V8z',
  library: 'M3 3h4.5v13H3zM8.5 3h4.5v13H8.5zM14 3h2.5v13H14z',
  daily: 'M3 6h14v11H3zM3 9.5h14M7 3.5v3M12 3.5v3',
  import: 'M3 8h10l-3-3M13 8v7M3 8v7h12',
  model: 'M5 13.5 9.5 4.5h4l4.5 9h-14zM7.5 13.5v3M14 13.5v3',
  browser: 'M3.5 6.5a8.5 8.5 0 1 1 13 4.5',
  mcp: 'M8 3.5v9M3.5 8h9M5.5 5.5l5 5M10.5 5.5l-5 5',
  interop: 'M4 4h6v6H4zM14 14h-6v-6h6zM10 7h4M10 11h4',
  account: 'M8 4.5a3.2 3.2 0 1 1 0 6.4A3.2 3.2 0 0 1 8 4.5zM2.5 14a5.5 5.5 0 0 1 11 0',
  pro: 'M8 2.5 10.2 7l5 .6-3.7 3.3 1 5-4.5-2.4L3.5 15.9l1-5L2.8 7.6 5.8 7z',
  settings: 'M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 1.8v1.5M14.2 6.5l1 1.2M16.2 10.5h-1.5M14.2 14.5l-1-1.2M8 16.2v-1.5M3.8 14.5l-1-1.2M1.8 10.5h1.5M3.8 6.5l1-1.2',
  support: 'M4.5 12.5a3.5 3.5 0 0 1 6.5-3M11 12.5h2.5a1.5 1.5 0 0 1 0 3H11M11 15.5v2',
  search: 'M7.5 2.5a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM10.5 10.5 14 14',
  check: 'M4 8.5 6.8 11.5 12 5.5',
  close: 'M4 4l8 8M12 4l-8 8',
  chevronDown: 'M4 7l4 4 4-4',
  chevronRight: 'M7 4l4 4-4 4',
  chevronLeft: 'M11 4l-4 4 4 4',
  copy: 'M6 6h7v7H6zM4 4v9h2',
  share: 'M9 3.5v8M6 6.5l3-3 3 3M12 11.5 8 15.5M12 11.5l4 4',
  reveal: 'M3 11.5 11 3l4 4L7 15.5zM3.5 12 6.5 9',
  warning: 'M8 2.5 15 14.5H1zM8 6.5v4M8 12.5v.6',
  info: 'M8 6.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11zM8 7.5v4.5M8 12v.6',
  error: 'M8 2.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11zM6.2 6.2 10.8 10.8M10.8 6.2 6.2 10.8',
  spinner: 'M8 3a5 5 0 1 1-4.5 7.2',
  plus: 'M8 3.5v9M3.5 8h9',
  trash: 'M3.5 5h9M6 5V3.5h4V5M5 5l.6 9h5.8L11 5',
  refresh: 'M13 8a5 5 0 1 1-1.4-3.6M13 2.5V5.5h-3',
  edit: 'M4 14h3l7.5-7.5-3-3L4 11zM10.5 3.5l3 3',
  annotation: 'M2.5 3.5h9.5v9H2.5zM4.5 6.5h5.5M4.5 8.5h5.5M6.5 5v4',
  eye: 'M1.5 8a6.5 6.5 0 0 1 13 0 6.5 6.5 0 0 1-13 0zM8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  file: 'M4.5 2.5h6l3 3v8h-9zM10.5 2.5v3H13',
  image: 'M2.5 4h11v8H2.5zM2.5 12.5 6 9l3 3 2.5-2.5 3 3',
  video: 'M3 5.5h9v6H3zM12 8.5l4-2v6l-4-2',
  language: 'M3 6h8M5 4v2c0 3-1.5 5-4 6M9 6c0 2 2 3.5 4 4M11 10.5c0 1.4 1.4 2.4 3.5 2.6M12.5 13h3',
  moon: 'M12.5 9.5A5.5 5.5 0 0 1 6 4a5.5 5.5 0 1 0 6.5 5.5z',
  sun: 'M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1 1M12 12l1 1M13 3l-1 1M4 12l-1 1',
  brain: 'M8 3.5a2.2 2.2 0 0 0-2 1.4A2.4 2.4 0 0 0 4 8a2.4 2.4 0 0 0 .4 3A2.2 2.2 0 0 0 8 13a2.2 2.2 0 0 0 2-1.4A2.4 2.4 0 0 0 12 8a2.4 2.4 0 0 0-.4-3A2.2 2.2 0 0 0 8 3.5z',
  reminder: 'M8 2.5a5.5 5.5 0 0 0 0 11 5.5 5.5 0 0 0 0-11zM6.5 6.5l1.5 1.5 2.5-2.5',
  arrowRight: 'M3.5 8h10M10.5 4.5 13.5 8l-3 3.5',
  arrowUp: 'M8 12.5V3M4.5 6.5 8 3l3.5 3.5',
  arrowDown: 'M8 3.5v9.5M4.5 10.5 8 14l3.5-3.5',
  menu: 'M3 4.5h10M3 8h10M3 11.5h10',
  quit: 'M6 3.5H3v9h3M10 7h6M13 4.5 15.5 7 13 9.5',
  external: 'M8 3.5H4v9h4M10 4.5 13.5 8M14 3h4.5v4.5',
  plusCircle: 'M8 3.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM8 5.5v5M5.5 8h5'
}

export interface IconProps {
  name: IconName
  size?: number
  className?: string
  style?: CSSProperties
  spin?: boolean
}

export function Icon({ name, size = 16, className, style, spin }: IconProps): JSX.Element {
  const filled = name === 'home'
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`cm-icon${spin ? ' cm-icon--spin' : ''}${className ? ` ${className}` : ''}`}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      <path d={STROKE_PATHS[name] ?? STROKE_PATHS.info} fill={filled ? 'currentColor' : 'none'} />
    </svg>
  )
}

export default Icon
