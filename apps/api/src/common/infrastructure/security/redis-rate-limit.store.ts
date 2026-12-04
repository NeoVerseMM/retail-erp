import * as net from "node:net";
import * as tls from "node:tls";
import { URL } from "node:url";
import { Inject, Injectable, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export interface RedisConsumeResult {
  readonly count: number;
  readonly resetAt: number;
}

interface RedisConnectionTarget {
  readonly tls: boolean;
  readonly host: string;
  readonly port: number;
  readonly username: string;
  readonly password: string;
  readonly db: number;
}

type RespValue =
  | { readonly kind: "simple"; readonly value: string }
  | { readonly kind: "error"; readonly value: string }
  | { readonly kind: "integer"; readonly value: number }
  | { readonly kind: "bulk"; readonly value: string | null }
  | { readonly kind: "array"; readonly value: readonly RespValue[] | null };

const DEFAULT_SOCKET_TIMEOUT_MS = 1_500;
const REDIS_SOCKET_TIMEOUT_MS = Symbol("REDIS_SOCKET_TIMEOUT_MS");

const INCREMENT_WITH_TTL_LUA = [
  "local count = redis.call('INCR', KEYS[1])",
  "if count == 1 then",
  "  redis.call('PEXPIRE', KEYS[1], ARGV[1])",
  "  return {count, tonumber(ARGV[1])}",
  "end",
  "local ttl = redis.call('PTTL', KEYS[1])",
  "if ttl < 0 then",
  "  redis.call('PEXPIRE', KEYS[1], ARGV[1])",
  "  ttl = tonumber(ARGV[1])",
  "end",
  "return {count, ttl}",
].join("\n");

function parseRedisTarget(redisUrl: string): RedisConnectionTarget | null {
  const trimmed = redisUrl.trim();
  if (trimmed.length === 0) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "redis:" && parsed.protocol !== "rediss:") {
    return null;
  }

  const rawHost = parsed.hostname;
  const host = rawHost.startsWith("[") && rawHost.endsWith("]") ? rawHost.slice(1, -1) : rawHost;
  if (host.length === 0) {
    return null;
  }

  const port = parsed.port.length > 0 ? Number(parsed.port) : 6379;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return null;
  }

  const dbPath = parsed.pathname.replace(/^\/+/, "");
  let db = 0;
  if (dbPath.length > 0) {
    if (!/^\d+$/.test(dbPath)) {
      return null;
    }
    db = Number(dbPath);
  }

  return {
    tls: parsed.protocol === "rediss:",
    host,
    port,
    username: parsed.username ? decodeURIComponent(parsed.username) : "",
    password: parsed.password ? decodeURIComponent(parsed.password) : "",
    db,
  };
}

function encodeRespCommand(args: readonly string[]): Buffer {
  const parts: Buffer[] = [Buffer.from(`*${args.length}\r\n`, "utf8")];
  for (const arg of args) {
    const valueBuf = Buffer.from(arg, "utf8");
    parts.push(
      Buffer.from(`$${valueBuf.length}\r\n`, "utf8"),
      valueBuf,
      Buffer.from("\r\n", "utf8"),
    );
  }
  return Buffer.concat(parts);
}

function parseRespValue(
  buf: Buffer,
  offset: number,
): { readonly value: RespValue; readonly nextOffset: number } | null {
  if (offset >= buf.length) {
    return null;
  }

  const lineEnd = buf.indexOf("\r\n", offset);
  if (lineEnd === -1) {
    return null;
  }

  const prefix = buf[offset];
  const header = buf.toString("utf8", offset + 1, lineEnd);

  switch (prefix) {
    case 0x2b: // '+'
      return { value: { kind: "simple", value: header }, nextOffset: lineEnd + 2 };
    case 0x2d: // '-'
      return { value: { kind: "error", value: header }, nextOffset: lineEnd + 2 };
    case 0x3a: {
      // ':'
      const parsedInt = Number(header);
      if (!Number.isFinite(parsedInt)) {
        throw new Error(`Invalid RESP integer: ${header}`);
      }
      return { value: { kind: "integer", value: parsedInt }, nextOffset: lineEnd + 2 };
    }
    case 0x24: {
      // '$'
      const byteLength = Number(header);
      if (!Number.isInteger(byteLength) || byteLength < -1) {
        throw new Error(`Invalid RESP bulk length: ${header}`);
      }
      if (byteLength === -1) {
        return { value: { kind: "bulk", value: null }, nextOffset: lineEnd + 2 };
      }
      const dataStart = lineEnd + 2;
      const dataEnd = dataStart + byteLength;
      if (buf.length < dataEnd + 2) {
        return null;
      }
      return {
        value: { kind: "bulk", value: buf.toString("utf8", dataStart, dataEnd) },
        nextOffset: dataEnd + 2,
      };
    }
    case 0x2a: {
      // '*'
      const count = Number(header);
      if (!Number.isInteger(count) || count < -1) {
        throw new Error(`Invalid RESP array length: ${header}`);
      }
      if (count === -1) {
        return { value: { kind: "array", value: null }, nextOffset: lineEnd + 2 };
      }
      let cursor = lineEnd + 2;
      const items: RespValue[] = [];
      for (let i = 0; i < count; i += 1) {
        const item = parseRespValue(buf, cursor);
        if (!item) {
          return null;
        }
        items.push(item.value);
        cursor = item.nextOffset;
      }
      return { value: { kind: "array", value: items }, nextOffset: cursor };
    }
    default:
      throw new Error(`Unsupported RESP type prefix: ${String(prefix)}`);
  }
}

