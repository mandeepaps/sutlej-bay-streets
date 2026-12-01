// Sutlej Bay Streets — static game + multiplayer room server on Cloudflare Workers.
// Each room code is one Durable Object; "lobby" is a shared room that lists open games.
import { DurableObject } from "cloudflare:workers";

const ROOM_RE = /^[a-z0-9][a-z0-9_.-]{0,47}$/;
const TOPIC_RE = /^[a-z][a-z0-9_.-]{0,47}$/;
const MAX_PLAYERS = 4;
const MAX_LOBBY = 400;
const MAX_JSON = 4096;

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.pres = new Map(); // peer id -> latest presence (kept in memory)
    this.lastSave = new Map(); // peer id -> last time presence was saved to the socket
  }

  async fetch(request) {
    const url = new URL(request.url);
    const name = url.searchParams.get("room") || "lobby";
    const max = name === "lobby" ? MAX_LOBBY : MAX_PLAYERS;
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);

    const others = this.live().filter((ws) => ws !== server);
    if (others.length >= max) {
      server.serializeAttachment({ id: null });
      server.send(JSON.stringify({ t: "full" }));
      server.close(4001, "room full");
      return new Response(null, { status: 101, webSocket: client });
    }

    const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
    server.serializeAttachment({ id, p: null });
    const peers = [];
    for (const ws of others) {
      const a = ws.deserializeAttachment();
      if (a && a.id) peers.push({ peer: a.id, presence: this.pres.get(a.id) || a.p || {} });
    }
    server.send(JSON.stringify({ t: "hello", you: id, peers }));
    this.broadcast({ t: "join", peer: id, presence: {} }, server);
    return new Response(null, { status: 101, webSocket: client });
  }

  live() {
    return this.ctx.getWebSockets().filter((ws) => {
      const a = ws.deserializeAttachment();
      return a && a.id;
    });
  }

  broadcast(msg, except) {
    const s = JSON.stringify(msg);
    for (const ws of this.live()) {
      if (ws === except) continue;
      try { ws.send(s); } catch (e) { /* socket already gone */ }
    }
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 8192) return;
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    const a = ws.deserializeAttachment();
    if (!a || !a.id || !m) return;

    if (m.t === "p" && m.d && typeof m.d === "object" && !Array.isArray(m.d)) {
      const s = JSON.stringify(m.d);
      if (s.length > MAX_JSON) return;
      this.pres.set(a.id, m.d);
      // keep a copy on the socket (survives the object sleeping), at most every 2 s
      const now = Date.now();
      if (s.length <= 1500 && now - (this.lastSave.get(a.id) || 0) > 2000) {
        this.lastSave.set(a.id, now);
        a.p = m.d;
        ws.serializeAttachment(a);
      }
      this.broadcast({ t: "pres", peer: a.id, presence: m.d }, ws);
    } else if (m.t === "e" && typeof m.topic === "string" && TOPIC_RE.test(m.topic)) {
      const d = m.d === undefined ? null : m.d;
      if (JSON.stringify(d).length > MAX_JSON) return;
      this.broadcast({ t: "e", topic: m.topic, peer: a.id, d }, ws);
    }
  }

  async webSocketClose(ws, code, reason) {
    this.drop(ws);
    try { ws.close(1000, "bye"); } catch (e) { /* already closed */ }
  }

  async webSocketError(ws) {
    this.drop(ws);
  }

  drop(ws) {
    let a;
    try { a = ws.deserializeAttachment(); } catch (e) { return; }
    if (!a || !a.id) return;
    const id = a.id;
    this.pres.delete(id);
    this.lastSave.delete(id);
    try { ws.serializeAttachment({ id: null }); } catch (e) { /* closed */ }
    this.broadcast({ t: "leave", peer: id }, ws);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected a WebSocket upgrade", { status: 426 });
      }
      const name = (url.searchParams.get("room") || "lobby").toLowerCase();
      if (!ROOM_RE.test(name)) return new Response("Bad room name", { status: 400 });
      const stub = env.ROOMS.get(env.ROOMS.idFromName(name));
      return stub.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};
