import http from "http";
import { Server } from "socket.io";
import { SOCKET_PATH } from "@trivia/shared";
import { setUpTrivia } from "./realtime";
import type { TriviaServer } from "./socket-handlers";

// Vercel Function entry (api/socket.js). Vercel serves the built client itself;
// this only holds the game's WebSocket connections. Long-polling doesn't work on
// Vercel, so WebSocket is the only transport.
// Anything that isn't the socket gets a quick 404 rather than hanging.
const server = http.createServer((_req, res) => {
  res.statusCode = 404;
  res.end("Not found");
});
const io: TriviaServer = new Server(server, { path: SOCKET_PATH, transports: ["websocket"] });
setUpTrivia(io);

// vercel.json rewrites /api/socket/* to this function. Depending on how the
// request arrives, req.url may be the rewritten "/api/socket", so put Socket.IO's
// path back before it looks.
function restorePath(req: http.IncomingMessage) {
  const url = req.url ?? "/";
  const [pathname, query = ""] = url.split("?");
  if (pathname.startsWith(SOCKET_PATH)) return;
  if (pathname === "/api/socket" || pathname.startsWith("/api/socket/")) {
    req.url = `${SOCKET_PATH}/${query ? `?${query}` : ""}`;
  }
}
server.prependListener("request", restorePath);
server.prependListener("upgrade", restorePath);

export default server;
