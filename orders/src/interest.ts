import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { PRO_FEATURES, type InterestCounts, type InterestEvent, type Lead, type ProFeature } from '@sgard/core'

interface Snapshot {
  version: 1
  counts: InterestCounts
  leads: Lead[]
}

const emptyCounts = (): InterestCounts =>
  Object.fromEntries(PRO_FEATURES.map((f) => [f, { open: 0, submit: 0, whatsapp: 0 }])) as InterestCounts

const empty = (): Snapshot => ({ version: 1, counts: emptyCounts(), leads: [] })

export interface InterestSummary {
  counts: InterestCounts
  leads: Lead[]
}

export interface InterestRepository {
  track(feature: ProFeature, event: InterestEvent): Promise<void>
  addLead(phone: string, feature: ProFeature, source: string, now: number): Promise<{ isNew: boolean }>
  summary(): Promise<InterestSummary>
}

// Contador propio de puertas falsas + lista de interesados (sin terceros).
export class InterestStore implements InterestRepository {
  protected data: Snapshot = empty()

  protected async load(): Promise<Snapshot> {
    return this.data
  }

  protected async persist(): Promise<void> {}

  async track(feature: ProFeature, event: InterestEvent): Promise<void> {
    const data = await this.load()
    data.counts[feature] ??= { open: 0, submit: 0, whatsapp: 0 }
    data.counts[feature][event] += 1
    await this.persist()
  }

  // Un número = un interesado; si vuelve por otra función se suma a su lista.
  async addLead(phone: string, feature: ProFeature, source: string, now: number): Promise<{ isNew: boolean }> {
    const data = await this.load()
    const found = data.leads.find((l) => l.phone === phone)
    if (found && found.features.includes(feature)) return { isNew: false }
    if (found) {
      found.features.push(feature)
      found.updatedAt = now
    } else {
      data.leads.push({ phone, features: [feature], source, createdAt: now, updatedAt: now })
    }
    data.counts[feature] ??= { open: 0, submit: 0, whatsapp: 0 }
    data.counts[feature].submit += 1
    await this.persist()
    return { isNew: !found }
  }

  async summary(): Promise<InterestSummary> {
    const data = await this.load()
    return structuredClone({
      counts: data.counts,
      leads: [...data.leads].sort((a, b) => b.updatedAt - a.updatedAt),
    })
  }
}

// Mismo esquema que los pedidos: archivo JSON con escritura atómica y en serie.
export class JsonFileInterestStore extends InterestStore {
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
      if (parsed.version === 1 && Array.isArray(parsed.leads)) {
        this.data = { ...parsed, counts: { ...emptyCounts(), ...parsed.counts } }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    this.loaded = true
    return this.data
  }

  protected override persist(): Promise<void> {
    const content = JSON.stringify(this.data, null, 2)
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
        if ((error as NodeJS.ErrnoException).code !== 'EPERM' || attempt >= 4) throw error
        await new Promise((r) => setTimeout(r, 50 * (attempt + 1)))
      }
    }
  }
}
