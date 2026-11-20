"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Bot, Phone, Users, ClipboardCheck, Workflow } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard, StatCardGrid } from "@/components/shared/stat-card";
import { TimeSeriesChart } from "@/components/shared/timeseries-chart";
import { ErrorState } from "@/components/ui/error-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select } from "@/components/ui/select";
import { api } from "@/lib/api";
import type { AnalyticsOverview, TimeSeriesPoint, ApprovalCard, WorkflowCard, Paginated } from "@/lib/types";
import { formatNumber, formatPercent, formatDate, titleCase } from "@/lib/utils";

type SeriesMetric = "leads" | "messages" | "calls";

function isoDaysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

export default function OverviewPage() {
  const [metric, setMetric] = React.useState<SeriesMetric>("leads");
  const [range, setRange] = React.useState(30);

  const from = isoDaysAgo(range);
  const to = isoDaysAgo(0);

  const overview = useQuery<AnalyticsOverview>({
    queryKey: ["analytics-overview", range],
    queryFn: () => api.get<AnalyticsOverview>("/analytics/overview", { from, to }),
  });

  const timeseries = useQuery<{ points: TimeSeriesPoint[] }>({
    queryKey: ["analytics-timeseries", metric, range],
    queryFn: () =>
      api.get<{ points: TimeSeriesPoint[] }>("/analytics/timeseries", {
        metric,
        from,
        to,
      }),
  });

  const approvals = useQuery<Paginated<ApprovalCard>>({
    queryKey: ["approvals", "PENDING"],
    queryFn: () => api.get<Paginated<ApprovalCard>>("/approvals", { status: "PENDING" }),
  });

  const workflows = useQuery<Paginated<WorkflowCard>>({
    queryKey: ["workflows", "RUNNING"],
    queryFn: () => api.get<Paginated<WorkflowCard>>("/workflows", { status: "RUNNING" }),
  });

  const data = overview.data;
  const loading = overview.isPending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description="Live metrics for the selected organisation, computed from persisted records."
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
              label="Total leads"
              loading={loading}
              value={formatNumber(data?.leads.total)}
              hint={data ? `${formatNumber(data.leads.qualified)} qualified` : undefined}
            />
            <StatCard
              label="Messages sent"
              loading={loading}
              value={formatNumber(data?.outreach.sent)}
              hint={
                data
                  ? `${formatPercent(data.outreach.replyRate)} reply rate`
                  : undefined
              }
            />
            <StatCard
              label="Calls initiated"
              loading={loading}
              value={formatNumber(data?.calls.initiated)}
              hint={
                data ? `${formatNumber(data.calls.connected)} connected` : undefined
              }
            />
            <StatCard
              label="Pipeline value"
              loading={loading}
              value={data ? formatNumber(data.pipeline.openValue) : "—"}
              hint={
                data
                  ? `${formatNumber(data.pipeline.wonCount)} won · ${formatNumber(data.pipeline.lostCount)} lost`
                  : undefined
              }
            />
          </StatCardGrid>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle className="text-base">Activity</CardTitle>
                <div className="flex gap-2">
                  <Select
                    aria-label="Metric"
                    value={metric}
                    onChange={(event) => setMetric(event.target.value as SeriesMetric)}
                    className="h-8 w-32"
                  >
                    <option value="leads">Leads</option>
                    <option value="messages">Messages</option>
                    <option value="calls">Calls</option>
                  </Select>
                  <Select
                    aria-label="Range"
                    value={String(range)}
                    onChange={(event) => setRange(Number(event.target.value))}
                    className="h-8 w-32"
                  >
                    <option value="7">Last 7 days</option>
                    <option value="30">Last 30 days</option>
                    <option value="90">Last 90 days</option>
                  </Select>
                </div>
              </CardHeader>
              <CardContent>
                <TimeSeriesChart points={timeseries.data?.points} label={metric} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Lead funnel</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="h-8 w-full" />
                  ))
                ) : data && data.funnel.length > 0 ? (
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
                    No funnel data yet. Import leads to get started.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ClipboardCheck className="size-4" aria-hidden="true" /> Pending
                  approvals
                </CardTitle>
                <Link
                  href="/approvals"
                  className="flex items-center gap-1 text-sm text-primary hover:underline"
                >
                  View all <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {approvals.isPending ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-12 w-full" />
                  ))
                ) : approvals.isError ? (
                  <p className="text-sm text-muted-foreground">
                    Could not load approvals.
                  </p>
                ) : (approvals.data?.items ?? []).length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    Nothing awaiting approval.
                  </p>
                ) : (
                  (approvals.data?.items ?? []).slice(0, 5).map((approval) => (
                    <div
                      key={approval.id}
                      className="rounded-md border p-3 text-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{titleCase(approval.actionType)}</span>
                        <Badge variant="warning">{titleCase(approval.status)}</Badge>
                      </div>
                      {approval.payloadSummary ? (
                        <p className="mt-1 line-clamp-2 text-muted-foreground">
                          {approval.payloadSummary}
                        </p>
                      ) : null}
                      <p className="mt-1 text-xs text-muted-foreground">
                        Requested {formatDate(approval.createdAt)}
                      </p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Workflow className="size-4" aria-hidden="true" /> Active workflows
                </CardTitle>
                <Link
                  href="/workflows"
                  className="flex items-center gap-1 text-sm text-primary hover:underline"
                >
                  View all <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {workflows.isPending ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-12 w-full" />
                  ))
                ) : workflows.isError ? (
                  <p className="text-sm text-muted-foreground">
                    Could not load workflows.
                  </p>
                ) : (workflows.data?.items ?? []).length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    No running workflows. Start one from a lead or an agent.
                  </p>
                ) : (
                  (workflows.data?.items ?? []).slice(0, 5).map((workflow) => (
                    <Link
                      key={workflow.id}
                      href={`/workflows/${workflow.id}`}
                      className="block rounded-md border p-3 text-sm hover:bg-accent"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{titleCase(workflow.workflowKey)}</span>
                        <Badge variant="info">{titleCase(workflow.status)}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Step: {workflow.currentStep ?? "—"} · started{" "}
                        {formatDate(workflow.startedAt)}
                      </p>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <QuickLink href="/leads" icon={Users} label="Import & qualify leads" />
            <QuickLink href="/campaigns" icon={Bot} label="Launch an outreach campaign" />
            <QuickLink href="/voice-calls" icon={Phone} label="Place a sandbox call" />
          </div>
        </>
      )}
    </div>
  );
}

function QuickLink({
  href,
  icon: Icon,
  label,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between rounded-lg border p-4 text-sm font-medium hover:bg-accent"
    >
      <span className="flex items-center gap-2">
        <Icon className="size-4 text-primary" aria-hidden="true" /> {label}
      </span>
      <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}
