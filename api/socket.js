// Vercel Function: the game's Socket.IO server, built from server/src/vercel.ts.
// Socket.IO connects at /api/socket/socket.io (SOCKET_PATH in shared/src/events.ts).
module.exports = require("../server/dist/vercel.js").default;
