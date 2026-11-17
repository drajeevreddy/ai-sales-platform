"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { ScrollText } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyRow, EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import { usePermissions } from "@/lib/use-permissions";
import type { AuditLogDto, Paginated } from "@/lib/types";
import { formatDate } from "@/lib/utils";

export default function AuditPage() {
  const { can } = usePermissions();
  const canRead = can("audit:read");

  const [page, setPage] = React.useState(1);

  const logs = useQuery<Paginated<AuditLogDto>>({
    queryKey: ["audit-logs", page],
    queryFn: () =>
      api.get<Paginated<AuditLogDto>>("/organisations/current/audit-logs", {
        page,
        pageSize: 25,
      }),
    enabled: canRead,
  });

  if (!canRead) {
    return (
      <div className="space-y-6">
        <PageHeader title="Audit Log" />
        <EmptyState
          icon={ScrollText}
          title="Audit log is restricted"
          description="Viewing the audit log requires the audit:read permission (typically OWNER or ADMIN)."
        />
      </div>
    );
  }

  const items = logs.data?.items ?? [];
  const pageCount = logs.data?.pageCount ?? 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Log"
        description="Consequential actions across the organisation: who, what, when, and from where."
      />

      {logs.isPending ? (
        <TableSkeleton rows={8} cols={5} />
      ) : logs.isError ? (
        <ErrorState
          error={logs.error}
          retry={() => {
            void logs.refetch();
          }}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No audit entries yet"
          description="Actions like approvals, agent toggles, and member changes will be recorded here."
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Resource</TableHead>
                <TableHead>IP</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((log) => (
                <TableRow key={log.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatDate(log.createdAt)}
                  </TableCell>
                  <TableCell>
                    {log.actorType === "USER"
                      ? (log.actorLabel ?? "user")
                      : `system (${log.actorType.toLowerCase()})`}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{log.action}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {log.resourceType
                      ? `${log.resourceType}${log.resourceId ? ` · ${log.resourceId.slice(0, 8)}…` : ""}`
                      : "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {log.ipAddress ?? "—"}
                  </TableCell>
                </TableRow>
              ))}
              {items.length === 0 ? <EmptyRow colSpan={5} label="No entries" /> : null}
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
    </div>
  );
}
