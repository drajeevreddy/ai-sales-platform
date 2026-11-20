"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pause, Play, XCircle } from "lucide-react";
import { toast } from "sonner";
import { ErrorState } from "@/components/ui/error-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ApiError, api } from "@/lib/api";
import { usePermissions } from "@/lib/use-permissions";
import type { WorkflowDetail } from "@/lib/types";
import { formatDate, formatTime, titleCase, toDisplayText } from "@/lib/utils";

function statusVariant(status: string): "success" | "warning" | "destructive" | "info" | "secondary" {
  if (status === "COMPLETED") return "success";
  if (status === "PAUSED") return "warning";
  if (status === "FAILED") return "destructive";
  if (status === "RUNNING") return "info";
  return "secondary";
}

export default function WorkflowDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canManage = can("settings:manage");

  const workflow = useQuery<WorkflowDetail>({
    queryKey: ["workflow", id],
    queryFn: () => api.get<WorkflowDetail>(`/workflows/${id}`),
    enabled: id.length > 0,
  });

  const lifecycle = useMutation({
    mutationFn: (action: "pause" | "resume" | "cancel") =>
      api.post(`/workflows/${id}/${action}`),
    onSuccess: (_data, action) => {
      toast.success(`Workflow ${action}d`);
      void queryClient.invalidateQueries({ queryKey: ["workflow", id] });
      void queryClient.invalidateQueries({ queryKey: ["workflows"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Action failed");
    },
  });

  const [cancelOpen, setCancelOpen] = React.useState(false);
  const data = workflow.data;
  if (!data) return null;

  if (workflow.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (workflow.isError) {
    return (
      <ErrorState
        error={workflow.error}
        retry={() => {
          void workflow.refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <Link
        href="/workflows"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to workflows
      </Link>

      <PageHeader
        title={titleCase(data.workflowKey)}
        description={`Execution ${data.id} · subject ${data.subjectId}`}
        actions={
          canManage && data.status === "RUNNING" ? (
            <Button
              variant="outline"
              onClick={() => lifecycle.mutate("pause")}
              disabled={lifecycle.isPending}
            >
              <Pause aria-hidden="true" /> Pause
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={statusVariant(data.status)}>{titleCase(data.status)}</Badge>
        {data.currentStep ? (
          <Badge variant="outline">Step: {titleCase(data.currentStep)}</Badge>
        ) : null}
        <span className="text-sm text-muted-foreground">
          Started {formatDate(data.startedAt)}
        </span>
        {canManage && data.status === "PAUSED" ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => lifecycle.mutate("resume")}
            disabled={lifecycle.isPending}
          >
            <Play aria-hidden="true" /> Resume
          </Button>
        ) : null}
        {canManage && ["RUNNING", "PAUSED"].includes(data.status) ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setCancelOpen(true)}
            title="Cancel this execution — it cannot be resumed afterwards"
          >
            <XCircle aria-hidden="true" /> Cancel
          </Button>
        ) : null}
      </div>

      {data.error ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {data.error}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Timeline</CardTitle>
        </CardHeader>
        <CardContent>
          {data.events.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No events recorded yet.
            </p>
          ) : (
            <ol className="relative space-y-4 border-l pl-4">
              {data.events.map((event) => (
                <li key={event.id} className="relative">
                  <span
                    aria-hidden="true"
                    className={`absolute -left-[21px] top-1.5 size-2.5 rounded-full ${
                      event.type.includes("FAILED") || event.type === "ERROR"
                        ? "bg-destructive"
                        : event.type.includes("COMPLETED")
                          ? "bg-primary"
                          : "bg-muted-foreground"
                    }`}
                  />
                  <p className="text-sm font-medium">
                    {titleCase(event.step ?? event.type)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {titleCase(event.type)} · {formatDate(event.createdAt)}
                  </p>
                  {toDisplayText(event.detail) ? (
                    <p className="mt-1 text-sm">{toDisplayText(event.detail)}</p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Timers</CardTitle>
        </CardHeader>
        <CardContent>
          {data.timers.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No timers scheduled.
            </p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.timers.map((timer) => (
                <li
                  key={timer.id}
                  className="flex items-center justify-between rounded-md border p-3"
                >
                  <span>
                    {timer.payload?.resumeStep
                      ? titleCase(timer.payload.resumeStep)
                      : "Timer"}
                  </span>
                  <span className="text-muted-foreground">
                    {timer.firedAt ? "Fired" : timer.cancelledAt ? "Cancelled" : "Due"}{" "}
                    {formatDate(timer.fireAt)} · {formatTime(timer.fireAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel workflow"
        description="Pending timers are dropped and the execution cannot be resumed."
        confirmLabel="Cancel workflow"
        destructive
        loading={lifecycle.isPending}
        onConfirm={() => {
          lifecycle.mutate("cancel");
          setCancelOpen(false);
        }}
      />
    </div>
  );
}
