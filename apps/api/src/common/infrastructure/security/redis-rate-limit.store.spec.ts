import * as net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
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
): Promise<{ port: number; close: () => Promise<void> }> {
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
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
      socket.write("*2\r\n:3\r\n:45000\r\n");
    });
    cleanups.push(server.close);

    const store = new RedisRateLimitStore(`redis://127.0.0.1:${server.port}`, 500);
    const now = 1_700_000_000_000;
    const result = await store.consume("rl:default:test:127.0.0.1", 60_000, now);

    expect(result).toEqual({ count: 3, resetAt: now + 45_000 });
    expect(receivedCommands).toHaveLength(1);
    expect(receivedCommands[0]?.[0]).toBe("EVAL");
    expect(receivedCommands[0]?.[2]).toBe("1");
    expect(receivedCommands[0]?.[3]).toBe("rl:default:test:127.0.0.1");
    expect(receivedCommands[0]?.[4]).toBe("60000");
  });

  it("pipelines AUTH (username/password) and SELECT when specified in URL", async () => {
    const receivedCommands: string[][] = [];
    const server = await startMockRedisServer((commands, socket) => {
      receivedCommands.push(...commands);
      socket.write("+OK\r\n+OK\r\n*2\r\n:1\r\n:60000\r\n");
    });
    cleanups.push(server.close);

    const store = new RedisRateLimitStore(
      `redis://ratelimiter:s%40cret@127.0.0.1:${server.port}/4`,
      500,
    );
    const now = 1_700_000_000_000;
    const result = await store.consume("rl:identity:test:user-1", 60_000, now);

    expect(result).toEqual({ count: 1, resetAt: now + 60_000 });
    expect(receivedCommands[0]).toEqual(["AUTH", "ratelimiter", "s@cret"]);
    expect(receivedCommands[1]).toEqual(["SELECT", "4"]);
    expect(receivedCommands[2]?.[0]).toBe("EVAL");
  });

  it("handles fragmented RESP frames across multiple TCP chunks", async () => {
    const server = await startMockRedisServer((_commands, socket) => {
      const response = Buffer.from("+OK\r\n*2\r\n:7\r\n:12500\r\n", "utf8");
      socket.write(response.subarray(0, 7));
      setTimeout(() => {
        if (!socket.destroyed) {
          socket.write(response.subarray(7));
        }
      }, 15);
    });
    cleanups.push(server.close);

    const store = new RedisRateLimitStore(`redis://:pass@127.0.0.1:${server.port}`, 500);
    const now = 1_700_000_000_000;
    const result = await store.consume("rl:default:frag", 60_000, now);

    expect(result).toEqual({ count: 7, resetAt: now + 12_500 });
  });

  it("fails open returning null on RESP error, timeout, connection refusal, or invalid URL", async () => {
    const errServer = await startMockRedisServer((_commands, socket) => {
      socket.write("-WRONGPASS invalid username-password pair\r\n");
    });
    cleanups.push(errServer.close);

    const slowServer = await startMockRedisServer(() => {
      // Intentionally never reply to trigger socket timeout
    });
    cleanups.push(slowServer.close);

    const errStore = new RedisRateLimitStore(`redis://:bad@127.0.0.1:${errServer.port}`, 500);
    await expect(errStore.consume("rl:k", 60_000)).resolves.toBeNull();

    const slowStore = new RedisRateLimitStore(`redis://127.0.0.1:${slowServer.port}`, 60);
    await expect(slowStore.consume("rl:k", 60_000)).resolves.toBeNull();

    const closedServer = await startMockRedisServer(() => {});
    const closedPort = closedServer.port;
    await closedServer.close();
    const refusedStore = new RedisRateLimitStore(`redis://127.0.0.1:${closedPort}`, 200);
    await expect(refusedStore.consume("rl:k", 60_000)).resolves.toBeNull();

    const emptyStore = new RedisRateLimitStore("");
    await expect(emptyStore.consume("rl:k", 60_000)).resolves.toBeNull();

    const invalidStore = new RedisRateLimitStore("http://127.0.0.1:6379");
    await expect(invalidStore.consume("rl:k", 60_000)).resolves.toBeNull();
  });
});
