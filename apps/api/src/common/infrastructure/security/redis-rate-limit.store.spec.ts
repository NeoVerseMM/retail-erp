import * as net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { MetricsRegistryService } from "../observability/metrics-registry.service.js";
import { RedisRateLimitStore } from "./redis-rate-limit.store.js";

function parseRespCommands(buf: Buffer): { commands: string[][]; nextOffset: number } {
  const commands: string[][] = [];
  let offset = 0;

  while (offset < buf.length) {
    if (buf[offset] !== 0x2a) {
      break;
    }
    const headerEnd = buf.indexOf("\r\n", offset);
    if (headerEnd === -1) {
      break;
    }
    const argc = Number(buf.toString("utf8", offset + 1, headerEnd));
    let cursor = headerEnd + 2;
    const args: string[] = [];
    let incomplete = false;

    for (let i = 0; i < argc; i += 1) {
      if (buf[cursor] !== 0x24) {
        incomplete = true;
        break;
      }
      const lenEnd = buf.indexOf("\r\n", cursor);
      if (lenEnd === -1) {
        incomplete = true;
        break;
      }
      const len = Number(buf.toString("utf8", cursor + 1, lenEnd));
      const dataStart = lenEnd + 2;
      const dataEnd = dataStart + len;
      if (buf.length < dataEnd + 2) {
        incomplete = true;
        break;
      }
      args.push(buf.toString("utf8", dataStart, dataEnd));
      cursor = dataEnd + 2;
    }

    if (incomplete) {
      break;
    }
    commands.push(args);
    offset = cursor;
  }

  return { commands, nextOffset: offset };
}

