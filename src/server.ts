import dotenv from 'dotenv'
dotenv.config({ path: ['.env.local', '.env'] })
import http from 'http'
import { Server } from 'socket.io'
import { createApp } from './app'
import { setupSockets } from './sockets'
import { container } from './shared/container'
import { BOT_PLAYERS } from './shared/bot-seeds'

const PORT = process.env.PORT ?? 3000
const app = createApp(container)
const server = http.createServer(app)

export const io = new Server(server, {
  cors: { origin: process.env.FRONTEND_URL },
  maxHttpBufferSize: 1e4,
})

container.io = io
setupSockets(io, container)

server.listen(PORT, async () => {
  await container.playerRepository.seedBots(BOT_PLAYERS)
})
