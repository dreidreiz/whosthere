const http = require("node:http");
const dgram = require("node:dgram");
const dns = require("node:dns").promises;
const fs = require("node:fs");
const path = require("node:path");

const BASE = __dirname;
const PUBLIC = path.join(BASE, "public");

// Read the simple KEY=value .env file without requiring an npm package.
try {
  const envText = fs.readFileSync(path.join(BASE, ".env"), "utf8");
  for (const line of envText.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  }
} catch {}

const HOST = process.env.SAMP_HOST || "samp.hzgaming.net";
const GAME_PORT = Number(process.env.SAMP_PORT || 7777);
const PORT = Number(process.env.PORT || 3000);

function json(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "same-origin"
  });
  res.end(JSON.stringify(data));
}

function readString(buffer, state) {
  if (state.offset + 4 > buffer.length) throw new Error("Incomplete server response.");
  const length = buffer.readUInt32LE(state.offset);
  state.offset += 4;
  if (length > 4096 || state.offset + length > buffer.length) {
    throw new Error("Invalid string in server response.");
  }
  const value = buffer.toString("utf8", state.offset, state.offset + length);
  state.offset += length;
  return value;
}

async function sampQuery(opcode) {
  const resolved = await dns.lookup(HOST, { family: 4 });
  const ip = resolved.address.split(".").map(Number);
  const header = Buffer.from([
    0x53, 0x41, 0x4d, 0x50,
    ...ip,
    GAME_PORT & 0xff,
    (GAME_PORT >> 8) & 0xff,
    opcode.charCodeAt(0)
  ]);

  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket("udp4");
    let finished = false;

    const done = (error, packet) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      socket.close();
      if (error) reject(error);
      else resolve(packet);
    };

    const timer = setTimeout(() => done(new Error("The server did not answer the query in time.")), 4000);

    socket.on("error", error => done(error));
    socket.on("message", message => {
      if (message.length < 11 || !message.subarray(0, 11).equals(header)) return;
      done(null, message);
    });
    socket.send(header, GAME_PORT, resolved.address, error => {
      if (error) done(error);
    });
  });
}

function parseInfo(packet) {
  let offset = 11;
  if (packet.length < 16) throw new Error("Incomplete server information.");
  const passworded = packet.readUInt8(offset) !== 0; offset += 1;
  const players = packet.readUInt16LE(offset); offset += 2;
  const maxPlayers = packet.readUInt16LE(offset); offset += 2;
  const state = { offset };
  const hostname = readString(packet, state);
  const gamemode = readString(packet, state);
  const language = readString(packet, state);
  return { hostname, gamemode, language, players, maxPlayers, passworded };
}

function parseDetailedPlayers(packet) {
  if (packet.length < 13) throw new Error("Incomplete player list.");
  const count = packet.readUInt16LE(11);
  let offset = 13;
  const players = [];

  for (let i = 0; i < count; i++) {
    if (offset + 2 > packet.length) throw new Error("Player list was cut off.");
    const id = packet.readUInt8(offset++);
    const nameLength = packet.readUInt8(offset++);
    if (offset + nameLength + 8 > packet.length) throw new Error("Player list was cut off.");
    const nick = packet.toString("utf8", offset, offset + nameLength);
    offset += nameLength;
    const score = packet.readInt32LE(offset); offset += 4;
    const ping = packet.readInt32LE(offset); offset += 4;
    players.push({ id, nick, score, ping });
  }
  return players;
}

async function checkPlayer(nickname) {
  // Run the two ordinary read-only SA-MP query requests together.
  const [infoPacket, playerPacket] = await Promise.all([
    sampQuery("i"),
    sampQuery("d")
  ]);
  const info = parseInfo(infoPacket);
  const players = parseDetailedPlayers(playerPacket);
  const matches = players.filter(p => p.nick.toLocaleLowerCase() === nickname.toLocaleLowerCase());
  return {
    server: {
      hostname: info.hostname,
      gamemode: info.gamemode,
      language: info.language,
      players: info.players,
      maxPlayers: info.maxPlayers,
      passworded: info.passworded,
      host: HOST,
      port: GAME_PORT
    },
    found: matches.length > 0,
    matches,
    returnedPlayerCount: players.length,
    checkedAt: new Date().toISOString()
  };
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".ico": "image/x-icon"
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (url.pathname === "/api/status") {
    if (req.method !== "GET") return json(res, 405, { error: "Method not allowed." });
    const nickname = (url.searchParams.get("nickname") || "").trim();
    if (!nickname || nickname.length > 24) {
      return json(res, 400, { error: "Enter a nickname (1–24 characters)." });
    }
    try {
      const data = await checkPlayer(nickname);
      return json(res, 200, data);
    } catch (error) {
      console.error("SA-MP query failed:", error.message);
      return json(res, 502, {
        error: "Couldn't read HZG's player list. The server may be offline, blocking queries, or not responding.",
        detail: error.message
      });
    }
  }

  const requested = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
  const file = path.resolve(PUBLIC, requested);
  if (!file.startsWith(PUBLIC + path.sep) && file !== path.join(PUBLIC, "index.html")) {
    res.writeHead(403); return res.end("Forbidden");
  }
  fs.readFile(file, (error, content) => {
    if (error) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(content);
  });
});

server.listen(PORT, () => {
  console.log(`whosthere? is running at http://localhost:${PORT}`);
  console.log(`Configured SA-MP server: ${HOST}:${GAME_PORT}`);
});
