"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, UserRoundCog } from "lucide-react";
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
import type { CallDetail } from "@/lib/types";
import { formatDate, formatDuration, titleCase, toDisplayText } from "@/lib/utils";

export default function CallDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canWrite = can("calls:write");

  const call = useQuery<CallDetail>({
    queryKey: ["call", id],
    queryFn: async () => {
      const raw = await api.get<CallDetail>(`/calls/${id}`);
      // The API uses callEvents / qualificationResults; normalise them here so
      // the rest of the page can use the stable CallDetail shape.
      return {
        ...raw,
        events: raw.callEvents ?? [],
        qualification: raw.qualificationResults?.[0] ?? null,
      };
    },
    enabled: id.length > 0,
  });

  const handoff = useMutation({
    mutationFn: () => api.post(`/calls/${id}/handoff`),
    onSuccess: () => {
      toast.success("Handoff requested", {
        description: "A team member has been notified to take over.",
      });
      void queryClient.invalidateQueries({ queryKey: ["call", id] });
      void queryClient.invalidateQueries({ queryKey: ["calls"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Handoff failed");
    },
  });

  const [handoffOpen, setHandoffOpen] = React.useState(false);

  const data = call.data;
  if (!data) return null;

  if (call.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (call.isError) {
    return (
      <ErrorState
        error={call.error}
        retry={() => {
          void call.refetch();
        }}
      />
    );
  }

  const leadLabel =
    !data.lead || typeof data.lead === "string"
    ? "Lead removed"
    : (data.lead.contactName ?? data.lead.companyName ?? "Unknown lead");

  return (
    <div className="space-y-6">
      <Link
        href="/voice-calls"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to calls
      </Link>

      <PageHeader
        title={leadLabel}
        description={`Call ${data.id}`}
        actions={
          canWrite && data.status !== "COMPLETED" && data.status !== "FAILED" ? (
            <Button variant="outline" onClick={() => setHandoffOpen(true)}>
              <UserRoundCog aria-hidden="true" /> Handoff to human
            </Button>
          ) : null
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Summary</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">Status</p>
              <Badge
                variant={
                  data.status === "COMPLETED" || data.status === "CONNECTED"
                    ? "success"
                    : data.status === "FAILED"
                      ? "destructive"
                      : "info"
                }
                className="mt-1"
              >
                {titleCase(data.status)}
              </Badge>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Outcome</p>
              <p className="mt-1">{data.outcome ? titleCase(data.outcome) : "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Duration</p>
              <p className="mt-1 tabular-nums">{formatDuration(data.durationSec)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Started</p>
              <p className="mt-1">{formatDate(data.startedAt ?? data.createdAt)}</p>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Qualification</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {data.qualification ? (
              <>
                <p>
                  <span className="text-muted-foreground">Intent:</span>{" "}
                  {data.qualification.intent ?? "—"}
                </p>
                <p>
                  <span className="text-muted-foreground">Budget:</span>{" "}
                  {data.qualification.budget ?? "—"}
                </p>
                <p>
                  <span className="text-muted-foreground">Timeline:</span>{" "}
                  {data.qualification.timeline ?? "—"}
                </p>
                {data.qualification.answers ? (
                  <pre className="max-h-40 overflow-auto rounded-md bg-muted p-3 text-xs">
                    {JSON.stringify(data.qualification.answers, null, 2)}
                  </pre>
                ) : null}
              </>
            ) : (
              <p className="py-4 text-center text-muted-foreground">
                No qualification recorded for this call yet.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Events</CardTitle>
          </CardHeader>
          <CardContent>
            {data.events.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                No events recorded.
              </p>
            ) : (
              <ol className="space-y-3">
                {data.events.map((event) => (
                  <li key={event.id} className="flex gap-3 text-sm">
                    <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
                    <div>
                      <p>{titleCase(event.type)}</p>
                      {toDisplayText(event.detail) ? (
                        <p className="text-xs text-muted-foreground">
                          {toDisplayText(event.detail)}
                        </p>
                      ) : null}
                      <p className="text-xs text-muted-foreground">
                        {formatDate(event.occurredAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Transcript</CardTitle>
          </CardHeader>
          <CardContent>
            {data.transcript ? (
              <p className="whitespace-pre-wrap text-sm">{data.transcript}</p>
            ) : (
              <p className="py-4 text-center text-sm text-muted-foreground">
                No transcript available yet.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={handoffOpen}
        onOpenChange={setHandoffOpen}
        title="Hand off to a human"
        description="The call will be marked for human takeover and your team will be notified."
        confirmLabel="Request handoff"
        loading={handoff.isPending}
        onConfirm={() => {
          handoff.mutate();
          setHandoffOpen(false);
        }}
      />
    </div>
  );
}
