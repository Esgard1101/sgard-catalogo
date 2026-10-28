import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@sgard/ui/glass.css'
import './bot.css'
import { BotSimulator } from './BotSimulator'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BotSimulator />
  </StrictMode>,
)
