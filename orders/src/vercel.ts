import type { IncomingMessage, ServerResponse } from 'node:http'
import { createHandler } from './backend'
import { loadConfig } from './config'

// Función de Vercel (Build Output API): una instancia reutiliza el mismo manejador entre peticiones.
// El "En vivo" del panel usa Supabase Realtime; la ruta /stream (SSE) no se usa aquí.
const { handler } = createHandler(loadConfig())

export default function vercelHandler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  return handler(req, res)
}
