import { Server } from "socket.io";
import type { Container } from "../shared/container";
import { GameHandler } from "./handlers/game.handler";
import { LobbyHandler } from "./handlers/lobby.handler";
import { ForfeitTracker, MatchHandler } from "./handlers/match.handler";

export function setupSockets(io: Server, c: Container, graceMs = 60_000): () => void {
  const tracker = new ForfeitTracker();

  io.use(async (socket, next) => {
    const uuid = socket.handshake.auth?.uuid as string | undefined;
    if (!uuid) {
      next(new Error("missing_uuid"));
      return;
    }
    try {
      await c.playerService.validateExists(uuid);
      next();
    } catch {
      next(new Error("unknown_player"));
    }
  });

  io.on("connection", (socket) => {
    const uuid = socket.handshake.auth?.uuid as string;
    socket.join(`user:${uuid}`);
    new GameHandler(io, socket, c.exceptionService, c.matchService).register();
    new LobbyHandler(io, socket, c.lobbyService, c.playerService, c.matchService, c.exceptionService).register();
    new MatchHandler(io, socket, c.exceptionService, c.matchService, graceMs, tracker).register();

    void c.matchService.getActiveMatchForPlayer(uuid).then((matchId) => {
      if (matchId !== null) socket.emit("resume_match", { matchId });
    }).catch(() => {});
  });

  return () => tracker.cancelAll();
}
