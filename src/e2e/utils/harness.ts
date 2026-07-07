import http from "http";
import { exec } from "node:child_process";
import { resolve } from "node:path";
import dotenv from "dotenv";
import { sql } from "kysely";
import { Server } from "socket.io";
import { createApp } from "../../app";
import { setupSockets } from "../../sockets";
import { Container } from "../../shared/container";
import { DatabaseAsker } from "./database.asker";

dotenv.config({ path: ".env.e2e" });
dotenv.config({ path: [".env.local", ".env"] });

const DUMP_FILE = resolve(__dirname, "dump.sql");

function execAsync(cmd: string): Promise<void> {
  return new Promise((resolve, reject) =>
    exec(cmd, (err) => (err ? reject(err) : resolve())),
  );
}

const DB = {
  host: process.env.E2E_DB_HOST ?? process.env.DB_HOST ?? "localhost",
  port: Number(process.env.E2E_DB_PORT ?? process.env.DB_PORT ?? 3306),
  user: process.env.E2E_DB_USER ?? process.env.DB_USER ?? "root",
  password: process.env.E2E_DB_PASSWORD ?? process.env.DB_PASSWORD ?? "",
  database: "knucklebones_test",
};

const REDIS_URL = process.env.E2E_REDIS_URL ?? "redis://localhost:6379/1";

interface HarnessOptions {
  graceMs?: number;
}

export class KnuckleBonesHarness {
  container!: Container;
  dbAsker!: DatabaseAsker;
  baseUrl!: string;
  socketUrl!: string;
  private server!: http.Server;
  private cancelSockets!: () => void;

  constructor(private readonly options: HarnessOptions = {}) {}

  async setup(): Promise<void> {
    await this.createDatabase();
    await this.dumpDatabase();
    await this.flushRedis();

    this.container = new Container({ database: DB, redisUrl: REDIS_URL });

    const app = createApp(this.container);
    this.server = http.createServer(app);
    const io = new Server(this.server, {
      cors: { origin: "*" },
      maxHttpBufferSize: 1e4,
    });
    this.container.io = io;
    this.cancelSockets = setupSockets(io, this.container, this.options.graceMs);

    await new Promise<void>((resolve) => this.server.listen(0, resolve));
    const { port } = this.server.address() as { port: number };
    this.baseUrl = `http://localhost:${port}`;
    this.socketUrl = `http://localhost:${port}`;

    this.dbAsker = new DatabaseAsker(this.container.database, this.container.redis);
  }

  async api(
    method: string,
    path: string,
    options: { auth?: string; body?: unknown } = {},
  ): Promise<{ status: number; body: any }> {
    const { auth, body } = options;
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        ...(auth ? { Authorization: auth } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  }

  async cleanDb(): Promise<void> {
    const db = this.container.database;
    await sql`SET FOREIGN_KEY_CHECKS=0`.execute(db);
    await db.deleteFrom("transaction").execute();
    await db.deleteFrom("turn").execute();
    await db.deleteFrom("match").execute();
    await db.deleteFrom("player").execute();
    await sql`SET FOREIGN_KEY_CHECKS=1`.execute(db);
    await this.reseed();
    await this.flushRedis();
  }

  async teardown(): Promise<void> {
    this.cancelSockets();
    await new Promise<void>((resolve) => this.container.io.close(() => resolve()));
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    await this.container.database.destroy();
    await this.container.redis.quit();
  }

  private createDatabase(): Promise<void> {
    const { user, password, host, port } = DB;
    return new Promise((resolve, reject) =>
      exec(
        `mysql --skip-ssl -u${user} -p${password} -h${host} -P${port} -e "CREATE DATABASE IF NOT EXISTS knucklebones_test"`,
        (err) => (err ? reject(err) : resolve()),
      ),
    );
  }

  private dumpDatabase(): Promise<void> {
    const { user, password, host, port, database } = DB;
    return new Promise((resolve, reject) =>
      exec(
        `mysql --skip-ssl -u${user} -p${password} -h${host} -P${port} ${database} < "${DUMP_FILE}"`,
        (err) => (err ? reject(err) : resolve()),
      ),
    );
  }

  private async reseed(): Promise<void> {
    const db = this.container.database;
    await db
      .insertInto("player")
      .values([
        {
          uuid: "bot-easy",
          username: "Bot Easy",
          games_played: 0,
          won_games: 0,
          lost_games: 0,
          is_bot: 1,
        },
        {
          uuid: "bot-medium",
          username: "Bot Medium",
          games_played: 0,
          won_games: 0,
          lost_games: 0,
          is_bot: 1,
        },
        {
          uuid: "bot-hard",
          username: "Bot Hard",
          games_played: 0,
          won_games: 0,
          lost_games: 0,
          is_bot: 1,
        },
      ])
      .ignore()
      .execute();
  }

  private async flushRedis(): Promise<void> {
    const Redis = (await import("ioredis")).default;
    const redisClient = new Redis(REDIS_URL);
    await redisClient.flushdb();
    await redisClient.quit();
  }
}
