# Diseño del motor conversacional

Asistente de pedidos por WhatsApp de un negocio. Contrato en [`src/types.ts`](src/types.ts); implementación en `src/engine/`.

## Restricciones

- **Puro e isomórfico:** corre en Node (webhook) y en el navegador (simulador). Sin `node:*`, sin DOM, sin red, sin `Date.now()` ni `Math.random()`: todo llega por `deps`.
- **Funciona sin LLM.** Reglas primero. `deps.understander` y `deps.answerer` (Claude) solo entran cuando las reglas no entienden.
- **Mismos precios que el catálogo:** usar `addItem`, `resolveLines`, `cartTotal`, `formatPEN` y `storeInfo` de `@sgard/core`. El motor nunca inventa precios, stock, plazos ni descuentos.
- **Límites de WhatsApp:** todo mensaje respeta `WA_LIMITS` (recortar con “…”). Máximo 3 botones; listas de hasta 10 filas.

## Interfaz

```ts
newSession(chatId, storeSlug, now): Session
handleMessage(store, session | null, msg, deps): Promise<EngineResult>  // { session, replies, effects, trace }
```

- **Idempotencia:** si `msg.messageId` ya está en `session.lastMessageIds` (guardar los últimos 20) → sin respuestas.
- **Derivación activa** (`handoffUntil > now`) → sin respuestas, salvo que el cliente escriba “bot” o “menú”, que la reanuda.
- **Sesión inactiva** más de 24 h → `step` vuelve a inicio; el carrito se conserva hasta 48 h.
- **`trace`:** líneas legibles para el simulador, p. ej. `intención: search (reglas, 0.9)`, `candidatos: llave-paso 6.1 · llave-stilson 5.8 · llave-francesa 5.8`, `pregunta: uso (ganancia 0.92 bits)`.

## Comprensión por reglas

1. **Normalizar:** minúsculas, sin tildes, sin signos. Números en palabras → dígitos (uno…veinte, treinta, cuarenta, cincuenta, cien; “un par” = 2, “media docena” = 6, “una docena” = 12). Medidas: “media”, “1/2”, “½” → `1/2"`; “tres cuartos”, “3/4” → `3/4"`; “una pulgada”, “1 pulgada”, `1"` → `1"`; “2 pulgadas” → `2"`.
2. **Intenciones por palabras clave**, en este orden:
   - `human`: asesor, persona, humano, “hablar con alguien”.
   - `cancel`: cancelar.
   - `menu`: menú, inicio, opciones, ayuda.
   - `view_cart`: “ver pedido”, “mi pedido”, carrito.
   - `checkout`: finalizar, confirmar, “eso es todo”, “enviar pedido”, terminar.
   - `clear_cart`: vaciar.
   - `remove_item`: “quitar X”, “eliminar X”, “sacar X”.
   - `info_hours`: horario, hora, abren, cierran, atienden.
   - `info_location`: dónde, ubicación, dirección, ubicados, local.
   - `info_delivery`: delivery, envío, despacho, reparto, “llevan”.
   - `info_payment`: pago, pagar, yape, plin, tarjeta, transferencia, efectivo.
   - `faq`: coincide con las `keywords` de `settings.faq`.
   - `search`: los tokens coinciden con el índice de productos.
   - `greeting` / `thanks`: solo si no hay nada más. Si llega “hola, ¿tienen tubos?”, se atiende la pregunta.
3. **Respaldo con LLM:** si queda `unknown`, o la búsqueda no da candidatos, y existe `deps.understander` → usarlo si `confidence ≥ 0.6`. Si aún no se entiende y existe `deps.answerer` → respuesta libre con los datos de la tienda. Si nada sirve → mensaje corto + menú.

## Búsqueda de productos (RAG por campos semánticos)

- **Documento por producto** con campos ponderados: nombre ×3, `tags` ×2, valores de `facets` ×2, nombre de categoría ×1.5, descripción ×1, nombres de opciones ×1.
- **Ranking:** BM25 (k1 = 1.2, b = 0.75) sobre tokens normalizados.
  - Plural simple: quitar `-es`/`-s` final en tokens de 4 letras o más.
  - Stopwords: de, la, el, los, las, para, un, una, quiero, necesito, tienen, tienes, hay, me, por, favor, busco, venden, algun, alguna.
- **Errores de tipeo:** un token de 4+ letras sin coincidencia exacta se compara con el vocabulario usando Damerau-Levenshtein ≤ 1 (≤ 2 si tiene 8+ letras), con peso 0.7. Ejemplo: “cemeto” → cemento.
- **Candidatos:** puntaje ≥ 35 % del mejor y mayor que un mínimo.
- **Pre-llenado desde el mismo texto:**
  - cantidad;
  - valores de opciones (`1/2"`, “rojo”, “12 awg”), que se guardan para el paso de variantes;
  - valores de facetas (“agua”, “metal”), que filtran candidatos.

  Ejemplo: “quiero 3 tubos de media para agua” → tubo PVC agua, medida 1/2", cantidad 3, sin preguntas.

