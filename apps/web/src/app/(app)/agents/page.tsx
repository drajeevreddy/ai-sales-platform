"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Select } from "@/components/ui/select";
import { ApiError, api } from "@/lib/api";
import { usePermissions } from "@/lib/use-permissions";
import type { AgentCard, LeadCard } from "@/lib/types";
import type { Paginated } from "@/lib/types";
import { formatDate, formatNumber, formatPercent } from "@/lib/utils";

export default function AgentsPage() {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canManage = can("settings:manage");
  const canRun = can("leads:read");

  const agents = useQuery<AgentCard[]>({
    queryKey: ["agents"],
    queryFn: () => api.get<AgentCard[]>("/agents"),
  });

  // /leads returns a Paginated envelope, not a bare array. Treating it as an
  // array made this page crash with "map is not a function".
  const leads = useQuery<Paginated<LeadCard>>({
    queryKey: ["leads", "for-run-picker"],
    queryFn: () =>
      api.get<Paginated<LeadCard>>("/leads", {
        page: 1,
        pageSize: 50,
        sort: "created_desc",
      }),
    enabled: canRun,
  });

  const toggle = useMutation({
    mutationFn: ({ type, enable }: { type: string; enable: boolean }) =>
      api.post(`/agents/${type}/${enable ? "enable" : "disable"}`),
    // Update the cache immediately so the switch animates on click instead of
    // waiting for a round trip; roll back if the API rejects the change.
    onMutate: async ({ type, enable }) => {
      await queryClient.cancelQueries({ queryKey: ["agents"] });
      const previous = queryClient.getQueryData<AgentCard[]>(["agents"]);
      queryClient.setQueryData<AgentCard[]>(["agents"], (old) =>
        old?.map((agent) =>
          agent.type === type
            ? {
                ...agent,
                enabled: enable,
                status: enable ? "Active" : "Disabled",
              }
            : agent,
        ),
      );
      return { previous };
    },
    onSuccess: (_data, variables) => {
      toast.success(`Agent ${variables.enable ? "enabled" : "disabled"}`);
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
    },
    onError: (error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(["agents"], context.previous);
      toast.error(error instanceof ApiError ? error.message : "Action failed");
    },
  });

  const run = useMutation({
    mutationFn: ({ type, leadId }: { type: string; leadId?: string }) =>
      api.post(`/agents/${type}/run`, leadId ? { leadId } : undefined),
    onSuccess: () => {
      toast.success("Run started", {
        description: "Check Workflows for the execution.",
      });
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Run failed");
    },
  });

  const [runLead, setRunLead] = React.useState<string>("");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agents"
        description="Four specialised agents coordinate through durable workflows. Toggling and manual runs are audited."
      />

      {agents.isPending ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-56 w-full" />
          ))}
        </div>
      ) : agents.isError ? (
        <ErrorState
          error={agents.error}
          retry={() => {
            void agents.refetch();
          }}
        />
      ) : (agents.data ?? []).length === 0 ? (
        <EmptyState
          icon={Bot}
          title="No agents configured"
          description="Agents appear here once the organisation is set up."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(agents.data ?? []).map((agent) => (
            <Card key={agent.type}>
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">{agent.name}</CardTitle>
                    <CardDescription className="mt-1.5">
                      {agent.description}
                    </CardDescription>
                  </div>
                  <Switch
                    label={`${agent.name} enabled`}
                    checked={agent.enabled}
                    disabled={!canManage || toggle.isPending}
                    disabledReason={
                      canManage
                        ? "Waiting for the current action to finish"
                        : "Requires the settings:manage permission (OWNER or ADMIN role)"
                    }
                    onCheckedChange={(checked) =>
                      toggle.mutate({ type: agent.type, enable: checked })
                    }
                  />
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-3 gap-2 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Status</p>
                  <Badge
                    variant={
                      agent.status === "ACTIVE" ? "success" : agent.status === "ERROR" ? "destructive" : "secondary"
                    }
                    className="mt-1"
                  >
                    {agent.status}
                  </Badge>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Executions</p>
                  <p className="mt-1 font-medium tabular-nums">
                    {formatNumber(agent.executions)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Success rate</p>
                  <p className="mt-1 font-medium tabular-nums">
                    {formatPercent(agent.successRate)}
                  </p>
                </div>
              </CardContent>
              <CardFooter className="justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Last run: {agent.lastExecutionAt ? formatDate(agent.lastExecutionAt) : "never"}
                </p>
                <div className="flex items-center gap-2">
                  {canRun ? (
                    <Select
                      aria-label={`Lead for ${agent.name} run`}
                      value={runLead}
                      onChange={(event) => setRunLead(event.target.value)}
                      className="h-8 w-44"
                      title="Optionally target a specific lead"
                    >
                      <option value="">General run</option>
                      {(leads.data?.items ?? []).map((lead) => (
                        <option key={lead.id} value={lead.id}>
                          {lead.companyName}
                        </option>
                      ))}
                    </Select>
                  ) : null}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!canRun || run.isPending}
                    title={
                      !canRun
                        ? "You do not have permission to trigger agent runs"
                        : undefined
                    }
                    onClick={() =>
                      run.mutate({
                        type: agent.type,
                        leadId: runLead || undefined,
                      })
                    }
                  >
                    {run.isPending ? (
                      <Loader2 className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Play aria-hidden="true" />
                    )}
                    Run
                  </Button>
                </div>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
