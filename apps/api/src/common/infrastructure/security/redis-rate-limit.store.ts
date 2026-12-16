import * as net from "node:net";
import * as tls from "node:tls";
import { URL } from "node:url";
import { Inject, Injectable, Logger, type OnModuleDestroy, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { MetricsRegistryService } from "../observability/metrics-registry.service.js";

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

interface QueuedCommand {
  readonly resolve: (value: RespValue) => void;
  readonly reject: (reason: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

const DEFAULT_SOCKET_TIMEOUT_MS = 1_500;
const FALLBACK_WARN_INTERVAL_MS = 30_000;
export const REDIS_SOCKET_TIMEOUT_MS = Symbol("REDIS_SOCKET_TIMEOUT_MS");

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

function redactSecrets(message: string): string {
  return message.replace(/rediss?:\/\/[^\s@]+@/gi, "redis://[REDACTED]@");
}

/**
 * Persistent, pipelined RESP client for rate limiting, health readiness, and fail-open L2 caching.
 * Reuses a single authenticated TCP/TLS socket per pod with automatic reconnect and zero npm deps.
 */
@Injectable()
export class RedisRateLimitStore implements OnModuleDestroy {
  private readonly logger = new Logger(RedisRateLimitStore.name);
  private readonly redisUrl: string;
  private readonly target: RedisConnectionTarget | null;
  private readonly socketTimeoutMs: number;

  private activeSocket: net.Socket | null = null;
  private connectPromise: Promise<net.Socket> | null = null;
  private pendingQueue: QueuedCommand[] = [];
  private recvBuffer: Buffer = Buffer.alloc(0);
  private destroyed = false;
  private lastWarnAtMs = 0;

  constructor(
    @Optional() @Inject(ConfigService) configServiceOrUrl?: ConfigService | string,
    @Optional() @Inject(REDIS_SOCKET_TIMEOUT_MS) socketTimeoutMs = DEFAULT_SOCKET_TIMEOUT_MS,
    @Optional() private readonly metricsRegistry?: MetricsRegistryService,
  ) {
    if (typeof configServiceOrUrl === "string") {
      this.redisUrl = configServiceOrUrl.trim();
    } else if (configServiceOrUrl && typeof configServiceOrUrl.get === "function") {
      this.redisUrl = (configServiceOrUrl.get<string>("REDIS_URL") ?? "").trim();
    } else {
      this.redisUrl = "";
    }
    this.target = parseRedisTarget(this.redisUrl);
    this.socketTimeoutMs = socketTimeoutMs;
    if (!this.target) {
      try {
        this.metricsRegistry?.recordRedisAvailability("not_configured");
      } catch {
        // Isolate telemetry failure.
      }
    }
  }

  isConfigured(): boolean {
    return this.target !== null;
  }

  async consume(key: string, ttlMs: number, now = Date.now()): Promise<RedisConsumeResult | null> {
    if (!this.target) {
      return null;
    }

    const effectiveTtlMs = Math.max(1, Math.floor(ttlMs));
    try {
      const reply = await this.sendCommand(
        ["EVAL", INCREMENT_WITH_TTL_LUA, "1", key, String(effectiveTtlMs)],
        this.socketTimeoutMs,
      );
      if (reply.kind !== "array" || !reply.value) {
        this.recordFallback("Unexpected EVAL reply shape");
        return null;
      }

      const count = parseNumericRespItem(reply.value[0]);
      const remainingTtlMs = parseNumericRespItem(reply.value[1]);
      if (count === null || remainingTtlMs === null || !Number.isFinite(count) || count < 1) {
        this.recordFallback("Invalid EVAL numeric payload");
        return null;
      }

      return {
        count: Math.floor(count),
        resetAt: now + Math.max(1, Math.floor(remainingTtlMs)),
      };
    } catch (error) {
      this.recordFallback(error instanceof Error ? error.message : "Redis command failed");
      return null;
    }
  }

  async ping(timeoutMs = this.socketTimeoutMs): Promise<boolean> {
    if (!this.target) {
      return true;
    }
    try {
      const reply = await this.sendCommand(["PING"], timeoutMs);
      const ok =
        (reply.kind === "simple" && reply.value.toUpperCase() === "PONG") ||
        (reply.kind === "bulk" && reply.value?.toUpperCase() === "PONG");
      try {
        this.metricsRegistry?.recordRedisAvailability(ok ? "up" : "down");
      } catch {
        // Isolate telemetry failure.
      }
      return ok;
    } catch (error) {
      this.recordFallback(error instanceof Error ? error.message : "Redis PING failed");
      return false;
    }
  }

  async get(key: string): Promise<string | null> {
    if (!this.target) {
      return null;
    }
    try {
      const reply = await this.sendCommand(["GET", key], this.socketTimeoutMs);
      return reply.kind === "bulk" ? reply.value : null;
    } catch (error) {
      this.recordFallback(error instanceof Error ? error.message : "Redis GET failed");
      return null;
    }
  }

  async setEx(key: string, ttlSeconds: number, value: string): Promise<boolean> {
    if (!this.target) {
      return false;
    }
    const effectiveTtl = Math.max(1, Math.floor(ttlSeconds));
    try {
      const reply = await this.sendCommand(
        ["SET", key, value, "EX", String(effectiveTtl)],
        this.socketTimeoutMs,
      );
      return reply.kind === "simple" && reply.value === "OK";
    } catch (error) {
      this.recordFallback(error instanceof Error ? error.message : "Redis SETEX failed");
      return false;
    }
  }

  async del(...keys: string[]): Promise<number> {
    if (!this.target || keys.length === 0) {
      return 0;
    }
    try {
      const reply = await this.sendCommand(["DEL", ...keys], this.socketTimeoutMs);
      return reply.kind === "integer" ? reply.value : 0;
    } catch (error) {
      this.recordFallback(error instanceof Error ? error.message : "Redis DEL failed");
      return 0;
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.destroyed = true;
    const sock = this.activeSocket;
    this.teardownSocket(new Error("RedisRateLimitStore shutting down."));
    if (sock && !sock.destroyed) {
      try {
        sock.end(encodeRespCommand(["QUIT"]));
      } catch {
        sock.destroy();
      }
    }
  }

  private recordFallback(reason: string): void {
    try {
      this.metricsRegistry?.recordRedisFallback();
      if (this.target) {
        this.metricsRegistry?.recordRedisAvailability("down");
      }
    } catch {
      // Isolate telemetry failure.
    }
    const now = Date.now();
    if (now - this.lastWarnAtMs >= FALLBACK_WARN_INTERVAL_MS && this.target) {
      this.lastWarnAtMs = now;
      this.logger.warn(
        `Redis transport fallback activated [host=${this.target.host}:${this.target.port}, reason=${redactSecrets(reason)}].`,
      );
    }
  }

  private async sendCommand(args: readonly string[], timeoutMs: number): Promise<RespValue> {
    if (this.destroyed || !this.target) {
      throw new Error("Redis connection is unavailable.");
    }

    const socket = await this.ensureConnected(timeoutMs);

    return new Promise<RespValue>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.teardownSocket(new Error("Redis command timed out."));
      }, timeoutMs);
      timer.unref?.();

      const entry: QueuedCommand = {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
        timer,
      };

      this.pendingQueue.push(entry);
      try {
        socket.write(encodeRespCommand(args));
      } catch (err) {
        this.teardownSocket(err instanceof Error ? err : new Error("Redis socket write failed."));
      }
    });
  }

  private async ensureConnected(timeoutMs: number): Promise<net.Socket> {
    if (this.activeSocket && !this.activeSocket.destroyed) {
      return this.activeSocket;
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    const target = this.target!;
    this.connectPromise = new Promise<net.Socket>((resolve, reject) => {
      let handshakeDone = false;
      let handshakeBuf: Buffer = Buffer.alloc(0);

      const handshakeCommands: string[][] = [];
      if (target.password.length > 0) {
        handshakeCommands.push(
          target.username.length > 0
            ? ["AUTH", target.username, target.password]
            : ["AUTH", target.password],
        );
      }
      if (target.db > 0) {
        handshakeCommands.push(["SELECT", String(target.db)]);
      }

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

      socket.setKeepAlive(true, 15_000);

      const connectTimer = setTimeout(() => {
        if (!handshakeDone) {
          socket.destroy();
          reject(new Error("Redis connection handshake timed out."));
        }
      }, timeoutMs);
      connectTimer.unref?.();

      const failHandshake = (err: Error): void => {
        if (handshakeDone) {
          return;
        }
        handshakeDone = true;
        clearTimeout(connectTimer);
        socket.removeAllListeners();
        socket.destroy();
        reject(err);
      };

      const completeHandshake = (remainingBuffer: Buffer): void => {
        if (handshakeDone) {
          return;
        }
        handshakeDone = true;
        clearTimeout(connectTimer);
        socket.removeAllListeners();

        this.activeSocket = socket;
        this.recvBuffer = remainingBuffer;
        this.attachRuntimeListeners(socket);
        if (this.recvBuffer.length > 0) {
          this.drainRecvBuffer();
        }
        resolve(socket);
      };

      socket.once(target.tls ? "secureConnect" : "connect", () => {
        if (handshakeCommands.length === 0) {
          completeHandshake(Buffer.alloc(0));
          return;
        }
        socket.write(Buffer.concat(handshakeCommands.map(encodeRespCommand)));
      });

      socket.on("data", (chunk: Buffer) => {
        if (handshakeDone) {
          return;
        }
        handshakeBuf = handshakeBuf.length === 0 ? chunk : Buffer.concat([handshakeBuf, chunk]);
        try {
          let offset = 0;
          let count = 0;
          while (count < handshakeCommands.length) {
            const parsed = parseRespValue(handshakeBuf, offset);
            if (!parsed) {
              return;
            }
            if (parsed.value.kind === "error") {
              failHandshake(new Error(`Redis handshake rejected: ${parsed.value.value}`));
              return;
            }
            offset = parsed.nextOffset;
            count += 1;
          }
          completeHandshake(handshakeBuf.subarray(offset));
        } catch (err) {
          failHandshake(err instanceof Error ? err : new Error("Invalid Redis handshake frame."));
        }
      });

      socket.once("error", (err) => {
        failHandshake(err instanceof Error ? err : new Error("Redis socket connect error."));
      });
      socket.once("close", () => {
        failHandshake(new Error("Redis socket closed during handshake."));
      });
      socket.once("end", () => {
        failHandshake(new Error("Redis socket ended during handshake."));
      });
    }).finally(() => {
      this.connectPromise = null;
    });

    return this.connectPromise;
  }

  private attachRuntimeListeners(socket: net.Socket): void {
    socket.on("data", (chunk: Buffer) => {
      this.recvBuffer =
        this.recvBuffer.length === 0 ? chunk : Buffer.concat([this.recvBuffer, chunk]);
      this.drainRecvBuffer();
    });

    socket.once("error", (err) => {
      this.teardownSocket(err instanceof Error ? err : new Error("Redis socket error."));
    });
    socket.once("close", () => {
      this.teardownSocket(new Error("Redis socket closed."));
    });
    socket.once("end", () => {
      this.teardownSocket(new Error("Redis socket ended by peer."));
    });
  }

  private drainRecvBuffer(): void {
    try {
      let offset = 0;
      while (this.pendingQueue.length > 0) {
        const parsed = parseRespValue(this.recvBuffer, offset);
        if (!parsed) {
          break;
        }
        offset = parsed.nextOffset;
        const head = this.pendingQueue.shift()!;
        if (parsed.value.kind === "error") {
          head.reject(new Error(`Redis error: ${parsed.value.value}`));
        } else {
          head.resolve(parsed.value);
        }
      }
      if (offset > 0) {
        this.recvBuffer =
          offset >= this.recvBuffer.length ? Buffer.alloc(0) : this.recvBuffer.subarray(offset);
      }
    } catch (err) {
      this.teardownSocket(err instanceof Error ? err : new Error("Malformed RESP frame."));
    }
  }

  private teardownSocket(reason: Error): void {
    const sock = this.activeSocket;
    this.activeSocket = null;
    this.recvBuffer = Buffer.alloc(0);
    if (sock) {
      sock.removeAllListeners();
      if (!sock.destroyed) {
        sock.destroy();
      }
    }
    const inflight = this.pendingQueue.splice(0);
    for (const item of inflight) {
      clearTimeout(item.timer);
      item.reject(reason);
    }
  }
}
