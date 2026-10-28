import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { Session } from './types'

const MAX_AGE_MS = 48 * 3_600_000

export interface SessionStore {
  get(chatId: string): Promise<Session | null>
  set(session: Session): Promise<void>
}

// Sesiones en memoria con copia en un archivo JSON (escritura agrupada cada segundo).
// Suficiente para un negocio pequeño; Fase 1: base de datos o KV.
export class FileSessionStore implements SessionStore {
  private readonly file: string
  private sessions = new Map<string, Session>()
  private loaded: Promise<void> | null = null
  private timer: NodeJS.Timeout | null = null

  constructor(file: string) {
    this.file = file
  }

  private load(): Promise<void> {
    this.loaded ??= readFile(this.file, 'utf8')
      .then((text) => {
        const now = Date.now()
        const list = JSON.parse(text) as Session[]
        this.sessions = new Map(list.filter((s) => now - s.updatedAt < MAX_AGE_MS).map((s) => [s.chatId, s]))
      })
      .catch(() => undefined)
    return this.loaded
  }

  async get(chatId: string): Promise<Session | null> {
    await this.load()
    return this.sessions.get(chatId) ?? null
  }

  async set(session: Session): Promise<void> {
    await this.load()
    this.sessions.set(session.chatId, session)
    this.timer ??= setTimeout(() => {
      this.timer = null
      void this.flush()
    }, 1000)
  }

  async flush(): Promise<void> {
    const tmp = `${this.file}.tmp`
    await mkdir(dirname(this.file), { recursive: true })
    await writeFile(tmp, JSON.stringify([...this.sessions.values()]), 'utf8')
    await rename(tmp, this.file)
  }
}
