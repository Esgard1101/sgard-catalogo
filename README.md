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
- La URL elige la tienda: ruta corta `/<path>` (campo `path` del JSON), `/<slug>` o `?tienda=<slug>`. Demos: `/ferreteria` (`ferreteria-demo`, por defecto en `/`), `/regalos` (`regalos-demo`, florería y regalos) y `/ropa` (`ropa-demo`, boutique). En Vercel lo resuelve el rewrite de `web/vercel.json`.
- Variantes por rubro: mismo código, otro JSON. Lo que cambia se activa en el JSON (spec en `../17_RUBROS_CATALOGO.md`):
  - `optionGroups[].min/max`: grupos opcionales y de selección múltiple (extras). En el carrito se guardan como ids separados por coma.
  - `products[].customFields`: texto del comprador (dedicatoria, texto de la cinta); `required` lo vuelve obligatorio.
  - `products[].leadHours` y `settings.scheduling`: fecha y franja de entrega con anticipación mínima, fechas bloqueadas y días cerrados (hora de Perú).
  - `settings.deliveryZones`: costo de envío por zona (`fee: null` = a coordinar). El mensaje separa productos, envío y total.
  - `options[].available: false` y `products[].soldOut` (`[{ "talla": "xl", "color": "vino" }]`): agotados marcados a mano. No es stock en tiempo real.
  - `sizeGuides` + `categories[].sizeGuide` (o `products[].sizeGuide`): guía de tallas plegable en la ficha.
  - `products[].images`: fotos extra para el carrusel de la ficha (la principal sigue en `image`).
  - `settings.gifting.recipient`: nombre y celular de quien recibe.
  - `theme.accent/accentDark`, `landing.heroIcon`, `landing.searchPlaceholder`, `promo.icon`.
- `src/lib/checkout.ts` (en `core`): fechas disponibles, zonas, totales y validación de esos ajustes. El bot todavía no pide extras, dedicatoria ni fecha: en una tienda de regalos la fecha se coordina en el chat.
- `src/lib/images.ts` — imágenes por convención en `src/assets/img/<tienda>/<clave>.webp`. Si falta el archivo se muestra un marcador; `npm run images:manifest` genera `web/IMAGENES.md` con rutas y prompts para el agente de imágenes.
- `src/lib/glass.ts` + `src/hooks/useGlass.ts` — estilo liquid glass adaptativo:
  - blur real (`backdrop-filter`) solo en capas fijas (cabecera, barra inferior, carrito, aviso); las tarjetas son translúcidas sobre un fondo ya difuminado, sin blur propio;
  - calidad `full`/`lite` según memoria, núcleos, ahorro de datos, transparencia reducida y soporte del navegador;
  - en `full` se miden los primeros cuadros y, si la mediana supera 22 ms (< 45 fps), baja a `lite`;
  - brillo especular que sigue al puntero o al dedo con un solo listener y una escritura por cuadro.

## Límites

El comprador envía el mensaje desde su WhatsApp. La tienda confirma stock, pago y entrega. No hay registro de pedidos, pagos ni stock en esta fase.
