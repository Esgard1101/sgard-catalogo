import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { Order } from '@sgard/core'

export interface OrderRepository {
  nextNumber(storeSlug: string): Promise<number>
  insert(order: Order): Promise<void>
  update(order: Order): Promise<void>
  get(storeSlug: string, id: string): Promise<Order | null>
  // Más recientes primero; `since` (ms) permite filtrar en la base.
  list(storeSlug: string, since?: number): Promise<Order[]>
}

interface Snapshot {
  version: 1
  sequences: Record<string, number>
  orders: Order[]
}

const empty = (): Snapshot => ({ version: 1, sequences: {}, orders: [] })

export class InMemoryOrderRepository implements OrderRepository {
  protected data: Snapshot = empty()

  protected async load(): Promise<Snapshot> {
    return this.data
  }

  protected async persist(): Promise<void> {}

  async nextNumber(storeSlug: string): Promise<number> {
    const data = await this.load()
    const next = (data.sequences[storeSlug] ?? 0) + 1
    data.sequences[storeSlug] = next
    await this.persist()
    return next
  }

  async insert(order: Order): Promise<void> {
    const data = await this.load()
    data.orders.push(structuredClone(order))
    await this.persist()
  }

  async update(order: Order): Promise<void> {
    const data = await this.load()
    const i = data.orders.findIndex((o) => o.id === order.id && o.storeSlug === order.storeSlug)
    if (i === -1) throw new Error(`Pedido ${order.id} no existe`)
    data.orders[i] = structuredClone(order)
    await this.persist()
  }

  async get(storeSlug: string, id: string): Promise<Order | null> {
    const data = await this.load()
    const found = data.orders.find((o) => o.id === id && o.storeSlug === storeSlug)
    return found ? structuredClone(found) : null
  }

  async list(storeSlug: string, since = 0): Promise<Order[]> {
    const data = await this.load()
    return data.orders
      .filter((o) => o.storeSlug === storeSlug && o.createdAt >= since)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((o) => structuredClone(o))
  }
}

// Archivo JSON con escritura atómica (temporal + rename) y escrituras en serie.
// Suficiente para la demo y negocios con pocos pedidos; Fase 1: base de datos.
export class JsonFileOrderRepository extends InMemoryOrderRepository {
  private loaded = false
  private queue: Promise<void> = Promise.resolve()
  private readonly file: string

  constructor(file: string) {
    super()
    this.file = file
  }

  protected override async load(): Promise<Snapshot> {
    if (this.loaded) return this.data
    try {
      const parsed = JSON.parse(await readFile(this.file, 'utf8')) as Snapshot
      if (parsed.version === 1 && Array.isArray(parsed.orders)) this.data = parsed
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    this.loaded = true
    return this.data
  }

  protected override persist(): Promise<void> {
    const content = JSON.stringify(this.data)
    this.queue = this.queue.then(() => this.writeAtomic(content))
    return this.queue
  }

  private async writeAtomic(content: string): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    await writeFile(tmp, content, 'utf8')
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(tmp, this.file)
        return
      } catch (error) {
        // En Windows un antivirus o indexador puede bloquear el archivo un instante.
        if ((error as NodeJS.ErrnoException).code !== 'EPERM' || attempt >= 4) throw error
        await new Promise((r) => setTimeout(r, 50 * (attempt + 1)))
      }
    }
  }
}
