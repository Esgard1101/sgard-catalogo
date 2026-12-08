# Marca por tienda (insumos para generar imágenes)

Una carpeta por tienda (`<slug>` igual al JSON en `core/src/data`):

```
marca/<slug>/
  BRIEF.md                 paleta, luz, encuadre, prohibiciones (obligatorio)
  prompts.json             textos del rubro para portada, promo, íconos y fondo (opcional; sin él se usan los de ferretería)
  estilo/*.jpg|png         referencias de estilo que se adjuntan a TODAS las imágenes (opcional, 1–3 bastan)
  referencias/<clave>.jpg  foto real de un producto, ej. referencias/products/codo-pvc.jpg (opcional)
  generadas/               PNG originales que devuelve Codex (se guardan para recortar otra vez sin gastar cuota)
```

Generar: `node scripts/generate-images.mjs --key <clave>` (claves en `IMAGENES.md`). Usa Codex CLI con el plan de ChatGPT del usuario; consume la cuota de Codex (límite de 5 h y semanal).

Reglas: en la demo solo usar materiales ficticios o propios. Con clientes, usar solo fotos que el negocio entregó para ese fin; no usar fotos de otros catálogos ni marcas sin permiso.
