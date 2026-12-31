import { createRoot } from 'react-dom/client'
import './styles/global.css'
import './styles/components.css'
import { TrayApp } from './components/TrayApp'

const container = document.getElementById('tray-root')
if (container) {
  const root = createRoot(container)
  root.render(<TrayApp onOpenConversation={() => undefined} />)
}

export {}