async function startMockRedisServer(
  onCommands: (commands: string[][], socket: net.Socket) => void,
): Promise<{
  port: number;
  connectionCount: () => number;
  dropActiveSockets: () => void;
  close: () => Promise<void>;
}> {
  let totalConnections = 0;
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    totalConnections += 1;
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));

    let recv = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      recv = Buffer.concat([recv, chunk]);
      const parsed = parseRespCommands(recv);
      if (parsed.commands.length > 0) {
        recv = recv.subarray(parsed.nextOffset);
        onCommands(parsed.commands, socket);
      }
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address() as net.AddressInfo;

  return {
    port: address.port,
    connectionCount: () => totalConnections,
    dropActiveSockets: () => {
      for (const sock of sockets) {
        sock.destroy();
      }
    },
    close: async () => {
      for (const sock of sockets) {
        sock.destroy();
      }
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

describe("RedisRateLimitStore", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    await Promise.all(cleanups.splice(0).map((fn) => fn()));
  });

  it("executes atomic EVAL increment and returns count + resetAt", async () => {
    const receivedCommands: string[][] = [];
    const server = await startMockRedisServer((commands, socket) => {
      receivedCommands.push(...commands);
      for (const cmd of commands) {
        if (cmd[0] === "QUIT") {
          socket.write("+OK\r\n");
        } else {
          socket.write("*2\r\n:3\r\n:45000\r\n");
        }
      }
    });
    cleanups.push(server.close);

    const store = new RedisRateLimitStore(`redis://127.0.0.1:${server.port}`, 500);
    cleanups.push(() => store.onModuleDestroy());

    const now = 1_700_000_000_000;
    const result = await store.consume("rl:default:test:127.0.0.1", 60_000, now);

    expect(result).toEqual({ count: 3, resetAt: now + 45_000 });
    expect(receivedCommands).toHaveLength(1);
    expect(receivedCommands[0]?.[0]).toBe("EVAL");
    expect(receivedCommands[0]?.[2]).toBe("1");
    expect(receivedCommands[0]?.[3]).toBe("rl:default:test:127.0.0.1");
    expect(receivedCommands[0]?.[4]).toBe("60000");
  });

  it("authenticates once per persistent connection and multiplexes EVAL, PING, SET, GET, DEL over 1 socket", async () => {
    const receivedCommands: string[][] = [];
    const kv = new Map<string, string>();
    const server = await startMockRedisServer((commands, socket) => {
      receivedCommands.push(...commands);
      for (const cmd of commands) {
        const op = cmd[0]?.toUpperCase();
        if (op === "AUTH" || op === "SELECT" || op === "QUIT") {
          socket.write("+OK\r\n");
        } else if (op === "EVAL") {
          socket.write("*2\r\n:1\r\n:60000\r\n");
        } else if (op === "PING") {
          socket.write("+PONG\r\n");
        } else if (op === "SET") {
          kv.set(cmd[1] ?? "", cmd[2] ?? "");
          socket.write("+OK\r\n");
        } else if (op === "GET") {
          const val = kv.get(cmd[1] ?? "");
          if (val === undefined) {
            socket.write("$-1\r\n");
          } else {
            socket.write(`$${Buffer.byteLength(val, "utf8")}\r\n${val}\r\n`);
          }
        } else if (op === "DEL") {
          let removed = 0;
          for (const k of cmd.slice(1)) {
            if (kv.delete(k)) {
              removed += 1;
            }
          }
          socket.write(`:${removed}\r\n`);
        }
      }
    });
    cleanups.push(server.close);

    const store = new RedisRateLimitStore(
      `redis://ratelimiter:s%40cret@127.0.0.1:${server.port}/4`,
      500,
    );
    cleanups.push(() => store.onModuleDestroy());

    const now = 1_700_000_000_000;
    const [r1, r2, pong] = await Promise.all([
      store.consume("rl:identity:test:user-1", 60_000, now),
      store.consume("rl:identity:test:user-2", 60_000, now),
      store.ping(),
    ]);

    expect(r1).toEqual({ count: 1, resetAt: now + 60_000 });
    expect(r2).toEqual({ count: 1, resetAt: now + 60_000 });
    expect(pong).toBe(true);

    await expect(store.setEx("cache:k1", 300, '{"ok":true}')).resolves.toBe(true);
    await expect(store.get("cache:k1")).resolves.toBe('{"ok":true}');
    await expect(store.del("cache:k1")).resolves.toBe(1);
    await expect(store.get("cache:k1")).resolves.toBeNull();

    // Persistent socket: only 1 TCP handshake + 1 AUTH + 1 SELECT across all commands!
    expect(server.connectionCount()).toBe(1);
    expect(receivedCommands[0]).toEqual(["AUTH", "ratelimiter", "s@cret"]);
    expect(receivedCommands[1]).toEqual(["SELECT", "4"]);
    expect(receivedCommands.filter((c) => c[0] === "AUTH")).toHaveLength(1);
    expect(receivedCommands.filter((c) => c[0] === "SELECT")).toHaveLength(1);

    // Mid-session socket drop automatically reconnects on the next command
    server.dropActiveSockets();
    await new Promise((r) => setTimeout(r, 15));

    await expect(store.ping()).resolves.toBe(true);
    expect(server.connectionCount()).toBe(2);
    expect(receivedCommands.filter((c) => c[0] === "AUTH")).toHaveLength(2);
  });

  it("handles fragmented RESP frames across multiple TCP chunks", async () => {
    const server = await startMockRedisServer((commands, socket) => {
      for (const cmd of commands) {
        if (cmd[0] === "AUTH") {
          socket.write("+O");
          setTimeout(() => {
            if (!socket.destroyed) {
              socket.write("K\r\n");
            }
          }, 10);
        } else if (cmd[0] === "EVAL") {
          const response = Buffer.from("*2\r\n:7\r\n:12500\r\n", "utf8");
          socket.write(response.subarray(0, 5));
          setTimeout(() => {
            if (!socket.destroyed) {
              socket.write(response.subarray(5));
            }
          }, 15);
        }
      }
    });
    cleanups.push(server.close);

    const store = new RedisRateLimitStore(`redis://:pass@127.0.0.1:${server.port}`, 500);
    cleanups.push(() => store.onModuleDestroy());

    const now = 1_700_000_000_000;
    const result = await store.consume("rl:default:frag", 60_000, now);

    expect(result).toEqual({ count: 7, resetAt: now + 12_500 });
  });

  it("fails open returning null and records fallback metrics on RESP error, timeout, refusal, or invalid URL", async () => {
    const metrics = new MetricsRegistryService();

    const errServer = await startMockRedisServer((_commands, socket) => {
      socket.write("-WRONGPASS invalid username-password pair\r\n");
    });
    cleanups.push(errServer.close);

    const slowServer = await startMockRedisServer(() => {
      // Intentionally never reply to trigger socket timeout
    });
    cleanups.push(slowServer.close);

    const errStore = new RedisRateLimitStore(
      `redis://:bad@127.0.0.1:${errServer.port}`,
      500,
      metrics,
    );
    cleanups.push(() => errStore.onModuleDestroy());
    await expect(errStore.consume("rl:k", 60_000)).resolves.toBeNull();

    const slowStore = new RedisRateLimitStore(`redis://127.0.0.1:${slowServer.port}`, 60, metrics);
    cleanups.push(() => slowStore.onModuleDestroy());
    await expect(slowStore.consume("rl:k", 60_000)).resolves.toBeNull();

    const closedServer = await startMockRedisServer(() => {});
    const closedPort = closedServer.port;
    await closedServer.close();
    const refusedStore = new RedisRateLimitStore(`redis://127.0.0.1:${closedPort}`, 200, metrics);
    cleanups.push(() => refusedStore.onModuleDestroy());
    await expect(refusedStore.consume("rl:k", 60_000)).resolves.toBeNull();

    expect(metrics.getSnapshot().redisRateLimitFallbacks).toBe(3);

    const emptyStore = new RedisRateLimitStore("");
    await expect(emptyStore.consume("rl:k", 60_000)).resolves.toBeNull();
    await expect(emptyStore.ping()).resolves.toBe(true);

    const invalidStore = new RedisRateLimitStore("http://127.0.0.1:6379");
    await expect(invalidStore.consume("rl:k", 60_000)).resolves.toBeNull();
  });
});
