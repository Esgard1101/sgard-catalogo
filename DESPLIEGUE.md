# Despliegue: Vercel + Supabase

Sin Supabase todo sigue funcionando en local con archivos JSON y `ADMIN_TOKEN`. Con Supabase:

| Pieza | Dónde | Qué cambia |
|---|---|---|
| Pedidos, correlativos, interesados PRO | Supabase Postgres | `supabase/migrations/20261028000000_sgard_init.sql` |
| API de pedidos (`catalogo/orders`) | Vercel, una función | Usa la clave secreta; valida precios y estados |
| Login del panel | Supabase Auth | Correo + contraseña; cada cuenta ligada a su tienda en `store_members` |
| "En vivo" del panel | Supabase Realtime | Reemplaza el SSE; RLS hace que cada tienda vea solo sus pedidos |
| Panel (`catalogo/admin`) y catálogo (`catalogo/web`) | Vercel, sitios estáticos | Solo variables de entorno |

## 1. Supabase

1. Crear el proyecto `sgard` en South America (São Paulo), plan Free.
2. Aplicar la migración: pedir a Claude que la aplique por MCP, o pegarla en **SQL Editor**.
3. **Authentication → Sign In / Providers**: desactivar "Allow new users to sign up". Las cuentas las crea SGARD.
4. **Authentication → Users → Add user**: correo + contraseña, con "Auto Confirm User". Después, en SQL Editor:

   ```sql
   insert into public.store_members (store_slug, user_id)
   select 'ferreteria-demo', id from auth.users where email = 'CORREO_DE_LA_CUENTA';
   ```

   Para una tienda nueva, insertar primero su fila en `public.stores (slug, name)`.
5. **Project Settings → API Keys**: copiar la clave publicable (`sb_publishable_…`) para el panel y la secreta (`sb_secret_…`) para la API. La secreta nunca va en el navegador ni en el repositorio.

## 2. Probar en local contra Supabase

`orders/.env`:

```
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...
```

`admin/.env.local`: agregar `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`. Quitar `VITE_ADMIN_TOKEN`.

```bash
npm run seed -w @sgard/orders -- --reset
```

Reiniciar `orders` y el panel. El log de `orders` debe decir `datos: supabase`.

## 3. Vercel (3 proyectos del mismo repositorio)

Requiere el código en GitHub o usar la CLI (`npx vercel` desde cada carpeta).

| Proyecto | Root Directory | Build | Variables |
|---|---|---|---|
| `sgard-api` | `catalogo/orders` | Framework **Other**, Build Command `npm run build:vercel` | `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SERVICE_TOKEN`, `OWNER_TOKEN`, `CORS_ORIGINS=https://<panel>,https://<catalogo>`, `TRUST_PROXY=true`, `ALLOW_SIMULATOR=true` (solo demo) |
| `sgard-panel` | `catalogo/admin` | Vite (detectado) | `VITE_ORDERS_API_URL=https://<api>`, `VITE_STORE_SLUG`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SALES_WHATSAPP`, `VITE_SALES_PHONE` |
| `sgard-catalogo` | `catalogo/web` | Vite (detectado) | `VITE_ORDERS_API_URL=https://<api>`, `VITE_WHATSAPP_NUMBER` |

**Rutas del catálogo:** cada tienda se abre en `/<path>` (campo `path` del JSON: `/regalos`, `/ferreteria`), en `/<slug>` o con `?tienda=<slug>`; `/` abre la tienda por defecto. `web/vercel.json` reescribe esas rutas a `index.html` (Vercel sirve primero los archivos que existen, como `bot.html` y `/assets/`); sin ese archivo Vercel respondería 404 en `/regalos`.

`npm run build:vercel` genera `.vercel/output` (Build Output API v3): una función Node 22 que atiende todas las rutas. Probado en local con Node; el despliegue real en Vercel aún no está verificado.

## Límites conocidos

- **Vercel Hobby es solo para uso no comercial.** Con clientes que pagan: Pro (≈US$20/mes por asiento; verificar precio actual).
- **Supabase Free pausa el proyecto tras ~7 días sin actividad** y no incluye respaldos. Para un cliente que paga: Pro (≈US$25/mes; verificar).
- El límite de pedidos por minuto vive en la memoria de cada instancia de la función: frena abusos simples, no ataques distribuidos.
- El bot de WhatsApp (`catalogo/bot`) no se migró. Necesita su propio servidor y `ORDERS_API_URL` apuntando a la API publicada.
