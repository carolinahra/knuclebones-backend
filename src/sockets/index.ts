import { Server } from "socket.io";
import { container } from "../shared/container";
import { GameHandler } from "./handlers/game.handler";
import { LobbyHandler } from "./handlers/lobby.handler";
import { MatchHandler } from "./handlers/match.handler";

export function setupSockets(io: Server): void {
  io.use(async (socket, next) => {
    const uuid = socket.handshake.auth?.uuid as string | undefined;
    if (!uuid) {
      next(new Error("missing_uuid"));
      return;
    }
    try {
      await container.playerService.validateExists(uuid);
      next();
    } catch {
      next(new Error("unknown_player"));
    }
  });

  io.on("connection", (socket) => {
    const uuid = socket.handshake.auth?.uuid as string
    socket.join(`user:${uuid}`)
    new GameHandler(io, socket, container.exceptionService, container.matchService).register()
    new LobbyHandler(io, socket, container.lobbyService, container.playerService, container.matchService, container.exceptionService).register()
    new MatchHandler(io, socket, container.exceptionService, container.matchService).register()

    void container.matchService.getActiveMatchForPlayer(uuid).then((matchId) => {
      if (matchId !== null) socket.emit("resume_match", { matchId })
    }).catch(() => {/* Redis error — skip, player navigates manually */})
  });
}
