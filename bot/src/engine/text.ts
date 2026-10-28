// Normalización de texto (español de Perú) para intención, búsqueda y cantidades.

export function fold(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

const SIMPLE_NUMBERS: Record<string, number> = {
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiun: 21,
  veintiuno: 21,
  veintiuna: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
  cien: 100,
}

const TENS: Record<string, number> = {
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
}

const UNIT_WORDS: Record<string, number> = {
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
}

const TENS_RE = new RegExp(
  `\\b(${Object.keys(TENS).join('|')})(?:\\s+y\\s+(${Object.keys(UNIT_WORDS).join('|')}))?\\b`,
  'g',
)
const SIMPLE_RE = new RegExp(`\\b(${Object.keys(SIMPLE_NUMBERS).join('|')})\\b`, 'g')

// Texto plegado con números en dígitos y medidas canónicas: 1/2in, 3/4in, 2in, 14awg.
// "un/una/uno" no se convierten (son artículos); solo cuentan dentro de "treinta y un", etc.
export function normalize(text: string): string {
  let s = fold(
    text
      .replace(/[“”″]/g, '"')
      .replace(/½/g, ' 1/2 ')
      .replace(/¼/g, ' 1/4 ')
      .replace(/¾/g, ' 3/4 '),
  )
  s = s.replace(/(\d+)[.,](\d+)/g, '$1d$2') // 42.5 → 42d5: decimales no son cantidades
  s = s.replace(/\bmedia\s+docena\b/g, ' 6 ')
  s = s.replace(TENS_RE, (_m, t: string, u: string | undefined) => ` ${TENS[t] + (u ? UNIT_WORDS[u] : 0)} `)
  s = s.replace(SIMPLE_RE, (w: string) => ` ${SIMPLE_NUMBERS[w]} `)
  s = s.replace(/\b(\d+)\s+docenas?\b/g, (_m, n: string) => ` ${Number(n) * 12} `)
  s = s.replace(/\b(?:(?:una|un)\s+)?docena\b/g, ' 12 ')
  s = s.replace(/\bun\s+par(?:\s+de)?\b/g, ' 2 ')
  // Pulgadas: primero fracciones escritas (1/2"), luego en palabras, para no reprocesar 1/2in.
  s = s.replace(/\b(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*(?:"|''|pulgadas?\b|pulg\b))?/g, ' $1/$2in ')
  s = s.replace(/\b3\s+cuartos?(?:\s+de\s+pulgada)?\b/g, ' 3/4in ')
  s = s.replace(/\b(?:un|1)\s+cuarto(?:\s+de\s+pulgada)?\b/g, ' 1/4in ')
  s = s.replace(/\b3\s+octavos?(?:\s+de\s+pulgada)?\b/g, ' 3/8in ')
  s = s.replace(/\bmedia(?:\s+pulgada)?\b/g, ' 1/2in ')
  s = s.replace(/\b(?:una|un)\s+pulgada\b/g, ' 1in ')
  s = s.replace(/\b(\d{1,2})\s*(?:"|''|pulgadas?\b|pulg\b)/g, ' $1in ')
  // Calibre de cable
  s = s.replace(/\b(\d{1,2})\s*awg\b/g, ' $1awg ').replace(/\b(?:awg|calibre)\s*(\d{1,2})\b/g, ' $1awg ')
  return s.replace(/["']/g, ' ').replace(/\s+/g, ' ').trim()
}

export function tokens(normalized: string): string[] {
  return normalized.split(/[^a-z0-9/]+/).filter((t) => t !== '' && t !== '/')
}

// Palabras sin valor para buscar productos (ya plegadas).
export const STOPWORDS = new Set(
  (
    'de del la el los las lo le les para pa por un una uno unos unas al a en con sin y o u e es son si no ' +
    'me mi mis te tu tus se su sus que q quiero quisiera queria quiere quisieramos necesito necesita ' +
    'necesitaba necesitamos tienen tienes tiene tengo tendran tendra tendras hay habra favor porfa porfavor ' +
    'pls please busco buscando buscaba venden vende vendes algun alguno alguna algunos algunas algo cuanto ' +
    'cuanta cuantos cuantas cuesta cuestan precio precios vale valen sale salen dame deme damelo dale ' +
    'mandame enviame agrega agregar agregame anade anadir pon ponme poner comprar compro pedir pido pedido ' +
    'hacer ese esa eso esos esas este esta esto estos estas tipo tambien mas muy ok okey hola buenas buenos ' +
    'dias tardes noches gracias como cual cuales ver podrian puede pueden todo toda todos todas nada listo ' +
    'bien poco cosa cosas solo mismo misma otro otra otros ya aqui ahi entonces pero igual seria tal vez ' +
    'ahora hoy manana gusto'
  ).split(' '),
)

// Plegado fonético del yeísmo y seseo peruanos: llave = yave, tubo = tuvo, cemento = semento.
export function phonetic(t: string): string {
  return t
    .replace(/ll/g, 'y')
    .replace(/v/g, 'b')
    .replace(/z/g, 's')
    .replace(/c([ei])/g, 's$1')
    .replace(/(^|[^c])h/g, '$1')
}

// Raíz ligera: singular y plural llegan al mismo término (llave/llaves → yab, color/colores → color).
export function stem(t: string): string {
  if (t.length < 4) return t
  if (t.endsWith('es') && t.length >= 5) return t.slice(0, -2)
  if (t.endsWith('s') || t.endsWith('e')) return t.slice(0, -1)
  return t
}

const hasDigit = (t: string) => /\d/.test(t)

// Términos de búsqueda: sin stopwords, sin números sueltos (son cantidades), plegados y con raíz.
export function terms(text: string): string[] {
  return tokens(normalize(text))
    .filter((t) => !STOPWORDS.has(t) && !/^\d+$/.test(t))
    .map((t) => (hasDigit(t) ? t : stem(phonetic(t))))
    .filter((t) => t.length >= 2)
}

// ===== Cantidades =====

export interface NumberMention {
  value: number
  prev?: string
  next?: string
}

export function numberMentions(text: string): NumberMention[] {
  const toks = tokens(normalize(text))
  const out: NumberMention[] = []
  toks.forEach((t, i) => {
    if (!/^\d{1,3}$/.test(t)) return
    const value = Number(t)
    if (value >= 1 && value <= 999) out.push({ value, prev: toks[i - 1], next: toks[i + 1] })
  })
  return out
}

const UNIT_ALIASES: Record<string, string[]> = {
  unidad: ['unidad', 'unidades', 'u', 'und', 'unid', 'unds'],
  metro: ['m', 'mt', 'mts', 'metro', 'metros'],
  kg: ['kg', 'kgs', 'kilo', 'kilos', 'kilogramo', 'kilogramos'],
  bolsa: ['bolsa', 'bolsas'],
  galon: ['galon', 'galones'],
  varilla: ['varilla', 'varillas'],
}

const OTHER_UNITS = ['cm', 'mm', 'g', 'gr', 'oz', 'w', 'watts', 'v', 'voltios', 'litro', 'litros', 'l', 'lt', 'in', 'x']

const UNIT_WORDS_ALL = new Set([...Object.values(UNIT_ALIASES).flat(), ...OTHER_UNITS])

function unitMatches(productUnit: string, word: string): boolean {
  const key = fold(productUnit)
  return (UNIT_ALIASES[key] ?? [key]).includes(word)
}

// Cantidad para un producto: "3 tubos" sí; "10 metros" sí si se vende por metro; "tubo de 5 m" o "tubo de 4" no.
export function pickQuantity(mentions: NumberMention[], productUnit?: string): number | undefined {
  for (const m of mentions) {
    if (m.next && UNIT_WORDS_ALL.has(m.next)) {
      if (productUnit && unitMatches(productUnit, m.next)) return m.value
      continue
    }
    if (m.prev === 'de') continue
    return m.value
  }
  return undefined
}

// Números que describen el producto ("tubo de 4" → 4", "cable de 12" → 12 AWG).
export function attributeNumbers(mentions: NumberMention[]): number[] {
  return mentions.filter((m) => m.prev === 'de' && !(m.next && UNIT_WORDS_ALL.has(m.next))).map((m) => m.value)
}

// ===== Distancia de edición (Damerau-Levenshtein, alineamiento óptimo) con corte temprano =====

export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  const n = b.length
  let p2 = new Array<number>(n + 1).fill(0)
  let p1 = Array.from({ length: n + 1 }, (_, j) => j)
  let cur = new Array<number>(n + 1).fill(0)
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i
    let rowMin = i
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(p1[j] + 1, cur[j - 1] + 1, p1[j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1)
      cur[j] = v
      if (v < rowMin) rowMin = v
    }
    if (rowMin > max) return max + 1
    const tmp = p2
    p2 = p1
    p1 = cur
    cur = tmp
  }
  return p1[n]
}
