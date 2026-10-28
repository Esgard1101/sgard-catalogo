import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@sgard/ui/glass.css'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
