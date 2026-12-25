# Catálogo con pedido por WhatsApp

Catálogo móvil con carrito que prepara el pedido para WhatsApp, un panel para que el negocio lo atienda y una API que registra y valida cada pedido. Proyecto propio de SGARD, hecho en React y TypeScript.

**Demo:** [ferretería](https://sgard-catalogo.vercel.app) · [regalos](https://sgard-catalogo.vercel.app/regalos) · [ropa](https://sgard-catalogo.vercel.app/ropa)

Todas las tiendas, productos y precios de las demos son ficticios.

## Partes

| Carpeta | Qué es |
|---|---|
| `core/` | Reglas compartidas: carrito, precios, entrega, estados del pedido y mensaje de WhatsApp |
| `web/` | Catálogo para el comprador (React + Vite) |
| `admin/` | Panel del negocio: pedidos en vivo, estados e indicadores del día |
| `orders/` | API de pedidos en Node; guarda en archivos JSON o en Supabase |
| `bot/` | Asistente de pedidos por WhatsApp, con reglas primero y un modelo de lenguaje opcional como respaldo |
| `ui/` | Estilos y efectos visuales compartidos |
| `supabase/` | Migraciones de la base, con acceso separado por tienda |

## Por dónde empezar a leer

- **Precios:** [`core/src/orders.ts`](core/src/orders.ts). El servidor vuelve a calcular cada pedido con el catálogo y no usa los precios que envía el navegador.
- **Registro de pedidos:** [`orders/src/service.ts`](orders/src/service.ts). Valida el canal, los datos de entrega y los cambios de estado, y guarda el historial.
- **Seguridad de la API:** [`orders/src/app.ts`](orders/src/app.ts). Las rutas públicas tienen límite por minuto y devuelven una respuesta mínima; leer o cambiar pedidos exige una cuenta de la tienda.
- **Pruebas de la API:** [`orders/src/app.test.ts`](orders/src/app.test.ts) y [`orders/src/service.test.ts`](orders/src/service.test.ts).
- **Motor del bot:** [`bot/DISENO_MOTOR.md`](bot/DISENO_MOTOR.md).

## Correr en local

```bash
npm install
npm run dev:web
```

El catálogo funciona solo. Para registrar pedidos y verlos en el panel, copia los archivos `.env.example` de `orders/` y `admin/`, completa los tokens, define `VITE_ORDERS_API_URL` en `web/.env.local` y ejecuta:

```bash
npm run dev:orders
npm run dev:admin
```

`npm test` corre las pruebas de todas las carpetas y `npm run build` compila el catálogo y el panel. La publicación con Vercel y Supabase está en [`DESPLIEGUE.md`](DESPLIEGUE.md).

## Decisiones de diseño

- **Una tienda es un archivo JSON** en `core/src/data/`. Otro rubro usa el mismo código: extras, dedicatorias, fecha de entrega, zonas de envío, agotados y guía de tallas se activan desde los datos.
- **El carrito guarda solo referencias** (producto, opciones y cantidad). Los precios salen siempre del catálogo vigente y los montos se manejan en céntimos.
- **La venta no depende de la API.** Si el registro del pedido falla o demora, el comprador igual puede enviarlo por WhatsApp.
- **El teléfono del comprador no se acepta desde el navegador.** Solo lo guarda un servicio de confianza, como el bot.
- **El bot funciona sin modelo de lenguaje.** Las reglas atienden primero y nunca inventan precios, stock ni descuentos.
- **Los efectos visuales se adaptan al equipo.** Si el celular no sostiene la animación, la interfaz baja a una versión ligera.

## Límites

- No cobra ni confirma pagos: la tienda confirma stock, pago y entrega.
- Los agotados se marcan a mano; no es un inventario en tiempo real.
- El bot todavía no pide extras, dedicatoria ni fecha de entrega.
- El límite de pedidos por minuto vive en la memoria de cada instancia: frena abusos simples, no ataques distribuidos.
