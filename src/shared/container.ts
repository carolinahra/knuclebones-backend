import { Kysely, MysqlDialect } from 'kysely'
import { createPool } from 'mysql2'
import Redis from 'ioredis'
import type { Server } from 'socket.io'

import { KyselyPlayerRepository } from '../modules/player/player.repository'
import type { PlayerRepository } from '../modules/player/player.repository'
import { PlayerService } from '../modules/player/player.service'
import { CoinsService } from '../modules/coins/coins.service'
import { LobbyService } from '../modules/lobby/lobby.service'
import { KyselyMatchRepository } from '../modules/match/match.repository'
import type { MatchRepository } from '../modules/match/match.repository'
import { KyselyTurnRepository } from '../modules/match/turn.repository'
import type { TurnRepository } from '../modules/match/turn.repository'
import { TurnService } from '../modules/match/turn.service'
import { MatchService } from '../modules/match/match.service'
import { RoomService } from '../modules/match/room.service'
import { RulesEngine } from '../modules/match/rules'
import type { BotService } from '../modules/bot/bot.service'
import { LocalAIBotService } from '../modules/bot/local-ai-bot.service'
import { AuthMiddleware } from '../middleware/auth'
import { CoinsController } from '../modules/coins/coins.controller'
import { PlayerController } from '../modules/player/player.controller'
import { MatchController } from '../modules/match/match.controller'
import { ExceptionService } from './exception.service'

interface ContainerProps {
  io?: Server
  database?: Kysely<any>
  redis?: Redis
  playerRepository?: PlayerRepository
  playerService?: PlayerService
  coinsService?: CoinsService
  lobbyService?: LobbyService
  matchRepository?: MatchRepository
  turnRepository?: TurnRepository
  turnService?: TurnService
  matchService?: MatchService
  roomService?: RoomService
  botService?: BotService
  rulesEngine?: RulesEngine
  authMiddleware?: AuthMiddleware
  coinsController?: CoinsController
  playerController?: PlayerController
  matchController?: MatchController
  exceptionService?: ExceptionService
}

interface DatabaseConfig {
  host: string
  port: number
  user: string
  password: string
  database: string
}

interface ContainerConfig {
  database: DatabaseConfig
  redisUrl: string
}

export class Container {
  private readonly props: ContainerProps = {}

  constructor(private readonly config: ContainerConfig) {}

  get io(): Server {
    if (!this.props.io) throw new Error('Socket.io not initialized')
    return this.props.io
  }

  set io(io: Server) { this.props.io = io }

  get database() {
    if (this.props.database) return this.props.database
    this.props.database = new Kysely({
      dialect: new MysqlDialect({
        pool: createPool(this.config.database),
      }),
    })
    return this.props.database
  }

  get redis() {
    if (this.props.redis) return this.props.redis
    this.props.redis = new Redis(this.config.redisUrl)
    this.props.redis.on('error', (err) => {
      console.error('Redis connection error:', err)
    })
    return this.props.redis
  }

  get rulesEngine() {
    if (this.props.rulesEngine) return this.props.rulesEngine
    this.props.rulesEngine = new RulesEngine()
    return this.props.rulesEngine
  }

  set rulesEngine(engine: RulesEngine) { this.props.rulesEngine = engine }

  get playerRepository() {
    if (this.props.playerRepository) return this.props.playerRepository
    this.props.playerRepository = new KyselyPlayerRepository(this.database)
    return this.props.playerRepository
  }

  set playerRepository(repo: PlayerRepository) { this.props.playerRepository = repo }

  get playerService() {
    if (this.props.playerService) return this.props.playerService
    this.props.playerService = new PlayerService(this.playerRepository)
    return this.props.playerService
  }

  set playerService(service: PlayerService) { this.props.playerService = service }

  get coinsService() {
    if (this.props.coinsService) return this.props.coinsService
    this.props.coinsService = new CoinsService(this.playerService)
    return this.props.coinsService
  }

  set coinsService(service: CoinsService) { this.props.coinsService = service }

  get lobbyService() {
    if (this.props.lobbyService) return this.props.lobbyService
    this.props.lobbyService = new LobbyService(this.redis)
    return this.props.lobbyService
  }

  set lobbyService(service: LobbyService) { this.props.lobbyService = service }

  get matchRepository() {
    if (this.props.matchRepository) return this.props.matchRepository
    this.props.matchRepository = new KyselyMatchRepository(this.database)
    return this.props.matchRepository
  }

  set matchRepository(repo: MatchRepository) { this.props.matchRepository = repo }

  get turnRepository() {
    if (this.props.turnRepository) return this.props.turnRepository
    this.props.turnRepository = new KyselyTurnRepository(this.database)
    return this.props.turnRepository
  }

  set turnRepository(repo: TurnRepository) { this.props.turnRepository = repo }

  get turnService() {
    if (this.props.turnService) return this.props.turnService
    this.props.turnService = new TurnService(this.turnRepository)
    return this.props.turnService
  }

  set turnService(service: TurnService) { this.props.turnService = service }

  get botService() {
    if (this.props.botService) return this.props.botService
    this.props.botService = new LocalAIBotService()
    return this.props.botService
  }

  set botService(service: BotService) { this.props.botService = service }

  get matchService() {
    if (this.props.matchService) return this.props.matchService
    this.props.matchService = new MatchService(
      this.matchRepository,
      this.botService,
      this.coinsService,
      this.playerService,
      this.redis,
      this.turnService,
      this.rulesEngine,
    )
    return this.props.matchService
  }

  set matchService(service: MatchService) { this.props.matchService = service }

  get roomService() {
    if (this.props.roomService) return this.props.roomService
    this.props.roomService = new RoomService(this.redis)
    return this.props.roomService
  }

  set roomService(service: RoomService) { this.props.roomService = service }

  get authMiddleware() {
    if (this.props.authMiddleware) return this.props.authMiddleware
    this.props.authMiddleware = new AuthMiddleware(this.playerService)
    return this.props.authMiddleware
  }

  get coinsController() {
    if (this.props.coinsController) return this.props.coinsController
    this.props.coinsController = new CoinsController(this.coinsService, this.authMiddleware)
    return this.props.coinsController
  }

  get playerController() {
    if (this.props.playerController) return this.props.playerController
    this.props.playerController = new PlayerController(this.playerService, this.coinsService)
    return this.props.playerController
  }

  get exceptionService() {
    if (this.props.exceptionService) return this.props.exceptionService
    this.props.exceptionService = new ExceptionService()
    return this.props.exceptionService
  }

  get matchController() {
    if (this.props.matchController) return this.props.matchController
    this.props.matchController = new MatchController(
      this.matchService,
      this.roomService,
      this.playerService,
      this.authMiddleware,
      () => this.io,
    )
    return this.props.matchController
  }
}

export const container = new Container({
  database: {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'knucklebones',
  },
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
})
