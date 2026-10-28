# Catálogo con pedido por WhatsApp

Proyecto propio de SGARD. Fase 0: demo solo frontend con datos ficticios (Ferretería La Llave).

```
catalogo/
  web/   React + Vite + TypeScript — catálogo, carrito y mensaje a WhatsApp
  api/   (Fase 1, pendiente) Laravel API + panel del negocio
```

## Correr en local

```bash
cd web
npm install
cp .env.example .env.local   # poner tu número de prueba en VITE_WHATSAPP_NUMBER
npm run dev
```

- `npm test` — pruebas de carrito, totales y codificación del mensaje.
- `npm run build` — genera `web/dist` para publicar como sitio estático.

## Cómo está armado

- `src/lib/catalog.ts` — `getCatalog(slug)`: único punto de lectura. Hoy lee JSON; en Fase 1 llamará a la API.
- `src/data/stores/*.json` — una tienda por archivo. Otro rubro = otro JSON, mismo código.
- `src/lib/cart.ts` — el carrito guarda solo referencias (producto, opciones, cantidad) en `localStorage`; precios siempre del catálogo vigente. Montos en céntimos.
- `src/lib/whatsapp.ts` — arma el mensaje y el enlace `wa.me`.
- `?tienda=<slug>` en la URL elige la tienda.
- `src/lib/images.ts` — imágenes por convención en `src/assets/img/<tienda>/<clave>.webp`. Si falta el archivo se muestra un marcador; `npm run images:manifest` genera `web/IMAGENES.md` con rutas y prompts para el agente de imágenes.
- `src/lib/glass.ts` + `src/hooks/useGlass.ts` — estilo liquid glass adaptativo:
  - blur real (`backdrop-filter`) solo en capas fijas (cabecera, barra inferior, carrito, aviso); las tarjetas son translúcidas sobre un fondo ya difuminado, sin blur propio;
  - calidad `full`/`lite` según memoria, núcleos, ahorro de datos, transparencia reducida y soporte del navegador;
  - en `full` se miden los primeros cuadros y, si la mediana supera 22 ms (< 45 fps), baja a `lite`;
  - brillo especular que sigue al puntero o al dedo con un solo listener y una escritura por cuadro.

## Límites

El comprador envía el mensaje desde su WhatsApp. La tienda confirma stock, pago y entrega. No hay registro de pedidos, pagos ni stock en esta fase.
