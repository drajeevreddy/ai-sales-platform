"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard, StatCardGrid } from "@/components/shared/stat-card";
import { TimeSeriesChart } from "@/components/shared/timeseries-chart";
import { ErrorState } from "@/components/ui/error-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { api } from "@/lib/api";
import type { AnalyticsOverview, TimeSeriesPoint } from "@/lib/types";
import { formatDuration, formatNumber, formatPercent, titleCase } from "@/lib/utils";

type SeriesMetric = "leads" | "messages" | "calls";

const RANGES = [
  { days: 7, label: "Last 7 days" },
  { days: 30, label: "Last 30 days" },
  { days: 90, label: "Last 90 days" },
] as const;

function isoDaysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

export default function AnalyticsPage() {
  const [metric, setMetric] = React.useState<SeriesMetric>("leads");
  const [range, setRange] = React.useState<number>(30);

  const from = isoDaysAgo(range);
  const to = isoDaysAgo(0);

  const overview = useQuery<AnalyticsOverview>({
    queryKey: ["analytics-overview", range],
    queryFn: () => api.get<AnalyticsOverview>("/analytics/overview", { from, to }),
  });

  const timeseries = useQuery<{ points: TimeSeriesPoint[] }>({
    queryKey: ["analytics-timeseries", metric, range],
    queryFn: () =>
      api.get<{ points: TimeSeriesPoint[] }>("/analytics/timeseries", { metric, from, to }),
  });

  const data = overview.data;
  const loading = overview.isPending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Every metric is derived from persisted records for the selected period."
        actions={
          <>
            <Select
              aria-label="Metric"
              value={metric}
              onChange={(event) => setMetric(event.target.value as SeriesMetric)}
              className="w-40"
            >
              <option value="leads">Leads</option>
              <option value="messages">Messages</option>
              <option value="calls">Calls</option>
            </Select>
            <Select
              aria-label="Date range"
              value={String(range)}
              onChange={(event) => setRange(Number(event.target.value))}
              className="w-40"
            >
              {RANGES.map((option) => (
                <option key={option.days} value={option.days}>
                  {option.label}
                </option>
              ))}
            </Select>
          </>
        }
      />

      {overview.isError ? (
        <ErrorState
          error={overview.error}
          retry={() => {
            void overview.refetch();
          }}
        />
      ) : (
        <>
          <StatCardGrid>
            <StatCard
              label="Leads"
              loading={loading}
              value={formatNumber(data?.leads.total)}
              hint={
                data
                  ? `${formatNumber(data.leads.qualified)} qualified · avg score ${data.leads.avgScore}`
                  : undefined
              }
            />
            <StatCard
              label="Messages"
              loading={loading}
              value={formatNumber(data?.outreach.sent)}
              hint={
                data
                  ? `${formatPercent(data.outreach.replyRate)} replies · ${formatNumber(data.outreach.unsubscribes)} opt-outs`
                  : undefined
              }
            />
            <StatCard
              label="Calls"
              loading={loading}
              value={formatNumber(data?.calls.initiated)}
              hint={
                data
                  ? `${formatNumber(data.calls.connected)} connected · avg ${formatDuration(data.calls.avgDurationSec)}`
                  : undefined
              }
            />
            <StatCard
              label="Agents"
              loading={loading}
              value={formatNumber(data?.agents.executions)}
              hint={data ? `${formatPercent(data.agents.successRate)} success rate` : undefined}
            />
          </StatCardGrid>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{titleCase(metric)} over time</CardTitle>
            </CardHeader>
            <CardContent>
              <TimeSeriesChart points={timeseries.data?.points} label={metric} />
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Lead funnel</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {!loading && data && data.funnel.length > 0 ? (
                  data.funnel.map((stage) => {
                    const max = Math.max(...data.funnel.map((f) => f.count), 1);
                    return (
                      <div key={stage.stage}>
                        <div className="mb-1 flex items-center justify-between text-sm">
                          <span>{titleCase(stage.stage)}</span>
                          <span className="font-medium tabular-nums">
                            {formatNumber(stage.count)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-muted">
                          <div
                            className="h-2 rounded-full bg-primary"
                            style={{ width: `${Math.max((stage.count / max) * 100, 2)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    No funnel data for this period yet.
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Pipeline</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-md border p-3">
                  <p className="text-xs text-muted-foreground">Open value</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums">
                    {formatNumber(data?.pipeline.openValue)}
                  </p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-xs text-muted-foreground">Won value</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums">
                    {formatNumber(data?.pipeline.wonValue)}
                  </p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-xs text-muted-foreground">Won</p>
                  <p className="mt-1 tabular-nums">{formatNumber(data?.pipeline.wonCount)}</p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-xs text-muted-foreground">Lost</p>
                  <p className="mt-1 tabular-nums">{formatNumber(data?.pipeline.lostCount)}</p>
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
