import dotenv from "dotenv";
import express from "express";
import http from "http";
import path from "path";
import { Server } from "socket.io";
import { SOCKET_PATH } from "@trivia/shared";
import { setUpTrivia } from "./realtime";
import type { TriviaServer } from "./socket-handlers";

// Local server: `npm run dev` (with the Vite client) or `npm start` after a build.
// On Vercel the entry is src/vercel.ts instead.
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const app = express();
const server = http.createServer(app);

const isDev = process.env.NODE_ENV !== "production";
const io: TriviaServer = new Server(server, {
  path: SOCKET_PATH,
  cors: {
    origin: isDev ? true : process.env.CLIENT_ORIGIN ?? "http://localhost:5173",
  },
});
setUpTrivia(io);

app.get("/health", (_req, res) => res.send("ok"));

if (process.env.NODE_ENV === "production") {
  const clientPath = path.resolve(__dirname, "../../client/dist");
  app.use(express.static(clientPath));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(clientPath, "index.html"));
  });
}

const port = Number(process.env.PORT) || 3000;
server.listen(port, () => {
  console.log(`Server listening on ${port}`);
});
