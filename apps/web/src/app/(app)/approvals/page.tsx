"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ClipboardCheck, X } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyRow, EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DecideDialog } from "@/components/shared/confirm-dialog";
import { ApiError, api } from "@/lib/api";
import { usePermissions } from "@/lib/use-permissions";
import type { ApprovalCard, ApprovalDecision, ApprovalDetail, Paginated } from "@/lib/types";
import { formatDate, titleCase } from "@/lib/utils";

export default function ApprovalsPage() {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canDecide = can("approvals:decide");

  const [tab, setTab] = React.useState("PENDING");
  const [decideTarget, setDecideTarget] = React.useState<{
    id: string;
    decision: "APPROVED" | "REJECTED";
  } | null>(null);
  const [detailId, setDetailId] = React.useState<string | null>(null);

  const approvals = useQuery<Paginated<ApprovalCard>>({
    queryKey: ["approvals", tab],
    queryFn: () => api.get<Paginated<ApprovalCard>>("/approvals", { status: tab }),
  });

  const decide = useMutation({
    mutationFn: ({
      id,
      decision,
      comment,
    }: {
      id: string;
      decision: string;
      comment: string;
    }) => api.post(`/approvals/${id}/decide`, { decision, comment: comment || undefined }),
    onSuccess: () => {
      toast.success("Decision recorded", {
        description: "The workflow resumes automatically when applicable.",
      });
      void queryClient.invalidateQueries({ queryKey: ["approvals"] });
      void queryClient.invalidateQueries({ queryKey: ["approval", detailId] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Decision failed");
    },
  });

  const items = approvals.data?.items ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approvals"
        description="Human approval requests raised by the agents. Every decision is attributable and audited."
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="PENDING">Pending</TabsTrigger>
          <TabsTrigger value="DECIDED">Decided</TabsTrigger>
        </TabsList>
        <TabsContent value={tab} className="space-y-4">
          {approvals.isPending ? (
            <TableSkeleton rows={4} cols={5} />
          ) : approvals.isError ? (
            <ErrorState
              error={approvals.error}
              retry={() => {
                void approvals.refetch();
              }}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={ClipboardCheck}
              title={tab === "PENDING" ? "Nothing awaiting approval" : "No decisions yet"}
              description={
                tab === "PENDING"
                  ? "Approval requests appear here when a policy requires sign-off before a protected action."
                  : undefined
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Action</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Requested</TableHead>
                  <TableHead>Expires</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((approval) => (
                  <TableRow key={approval.id}>
                    <TableCell className="font-medium">
                      <button
                        type="button"
                        className="text-primary hover:underline"
                        onClick={() => setDetailId(approval.id)}
                      >
                        {titleCase(approval.actionType)}
                      </button>
                      {approval.payloadSummary ? (
                        <span className="block max-w-xs truncate text-xs text-muted-foreground">
                          {approval.payloadSummary}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="max-w-64">
                      {approval.reason ?? "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(approval.createdAt)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {approval.expiresAt ? formatDate(approval.expiresAt) : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      {approval.status === "PENDING" ? (
                        canDecide ? (
                          <div className="flex justify-end gap-1">
                            <Button
                              size="sm"
                              onClick={() =>
                                setDecideTarget({ id: approval.id, decision: "APPROVED" })
                              }
                            >
                              <Check aria-hidden="true" /> Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setDecideTarget({ id: approval.id, decision: "REJECTED" })
                              }
                            >
                              <X aria-hidden="true" /> Reject
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            approvals:decide required
                          </span>
                        )
                      ) : (
                        <Badge
                          variant={approval.status === "APPROVED" ? "success" : "destructive"}
                        >
                          {titleCase(approval.status)}
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {items.length === 0 ? (
                  <EmptyRow colSpan={5} label="Nothing to show" />
                ) : null}
              </TableBody>
            </Table>
          )}
        </TabsContent>
      </Tabs>

      <DecideDialog
        open={decideTarget !== null}
        onOpenChange={(open) => !open && setDecideTarget(null)}
        decision={decideTarget?.decision ?? "APPROVED"}
        loading={decide.isPending}
        onDecide={(comment) => {
          if (decideTarget) {
            decide.mutate({
              id: decideTarget.id,
              decision: decideTarget.decision,
              comment,
            });
          }
          setDecideTarget(null);
        }}
      />

      <ApprovalDetailDialog id={detailId} onClose={() => setDetailId(null)} />
    </div>
  );
}

function ApprovalDetailDialog({
  id,
  onClose,
}: {
  id: string | null;
  onClose: () => void;
}) {
  const detail = useQuery<ApprovalDetail>({
    queryKey: ["approval", id],
    queryFn: () => api.get<ApprovalDetail>(`/approvals/${id}`),
    enabled: id !== null,
  });

  const decisions: ApprovalDecision[] = detail.data?.decisions ?? [];

  return (
    <Dialog open={id !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {detail.data ? titleCase(detail.data.actionType) : "Approval"}
          </DialogTitle>
          <DialogDescription>
            {detail.data?.reason ?? "No reason recorded"}
          </DialogDescription>
        </DialogHeader>
        {detail.isPending ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Loading…</p>
        ) : detail.isError ? (
          <p className="text-sm text-destructive">Could not load details.</p>
        ) : (
          <div className="space-y-4">
            {detail.data?.payloadSummary ? (
              <p className="rounded-md border bg-muted/50 p-3 text-sm">
                {detail.data.payloadSummary}
              </p>
            ) : null}
            <div>
              <p className="mb-2 text-sm font-medium">Decision history</p>
              {decisions.length === 0 ? (
                <p className="text-sm text-muted-foreground">No decisions yet.</p>
              ) : (
                <ul className="space-y-2">
                  {decisions.map((decision) => (
                    <li key={decision.id} className="rounded-md border p-3 text-sm">
                      <div className="flex items-center justify-between">
                        <Badge
                          variant={decision.decision === "APPROVED" ? "success" : "destructive"}
                        >
                          {titleCase(decision.decision)}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {formatDate(decision.decidedAt)}
                        </span>
                      </div>
                      {decision.comment ? (
                        <p className="mt-1">{decision.comment}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
