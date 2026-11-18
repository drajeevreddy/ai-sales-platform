import { Injectable } from "@nestjs/common";

const BUCKETS_MS = [5, 10, 25, 50, 100, 200, 400, 800, 1500, 3000, 5000, 10_000];

interface Histogram {
  buckets: number[]; // cumulative counts per BUCKETS_MS bucket
  count: number;
  sum: number;
}

/**
 * Minimal, dependency-free Prometheus metrics registry.
 *
 * Covers the operational questions that matter for this service: request rate,
 * error rate, and latency by route/status. Intentionally not a full tracing
 * system — see docs/operations.md for the Sentry/OTel integration path.
 */
@Injectable()
export class MetricsService {
  private readonly counters = new Map<string, number>();
  private readonly histograms = new Map<string, Histogram>();
  private readonly startedAt = Date.now();

  increment(name: string, labels: Record<string, string | number> = {}, by = 1): void {
    const key = `${name}{${labelString(labels)}}`;
    this.counters.set(key, (this.counters.get(key) ?? 0) + by);
  }

  observeHttp(route: string, method: string, status: number, durationMs: number): void {
    const key = labelString({ route, method, status: String(status) });
    let hist = this.histograms.get(key);
    if (!hist) {
      hist = { buckets: BUCKETS_MS.map(() => 0), count: 0, sum: 0 };
      this.histograms.set(key, hist);
    }
    hist.count += 1;
    hist.sum += durationMs;
    for (let i = 0; i < BUCKETS_MS.length; i += 1) {
      if (durationMs <= BUCKETS_MS[i]!) hist.buckets[i] = (hist.buckets[i] ?? 0) + 1;
    }
  }

  /** Prometheus text exposition format (version 0.0.4). */
  render(): string {
    const lines: string[] = [];
    lines.push("# HELP platform_uptime_seconds Seconds since this process started");
    lines.push("# TYPE platform_uptime_seconds gauge");
    lines.push(`platform_uptime_seconds ${((Date.now() - this.startedAt) / 1000).toFixed(0)}`);

    lines.push("# HELP platform_metric Generic application counter");
    lines.push("# TYPE platform_metric counter");
    for (const [key, value] of this.counters) {
      lines.push(`${key} ${value}`);
    }

    lines.push("# HELP http_request_duration_ms HTTP request latency in milliseconds");
    lines.push("# TYPE http_request_duration_ms histogram");
    for (const [labels, hist] of this.histograms) {
      for (let i = 0; i < BUCKETS_MS.length; i += 1) {
        lines.push(`http_request_duration_ms_bucket{${labels},le="${BUCKETS_MS[i]}"} ${hist.buckets[i] ?? 0}`);
      }
      lines.push(`http_request_duration_ms_bucket{${labels},le="+Inf"} ${hist.count}`);
      lines.push(`http_request_duration_ms_sum{${labels}} ${hist.sum.toFixed(2)}`);
      lines.push(`http_request_duration_ms_count{${labels}} ${hist.count}`);
    }
    return `${lines.join("\n")}\n`;
  }

  /** Test/ops helper. */
  snapshot(): { counters: Record<string, number>; histograms: number } {
    return { counters: Object.fromEntries(this.counters), histograms: this.histograms.size };
  }
}

function labelString(labels: Record<string, string | number>): string {
  return Object.entries(labels)
    .map(([k, v]) => `${k}="${String(v).replace(/["\\\n]/g, "_")}"`)
    .join(",");
}
