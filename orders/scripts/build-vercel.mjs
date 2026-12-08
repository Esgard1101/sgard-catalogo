// Empaqueta el microservicio como una sola función de Vercel (Build Output API v3).
// En Vercel: Root Directory = catalogo/orders, Build Command = npm run build:vercel, Framework = Other.
import { build } from 'esbuild'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const output = join(root, '.vercel', 'output')
const fn = join(output, 'functions', 'api.func')

await rm(output, { recursive: true, force: true })
await mkdir(fn, { recursive: true })

await build({
  entryPoints: [join(root, 'src', 'vercel.ts')],
  outfile: join(fn, 'index.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  // Dependencias CommonJS dentro de un bundle ESM necesitan require().
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: 'info',
})

await writeFile(
  join(fn, '.vc-config.json'),
  JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false }, null, 2),
)
await writeFile(
  join(output, 'config.json'),
  JSON.stringify({ version: 3, routes: [{ src: '/(.*)', dest: '/api' }] }, null, 2),
)
console.log('[build] .vercel/output listo')
