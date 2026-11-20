import { Injectable } from "@nestjs/common";

export interface LatencyMetricsSnapshot {
  readonly uptimeSeconds: number;
  readonly memoryRssMb: number;
  readonly totalRequests: number;
  readonly serverErrors: number;
  readonly slowRequests: number;
  readonly overallP50Ms: number;
  readonly overallP95Ms: number;
  readonly overallP99Ms: number;
  readonly posCheckoutCount: number;
  readonly posCheckoutP95Ms: number;
  readonly posCheckoutAvgMs: number;
}

function computePercentile(samples: readonly number[], percentile: number): number {
  if (samples.length === 0) {
    return 0;
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.ceil((percentile / 100) * sorted.length) - 1;
  const idx = Math.max(0, Math.min(sorted.length - 1, rank));
  return Number((sorted[idx] ?? 0).toFixed(2));
}

function computeAverage(samples: readonly number[]): number {
  if (samples.length === 0) {
    return 0;
  }
  const sum = samples.reduce((acc, v) => acc + v, 0);
  return Number((sum / samples.length).toFixed(2));
}

@Injectable()
export class MetricsRegistryService {
  private readonly startedAtMs = Date.now();
  private readonly overallSamples: number[] = [];
  private readonly posCheckoutSamples: number[] = [];
  private totalRequests = 0;
  private serverErrors = 0;
  private slowRequests = 0;
  private posCheckoutCount = 0;

  recordHttpRequest(input: {
    readonly method: string;
    readonly path: string;
    readonly statusCode: number;
    readonly durationMs: number;
  }): void {
    this.totalRequests += 1;
    if (input.statusCode >= 500) {
      this.serverErrors += 1;
    }
    if (input.durationMs >= 250) {
      this.slowRequests += 1;
    }

    this.pushBounded(this.overallSamples, input.durationMs, 2000);

    if (input.method === "POST" && input.path.startsWith("/api/v1/sales/checkout")) {
      this.posCheckoutCount += 1;
      this.pushBounded(this.posCheckoutSamples, input.durationMs, 1000);
    }
  }

  getSnapshot(): LatencyMetricsSnapshot {
    const rssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(2));
    return {
      uptimeSeconds: Math.floor((Date.now() - this.startedAtMs) / 1000),
      memoryRssMb: rssMb,
      totalRequests: this.totalRequests,
      serverErrors: this.serverErrors,
      slowRequests: this.slowRequests,
      overallP50Ms: computePercentile(this.overallSamples, 50),
      overallP95Ms: computePercentile(this.overallSamples, 95),
      overallP99Ms: computePercentile(this.overallSamples, 99),
      posCheckoutCount: this.posCheckoutCount,
      posCheckoutP95Ms: computePercentile(this.posCheckoutSamples, 95),
      posCheckoutAvgMs: computeAverage(this.posCheckoutSamples),
    };
  }

  private pushBounded(target: number[], value: number, limit: number): void {
    target.push(value);
    if (target.length > limit) {
      target.shift();
    }
  }
}
