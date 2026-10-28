// Genera imágenes de la tienda con Codex CLI (herramienta integrada image_gen, plan de ChatGPT, sin API key).
// Une el brief de marca + fotos de referencia + prompt base del espacio, y guarda el JPG final en src/assets/img.
//
// Uso:
//   node scripts/generate-images.mjs --key hero                 una clave (repetible)
//   node scripts/generate-images.mjs --missing                  todas las que aún no tienen archivo
//   node scripts/generate-images.mjs --key products/codo-pvc --ref C:/fotos/codo.jpg --force
//   node scripts/generate-images.mjs --key hero --dry-run       solo muestra el prompt y las referencias
// Opciones: --store <slug> (ferreteria-demo), --ref <archivo> (repetible), --force (reemplaza), --dry-run.
// Variables: CODEX_BIN (ruta a codex.exe), CODEX_HOME (por defecto ~/.codex).
import { spawn, execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { buildSlots, root } from './image-slots.mjs'

const IMAGE_EXT = /\.(png|jpe?g|webp)$/i
const TIMEOUT_MS = 10 * 60 * 1000

function parseArgs(argv) {
  const opts = { store: 'ferreteria-demo', keys: [], refs: [], missing: false, force: false, dryRun: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--store') opts.store = argv[++i]
    else if (a === '--key') opts.keys.push(argv[++i])
    else if (a === '--ref') opts.refs.push(resolve(argv[++i]))
    else if (a === '--missing') opts.missing = true
    else if (a === '--force') opts.force = true
    else if (a === '--dry-run') opts.dryRun = true
    else throw new Error(`Opción desconocida: ${a}`)
  }
  if (!opts.keys.length && !opts.missing) throw new Error('Indica --key <clave> o --missing')
  return opts
}

function listImages(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => IMAGE_EXT.test(f))
    .sort()
    .map((f) => join(dir, f))
}

function findCodex() {
  if (process.env.CODEX_BIN) return process.env.CODEX_BIN
  // La app Codex de Windows trae el CLI en %LOCALAPPDATA%\OpenAI\Codex\bin\<hash>\codex.exe; usar el más reciente.
  const base = join(process.env.LOCALAPPDATA ?? '', 'OpenAI', 'Codex', 'bin')
  const found = []
  const walk = (dir, depth) => {
    if (!existsSync(dir) || depth > 2) return
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p, depth + 1)
      else if (e.name.toLowerCase() === 'codex.exe') found.push({ p, t: statSync(p).mtimeMs })
    }
  }
  walk(base, 0)
  found.sort((a, b) => b.t - a.t)
  return found[0]?.p ?? 'codex'
}

function existingFile(slug, key) {
  const base = join(root, 'src/assets/img', slug, key)
  return ['avif', 'webp', 'jpg', 'jpeg', 'png'].map((ext) => `${base}.${ext}`).find((f) => existsSync(f))
}

