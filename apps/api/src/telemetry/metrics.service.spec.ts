import { MetricsService } from "./metrics.service";

describe("MetricsService", () => {
  it("exposes counter families with matching HELP/TYPE lines", () => {
    const metrics = new MetricsService();
    metrics.increment("http_requests_total", { route: "/api/v1/leads", method: "GET", status: 200 });
    metrics.increment("http_requests_total", { route: "/api/v1/leads", method: "GET", status: 200 });

    const text = metrics.render();
    expect(text).toContain("# TYPE http_requests_total counter");
    expect(text).toContain(
      'http_requests_total{route="/api/v1/leads",method="GET",status="200"} 2',
    );
  });

  it("exposes histogram buckets and a +Inf bucket", () => {
    const metrics = new MetricsService();
    metrics.observeHttp("/api/v1/health", "GET", 200, 12);
    const text = metrics.render();
    expect(text).toContain("# TYPE http_request_duration_ms histogram");
    expect(text).toContain('le="+Inf"} 1');
    expect(text).toContain('http_request_duration_ms_count{route="/api/v1/health",method="GET",status="200"} 1');
  });

  it("escapes label values that would break exposition format", () => {
    const metrics = new MetricsService();
    metrics.increment("security_events_total", { reason: 'quote" and\nnewline' });
    expect(metrics.render()).toContain('reason="quote_ and_newline"');
  });
});
