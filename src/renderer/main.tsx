import { createRoot } from 'react-dom/client'
import './styles/global.css'
import './styles/components.css'
import App from './App'

const container = document.getElementById('root')
if (container) {
  const root = createRoot(container)
  root.render(<App />)
}

export {}
