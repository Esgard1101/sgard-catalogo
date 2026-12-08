import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

// Con Supabase configurado el panel entra con correo y contraseña; si no, con el token del microservicio.
// La clave publicable es pública por diseño: el acceso a pedidos lo controla RLS.
export const supabase = url && key ? createClient(url, key) : null
