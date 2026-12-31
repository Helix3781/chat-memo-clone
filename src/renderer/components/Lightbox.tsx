/** 图片灯箱。 */
import { OverlayPortal } from './OverlayPortal'

export interface LightboxProps {
  open: boolean
  src: string
  alt?: string
  onClose: () => void
}

export function Lightbox({ open, src, alt, onClose }: LightboxProps) {
  if (!open) return null
  return (
    <OverlayPortal onEscape={onClose}>
      <div className="cm-lightbox" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
        <img className="cm-lightbox__img" src={src} alt={alt ?? ''} />
      </div>
    </OverlayPortal>
  )
}

export default Lightbox
