"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Workflow as WorkflowIcon } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiError, api } from "@/lib/api";
import { usePermissions } from "@/lib/use-permissions";
import type { LeadCard, Paginated, WorkflowCard } from "@/lib/types";
import { formatDate, formatNumber, titleCase } from "@/lib/utils";

const STATUSES = ["RUNNING", "PAUSED", "COMPLETED", "FAILED", "CANCELLED"] as const;

function statusVariant(status: string): "success" | "warning" | "destructive" | "info" | "secondary" {
  if (status === "COMPLETED") return "success";
  if (status === "PAUSED") return "warning";
  if (status === "FAILED") return "destructive";
  if (status === "RUNNING") return "info";
  return "secondary";
}

export default function WorkflowsPage() {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canManage = can("settings:manage");

  const [status, setStatus] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [startOpen, setStartOpen] = React.useState(false);

  const workflows = useQuery<Paginated<WorkflowCard>>({
    queryKey: ["workflows", { status, page }],
    queryFn: () =>
      api.get<Paginated<WorkflowCard>>("/workflows", {
        status: status || undefined,
        page,
        pageSize: 15,
      }),
  });

  const leads = useQuery<Paginated<LeadCard>>({
    queryKey: ["leads", "for-funnel-picker"],
    queryFn: () => api.get<Paginated<LeadCard>>("/leads", { page: 1, pageSize: 100 }),
    enabled: canManage,
  });

  const tick = useMutation({
    mutationFn: () => api.post("/workflows/tick"),
    onSuccess: () => {
      toast.success("Due timers processed");
      void queryClient.invalidateQueries({ queryKey: ["workflows"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Tick failed");
    },
  });

  const items = workflows.data?.items ?? [];
  const pageCount = workflows.data?.pageCount ?? 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workflows"
        description="Durable executions owned by the orchestrator — retries, timers, and approval pauses."
        actions={
          <>
            {canManage ? (
              <Button
                variant="outline"
                onClick={() => tick.mutate()}
                disabled={tick.isPending}
                title="Process timers that are due now (normally runs every 30s)"
              >
                <Play aria-hidden="true" /> Run timers
              </Button>
            ) : null}
            {canManage ? (
              <Button onClick={() => setStartOpen(true)}>
                <WorkflowIcon aria-hidden="true" /> Start lead funnel
              </Button>
            ) : null}
          </>
        }
      />

      <Select
        aria-label="Filter workflows by status"
        value={status}
        onChange={(event) => {
          setStatus(event.target.value);
          setPage(1);
        }}
        className="w-44"
      >
        <option value="">All statuses</option>
        {STATUSES.map((option) => (
          <option key={option} value={option}>
            {titleCase(option)}
          </option>
        ))}
      </Select>

      {workflows.isPending ? (
        <TableSkeleton rows={5} cols={5} />
      ) : workflows.isError ? (
        <ErrorState
          error={workflows.error}
          retry={() => {
            void workflows.refetch();
          }}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={WorkflowIcon}
          title={status ? `No ${titleCase(status)} workflows` : "No workflow executions yet"}
          description="Start a lead funnel or run an agent to create an execution."
        />
      ) : (
        <>
          <p className="text-sm text-muted-foreground" role="status">
            {formatNumber(workflows.data?.total)} executions
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Workflow</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Current step</TableHead>
                <TableHead>Started</TableHead>
                <TableHead>Error</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((workflow) => (
                <TableRow key={workflow.id}>
                  <TableCell className="font-medium">
                    <Link
                      href={`/workflows/${workflow.id}`}
                      className="text-primary hover:underline"
                    >
                      {titleCase(workflow.workflowKey)}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      Subject {workflow.subjectId.slice(0, 8)}…
                    </span>
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusVariant(workflow.status)}>
                      {titleCase(workflow.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>{workflow.currentStep ? titleCase(workflow.currentStep) : "—"}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(workflow.startedAt)}
                  </TableCell>
                  <TableCell className="max-w-48 truncate text-xs text-destructive">
                    {workflow.error ?? "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {pageCount > 1 ? (
            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {page} of {pageCount}
              </span>
              <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          ) : null}
        </>
      )}

      <StartFunnelDialog
        open={startOpen}
        onOpenChange={setStartOpen}
        leads={leads.data?.items ?? []}
      />
    </div>
  );
}

function StartFunnelDialog({
  open,
  onOpenChange,
  leads,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leads: LeadCard[];
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [leadId, setLeadId] = React.useState("");

  React.useEffect(() => {
    if (open) setLeadId("");
  }, [open]);

  const start = useMutation({
    mutationFn: () =>
      api.post<{ execution: { id: string } }>("/workflows/lead-funnel/start", { leadId }),
    onSuccess: (result) => {
      toast.success("Lead funnel started");
      onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: ["workflows"] });
      router.push(`/workflows/${result.execution.id}`);
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Could not start workflow");
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Start lead funnel</DialogTitle>
          <DialogDescription>
            Runs qualification → outreach → calling → CRM sync as one durable
            execution.
          </DialogDescription>
        </DialogHeader>
        <Select
          aria-label="Lead"
          value={leadId}
          onChange={(event) => setLeadId(event.target.value)}
        >
          <option value="">Choose a lead…</option>
          {leads.map((lead) => (
            <option key={lead.id} value={lead.id}>
              {lead.companyName} — {lead.contactName ?? "no contact"}
            </option>
          ))}
        </Select>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => start.mutate()}
            disabled={start.isPending || leadId.length === 0}
            title={leadId.length === 0 ? "Choose a lead first" : undefined}
          >
            {start.isPending ? "Starting…" : "Start"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
