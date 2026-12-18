import http from "http";
import { Server } from "socket.io";
import { SOCKET_PATH } from "@trivia/shared";
import { setUpTrivia } from "./realtime";
import type { TriviaServer } from "./socket-handlers";

// Vercel Function entry (api/socket.js). Vercel serves the built client itself;
// this only holds the game's WebSocket connections. Long-polling doesn't work on
// Vercel, so WebSocket is the only transport.
const server = http.createServer();
const io: TriviaServer = new Server(server, { path: SOCKET_PATH, transports: ["websocket"] });
setUpTrivia(io);

export default server;