function buildPrompt(slot, brief, styleRefs, productRef) {
  const attached = []
  if (styleRefs.length)
    attached.push(
      `- Imágenes 1 a ${styleRefs.length}: referencia de ESTILO (paleta, luz, encuadre, acabado). No copies sus objetos, textos ni marcas.`,
    )
  if (productRef)
    attached.push(
      `- Imagen ${styleRefs.length + 1}: foto real del PRODUCTO. Respeta su forma, color, materiales y proporciones; rehaz fondo e iluminación según el brief.`,
    )

  return `Genera exactamente UNA imagen con tu herramienta integrada image_gen (no uses la CLI ni OPENAI_API_KEY).
No ejecutes comandos ni crees o modifiques archivos: el script que te llama copia la imagen generada.

## Brief de marca
${brief.trim()}

${attached.length ? `## Imágenes adjuntas\n${attached.join('\n')}\n` : ''}
## Pedido
Clave: ${slot.key}
Formato final: ${slot.size} (${slot.ratio}). Compón para ese encuadre y deja margen: se recorta al centro.
${slot.prompt}

Cuando termines responde solo: LISTO`
}

function runCodex(codex, args, prompt) {
  return new Promise((ok, fail) => {
    const child = spawn(codex, args, { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    const timer = setTimeout(() => {
      child.kill()
      fail(new Error(`Codex no terminó en ${TIMEOUT_MS / 60000} min`))
    }, TIMEOUT_MS)
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    child.on('error', (e) => (clearTimeout(timer), fail(e)))
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) ok(out)
      else fail(new Error(`Codex salió con código ${code}\n${err.slice(-2000)}`))
    })
    child.stdin.end(prompt)
  })
}

function findGenerated(codexHome, jsonl, since) {
  const dir = join(codexHome, 'generated_images')
  const threadId = jsonl
    .split('\n')
    .map((l) => {
      try {
        return JSON.parse(l)
      } catch {
        return null
      }
    })
    .find((e) => e?.type === 'thread.started')?.thread_id
  // Primero la carpeta del hilo; si no existe, cualquier imagen creada después de lanzar Codex.
  const dirs = threadId && existsSync(join(dir, threadId)) ? [join(dir, threadId)] : existsSync(dir) ? readdirSync(dir).map((d) => join(dir, d)) : []
  const candidates = dirs
    .filter((d) => statSync(d).isDirectory())
    .flatMap((d) => listImages(d))
    .map((p) => ({ p, t: statSync(p).mtimeMs }))
    .filter((f) => f.t >= since)
    .sort((a, b) => b.t - a.t)
  return candidates[0]?.p
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const { slots } = buildSlots(opts.store)
  const brandDir = join(root, 'marca', opts.store)
  const briefFile = join(brandDir, 'BRIEF.md')
  if (!existsSync(briefFile)) throw new Error(`Falta el brief de marca: ${briefFile}`)
  const brief = readFileSync(briefFile, 'utf8')
  const styleRefs = [...listImages(join(brandDir, 'estilo')), ...opts.refs]

  const selected = opts.missing
    ? slots.filter((s) => !existingFile(opts.store, s.key))
    : opts.keys.map((k) => {
        const slot = slots.find((s) => s.key === k)
        if (!slot) throw new Error(`Clave desconocida: ${k}. Ver IMAGENES.md`)
        return slot
      })

  const codex = findCodex()
  const codexHome = process.env.CODEX_HOME ?? join(homedir(), '.codex')
  let done = 0
  let streak = 0
  const failed = []

  for (const slot of selected) {
    const dest = join(root, slot.file)
    const current = existingFile(opts.store, slot.key)
    if (current && !opts.force) {
      console.log(`- ${slot.key}: ya existe (${current}); usa --force para reemplazar`)
      continue
    }
    const productRef = listImages(dirname(join(brandDir, 'referencias', slot.key))).find((f) =>
      f.replace(IMAGE_EXT, '').endsWith(join('referencias', slot.key)),
    )
    const refs = [...styleRefs, ...(productRef ? [productRef] : [])]
    const prompt = buildPrompt(slot, brief, styleRefs, productRef)

    if (opts.dryRun) {
      console.log(`\n===== ${slot.key} → ${slot.file}\nReferencias: ${refs.join(', ') || '(ninguna)'}\n\n${prompt}`)
      continue
    }

    console.log(`- ${slot.key}: generando con Codex (${refs.length} referencia(s))…`)
    const started = Date.now()
    try {
      const args = ['exec', ...refs.flatMap((r) => ['-i', r]), '--json', '--skip-git-repo-check', '-s', 'read-only', '-C', root, '-']
      const jsonl = await runCodex(codex, args, prompt)
      const generated = findGenerated(codexHome, jsonl, started - 1000)
      if (!generated) throw new Error(`Codex terminó sin imagen nueva en ${join(codexHome, 'generated_images')}`)

      // Se guarda el PNG original para poder recortar de nuevo sin gastar cuota.
      const rawDir = join(brandDir, 'generadas')
      mkdirSync(rawDir, { recursive: true })
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
      const raw = join(rawDir, `${slot.key.replace(/\//g, '__')}-${stamp}.png`)
      copyFileSync(generated, raw)

      const [w, h] = slot.size.split('x').map(Number)
      const maxKB = slot.key === 'hero' ? 250 : 120
      const result = execFileSync(
        'powershell',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(root, 'scripts', 'to-jpg.ps1'), '-Src', raw, '-Dest', dest, '-Width', `${w}`, '-Height', `${h}`, '-MaxKB', `${maxKB}`],
        { encoding: 'utf8' },
      ).trim()
      console.log(`  ✓ ${slot.file} (${result}, ${Math.round((Date.now() - started) / 1000)} s); original: ${raw}`)
      done++
      streak = 0
    } catch (e) {
      // En lote se sigue con la siguiente; dos fallos seguidos suelen ser cuota agotada o sesión caída.
      console.log(`  ✗ ${slot.key}: ${e.message}`)
      failed.push(slot.key)
      if (++streak >= 2) {
        console.log('Dos fallos seguidos: se detiene el lote (¿cuota de Codex agotada?).')
        break
      }
    }
  }
  if (opts.dryRun) return
  console.log(`Listo: ${done} imagen(es).${failed.length ? ` Fallaron: ${failed.join(', ')}` : ''}`)
  if (failed.length) process.exitCode = 1
}

main().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