## Desambiguación

| Candidatos | Acción |
| --- | --- |
| 0 | “No encontré «x».” + lista de categorías |
| 1, o el primero ≥ 2× el segundo | Producto directo |
| 2–3 | **Elección por imagen:** hasta 3 `image` (caption `1️⃣ Nombre — S/ precio`) y luego `buttons` con los nombres: “¿Cuál de estos es?”. Acepta también “1”, “2”, “3” o el nombre escrito |
| Más de 3 | **Pregunta con mayor ganancia de información** |

**Ganancia de información:**
- Para cada faceta presente en 2 o más candidatos y aún no preguntada: `H(C) − Σ P(v)·H(C|v)`, con `P` proporcional al puntaje. Los candidatos sin esa faceta forman el grupo “otro”.
- Se elige la de mayor ganancia, si es ≥ 0.5 bits.
- Hasta 3 valores → botones; hasta 10 → lista.
- Texto de la pregunta: `store.bot.facetQuestions[faceta]`, o “¿Cuál de estos buscas?”.
- Si ninguna faceta sirve, o ya se hicieron 2 preguntas → los 3 mejores por imagen.

## Variantes, cantidad y carrito

- **Variantes:** por cada `optionGroup` sin valor pre-llenado, hasta 3 opciones → botones; hasta 10 → lista. Se muestra la diferencia de precio.
- **Cantidad:** si no vino en el texto → “¿Cuántas {unidad} necesitas?”, con botones `1` `2` `3` y texto libre (“5”, “cinco”, “un par”).
- **Al agregar:** “✅ Agregué 3 × Tubo PVC agua 5 m (Medida: 1/2") — S/ 23.70”, con botones [Agregar otro] [Ver pedido] [Finalizar].
- **Ver pedido:** líneas numeradas, total referencial y botones [Finalizar] [Agregar otro] [Vaciar].
- **Quitar:** “quitar 2” (número de línea) o por nombre.
- **Explorar:** “Ver productos” → lista de categorías → lista de productos de la categoría (si son más de 9, fila “Ver más”) → producto.

## Cierre del pedido

1. **Nombre:** si hay `msg.profileName` → botones [A nombre de X] [Otro nombre]; si no, se pregunta.
2. **Entrega:** [Recojo en tienda] [Delivery].
3. **Dirección**, solo si es delivery: texto o mensaje de ubicación.
4. **Resumen** con total referencial + [Confirmar] [Editar] [Cancelar].
5. **Confirmar** → `await deps.createOrder({ storeSlug, lines, checkout })` → “📦 Pedido {number} enviado a la tienda. Te confirmarán stock, pago y entrega por este chat.”
   - Efecto `order_created` con `summary`, y el carrito se vacía.
   - Si `createOrder` falla → disculpa + efecto `handoff_requested`.

Nunca afirmar que hay stock, que el pago fue recibido ni un plazo de entrega.

## Información del negocio

- **Fuente:** `storeInfo(store)` de `@sgard/core` (horario, dirección, delivery, pagos, FAQ).
- **Ubicación:** si hay `location` → mensaje `location`; si no, texto con la dirección y `mapsUrl` si existe.
- **Catálogo web:** cuando sirva, ofrecer `deps.catalogUrl` como `link`.

## Derivar a una persona

`human` →
- `handoffUntil = now + (store.bot.handoffHours ?? 2) h`;
- efecto `handoff_requested`;
- respuesta: “Te comunico con una persona del equipo. Te responderán por este chat.”

## Estilo

- Español de Perú, tuteo, frases cortas.
- Como máximo un emoji por mensaje (salvo listas numeradas).
- Negritas con `*asteriscos*` de WhatsApp.
- Ids de opciones con prefijos: `menu:`, `cat:`, `prod:`, `opt:`, `facet:`, `qty:`, `cart:`, `co:`.
- Mensaje no soportado (audio, sticker) → “Por ahora solo leo texto. ¿Me lo escribes?”

## Pruebas mínimas (vitest, tienda `ferreteria-demo`)

1. “hola” → saludo + menú con botones.
2. “¿tienen llave?” → 3 candidatos (llave de paso, stilson, francesa) → 3 imágenes + botones; elegir uno → producto.
3. “pvc” → más de 3 candidatos → pregunta por faceta (uso) con botones; responder “agua” → avanza.
4. “quiero 3 tubos de media para agua” → agrega 3 × tubo PVC agua 1/2" sin preguntas.
5. Tipeo: “cemeto” → cemento.
6. “¿a qué hora abren?” → horario. “¿dónde están?” → dirección. “¿hacen factura?” → FAQ.
7. Flujo completo: agregar → finalizar → nombre → delivery → dirección → confirmar. Se llama `createOrder` con el borrador correcto, sale el efecto `order_created` y el carrito queda vacío.
8. Idempotencia (mismo `messageId`) y derivación a humano (no responde mientras dure).
9. Ningún mensaje viola `WA_LIMITS` en todos los flujos anteriores.
10. Audio → pide escribir.
