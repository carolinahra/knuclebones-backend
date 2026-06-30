import http from 'http'
import { exec } from 'node:child_process'
import { resolve } from 'node:path'
import dotenv from 'dotenv'
import { Server } from 'socket.io'
import { createApp } from '../../app'
import { setupSockets } from '../../sockets'
import { Container } from '../../shared/container'
import { DatabaseAsker } from './database.asker'

dotenv.config({ path: ['.env.local', '.env'] })

const MIGRATIONS_DIR = resolve(__dirname, '../../../migrations')

function execAsync(cmd: string): Promise<void> {
  return new Promise((resolve, reject) =>
    exec(cmd, (err) => (err ? reject(err) : resolve()))
  )
}

const DB = {
  host: process.env.E2E_DB_HOST ?? process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.E2E_DB_PORT ?? process.env.DB_PORT ?? 3306),
  user: process.env.E2E_DB_USER ?? process.env.DB_USER ?? 'root',
  password: process.env.E2E_DB_PASSWORD ?? process.env.DB_PASSWORD ?? '',
  database: 'knuclebones_test',
}

const REDIS_URL = process.env.E2E_REDIS_URL ?? 'redis://localhost:6379/1'

interface HarnessOptions {
  graceMs?: number
}

export class KnuckleBonesHarness {
  container!: Container
  dbAsker!: DatabaseAsker
  baseUrl!: string
  socketUrl!: string
  private server!: http.Server

  constructor(private readonly options: HarnessOptions = {}) {}

  async setup(): Promise<void> {
    await this.createDatabase()
    await this.loadMigrations()
    await this.flushRedis()

    this.container = new Container({ database: DB, redisUrl: REDIS_URL })

    const app = createApp(this.container)
    this.server = http.createServer(app)
    const io = new Server(this.server, { cors: { origin: '*' }, maxHttpBufferSize: 1e4 })
    this.container.io = io
    setupSockets(io, this.container, this.options.graceMs)

    await new Promise<void>((resolve) => this.server.listen(0, resolve))
    const { port } = this.server.address() as { port: number }
    this.baseUrl = `http://localhost:${port}`
    this.socketUrl = `http://localhost:${port}`

    this.dbAsker = new DatabaseAsker(this.container.database)
  }

  async teardown(): Promise<void> {
    await new Promise<void>((resolve) => this.server.close(() => resolve()))
    await this.container.database.destroy()
    await this.container.redis.quit()
  }

  private async createDatabase(): Promise<void> {
    const { user, password, host, port } = DB
    const auth = password ? `-u${user} -p${password}` : `-u${user}`
    await execAsync(
      `mysql ${auth} -h${host} -P${port} -e "DROP DATABASE IF EXISTS knuclebones_test; CREATE DATABASE knuclebones_test"`
    )
  }

  private async loadMigrations(): Promise<void> {
    const { user, password, host, port, database } = DB
    const auth = password ? `-u${user} -p${password}` : `-u${user}`
    const base = `mysql ${auth} -h${host} -P${port} ${database}`
    for (const file of [
      '1781049600-schema.sql',
      '1781049601-seed.sql',
      '1781049602-add-last-daily-claim.sql',
    ]) {
      await execAsync(`${base} < "${resolve(MIGRATIONS_DIR, file)}"`)
    }
  }

  private async flushRedis(): Promise<void> {
    const Redis = (await import('ioredis')).default
    const redisClient = new Redis(REDIS_URL)
    await redisClient.flushdb()
    await redisClient.quit()
  }
}