function parseNumericRespItem(item: RespValue | undefined): number | null {
  if (!item) {
    return null;
  }
  if (item.kind === "integer") {
    return item.value;
  }
  if (item.kind === "bulk" && item.value !== null) {
    const num = Number(item.value);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

@Injectable()
export class RedisRateLimitStore {
  private readonly redisUrl: string;
  private readonly socketTimeoutMs: number;

  constructor(
    @Optional() @Inject(ConfigService) configServiceOrUrl?: ConfigService | string,
    @Optional() @Inject(REDIS_SOCKET_TIMEOUT_MS) socketTimeoutMs = DEFAULT_SOCKET_TIMEOUT_MS,
  ) {
    if (typeof configServiceOrUrl === "string") {
      this.redisUrl = configServiceOrUrl.trim();
    } else if (configServiceOrUrl && typeof configServiceOrUrl.get === "function") {
      this.redisUrl = (configServiceOrUrl.get<string>("REDIS_URL") ?? "").trim();
    } else {
      this.redisUrl = "";
    }
    this.socketTimeoutMs = socketTimeoutMs;
  }

  async consume(key: string, ttlMs: number, now = Date.now()): Promise<RedisConsumeResult | null> {
    const target = parseRedisTarget(this.redisUrl);
    if (!target) {
      return null;
    }

    const effectiveTtlMs = Math.max(1, Math.floor(ttlMs));
    const commands: string[][] = [];
    if (target.password.length > 0) {
      commands.push(
        target.username.length > 0
          ? ["AUTH", target.username, target.password]
          : ["AUTH", target.password],
      );
    }
    if (target.db > 0) {
      commands.push(["SELECT", String(target.db)]);
    }
    commands.push(["EVAL", INCREMENT_WITH_TTL_LUA, "1", key, String(effectiveTtlMs)]);

    const payload = Buffer.concat(commands.map(encodeRespCommand));

    return new Promise<RedisConsumeResult | null>((resolve) => {
      let settled = false;
      let recvBuffer: Buffer = Buffer.alloc(0);

      const socket = target.tls
        ? tls.connect({
            host: target.host,
            port: target.port,
            servername: net.isIP(target.host) === 0 ? target.host : undefined,
          })
        : net.createConnection({
            host: target.host,
            port: target.port,
          });

      const finish = (result: RedisConsumeResult | null): void => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        socket.removeAllListeners();
        socket.destroy();
        resolve(result);
      };

      const timer = setTimeout(() => {
        finish(null);
      }, this.socketTimeoutMs);
      timer.unref?.();

      socket.setTimeout(this.socketTimeoutMs, () => {
        finish(null);
      });

      const sendPipeline = (): void => {
        if (!settled) {
          socket.write(payload);
        }
      };

      socket.once(target.tls ? "secureConnect" : "connect", sendPipeline);

      socket.on("data", (chunk: Buffer) => {
        if (settled) {
          return;
        }
        recvBuffer = recvBuffer.length === 0 ? chunk : Buffer.concat([recvBuffer, chunk]);

        try {
          const replies: RespValue[] = [];
          let offset = 0;
          while (replies.length < commands.length) {
            const parsed = parseRespValue(recvBuffer, offset);
            if (!parsed) {
              return;
            }
            if (parsed.value.kind === "error") {
              finish(null);
              return;
            }
            replies.push(parsed.value);
            offset = parsed.nextOffset;
          }

          const evalReply = replies[replies.length - 1];
          if (!evalReply || evalReply.kind !== "array" || !evalReply.value) {
            finish(null);
            return;
          }

          const count = parseNumericRespItem(evalReply.value[0]);
          const remainingTtlMs = parseNumericRespItem(evalReply.value[1]);
          if (count === null || remainingTtlMs === null || !Number.isFinite(count) || count < 1) {
            finish(null);
            return;
          }

          finish({
            count: Math.floor(count),
            resetAt: now + Math.max(1, Math.floor(remainingTtlMs)),
          });
        } catch {
          finish(null);
        }
      });

      socket.on("error", () => finish(null));
      socket.on("close", () => finish(null));
    });
  }
}
