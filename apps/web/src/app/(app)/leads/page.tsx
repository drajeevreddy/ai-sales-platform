"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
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
import type { LeadCard, LeadImportResult, Paginated } from "@/lib/types";
import { formatDate, formatNumber, titleCase } from "@/lib/utils";

const STATUS_OPTIONS = [
  "NEW",
  "QUALIFIED",
  "DISQUALIFIED",
  "CONTACTED",
  "ENGAGED",
  "MEETING_BOOKED",
  "WON",
  "LOST",
] as const;

const IMPORT_HEADER = "companyName,contactName,email,phone,jobTitle,industry,location,companySize";

interface ImportRow {
  companyName: string;
  contactName?: string;
  email?: string;
  phone?: string;
  jobTitle?: string;
  industry?: string;
  location?: string;
  companySize?: number;
}

function parseCsv(text: string): { rows: ImportRow[]; errors: string[] } {
  const rows: ImportRow[] = [];
  const errors: string[] = [];
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  for (const [index, line] of lines.entries()) {
    // Skip an optional header row.
    if (index === 0 && /^companyname\s*,/i.test(line)) continue;
    const cells = line.split(",").map((cell) => cell.trim());
    const companyName = cells[0] ?? "";
    if (!companyName) {
      errors.push(`Line ${index + 1}: companyName is required`);
      continue;
    }
    const sizeRaw = cells[7] ?? "";
    const companySize = sizeRaw ? Number.parseInt(sizeRaw, 10) : undefined;
    rows.push({
      companyName,
      contactName: cells[1] || undefined,
      email: cells[2] || undefined,
      phone: cells[3] || undefined,
      jobTitle: cells[4] || undefined,
      industry: cells[5] || undefined,
      location: cells[6] || undefined,
      companySize:
        companySize !== undefined && Number.isNaN(companySize) ? undefined : companySize,
    });
  }
  return { rows, errors };
}

export default function LeadsPage() {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canWrite = can("leads:write");

  const [status, setStatus] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [searchInput, setSearchInput] = React.useState("");
  const [sort, setSort] = React.useState("score_desc");
  const [page, setPage] = React.useState(1);
  const [importOpen, setImportOpen] = React.useState(false);

  // Debounce the search input.
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const leads = useQuery<Paginated<LeadCard>>({
    queryKey: ["leads", { status, search, sort, page }],
    queryFn: () =>
      api.get<Paginated<LeadCard>>("/leads", {
        status: status || undefined,
        q: search || undefined,
        sort,
        page,
        pageSize: 20,
      }),
  });

  const importLeads = useMutation({
    mutationFn: (payload: { rows: ImportRow[]; sourceLabel?: string }) =>
      api.post<LeadImportResult>("/leads/import", payload),
    onSuccess: (result) => {
      toast.success(`${result.imported} leads imported`, {
        description:
          result.duplicates.length > 0
            ? `${result.duplicates.length} duplicates were skipped.`
            : undefined,
      });
      setImportOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Import failed");
    },
  });

  const items = leads.data?.items ?? [];
  const total = leads.data?.total ?? 0;
  const pageCount = leads.data?.pageCount ?? 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leads"
        description="Prospects enriched, deduplicated, and scored against your ICP."
        actions={
          <>
            {canWrite ? (
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <Upload aria-hidden="true" /> Import leads
              </Button>
            ) : null}
            <Button
              variant="outline"
              disabled={items.length === 0}
              title={items.length === 0 ? "No leads to export yet" : undefined}
              onClick={() => void api.download("/leads/export", "leads.csv")}
            >
              <Download aria-hidden="true" /> Export CSV
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-end gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label="Search leads"
            placeholder="Search company or contact…"
            className="pl-8"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
        </div>
        <Select
          aria-label="Filter by status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          className="w-44"
        >
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {titleCase(option)}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Sort leads"
          value={sort}
          onChange={(event) => setSort(event.target.value)}
          className="w-44"
        >
          <option value="score_desc">Highest score</option>
          <option value="created_desc">Newest first</option>
        </Select>
      </div>

      {leads.isPending ? (
        <TableSkeleton rows={6} cols={6} />
      ) : leads.isError ? (
        <ErrorState
          error={leads.error}
          retry={() => {
            void leads.refetch();
          }}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Plus}
          title={search || status ? "No leads match these filters" : "No leads yet"}
          description={
            search || status
              ? "Try clearing the search or status filter."
              : canWrite
                ? "Import a CSV to populate your pipeline."
                : "Ask an admin to import leads."
          }
          action={
            canWrite && !search && !status ? (
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <Upload aria-hidden="true" /> Import leads
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <p className="text-sm text-muted-foreground" role="status">
            {formatNumber(total)} leads
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Score</TableHead>
                <TableHead>ICP</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((lead) => (
                <TableRow key={lead.id}>
                  <TableCell className="font-medium">
                    <Link
                      href={`/leads/${lead.id}`}
                      className="text-primary hover:underline"
                    >
                      {lead.companyName}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {lead.contactName ?? "—"}
                    {lead.email ? (
                      <span className="block text-xs text-muted-foreground">
                        {lead.email}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        lead.status === "QUALIFIED" || lead.status === "WON"
                          ? "success"
                          : lead.status === "LOST" || lead.status === "DISQUALIFIED"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {titleCase(lead.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {lead.score}
                  </TableCell>
                  <TableCell>
                    <Badge variant={lead.icpMatch ? "success" : "outline"}>
                      {lead.icpMatch ? "Match" : "No match"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {lead.source ?? "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(lead.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {pageCount > 1 ? (
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {page} of {pageCount}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pageCount}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </>
      )}

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        loading={importLeads.isPending}
        onImport={(rows, sourceLabel) => importLeads.mutate({ rows, sourceLabel })}
      />
    </div>
  );
}

function ImportDialog({
  open,
  onOpenChange,
  onImport,
  loading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImport: (rows: ImportRow[], sourceLabel?: string) => void;
  loading: boolean;
}) {
  const [csv, setCsv] = React.useState("");
  const [sourceLabel, setSourceLabel] = React.useState("");
  const [errors, setErrors] = React.useState<string[]>([]);

  React.useEffect(() => {
    if (open) {
      setCsv("");
      setSourceLabel("");
      setErrors([]);
    }
  }, [open]);

  function submit(): void {
    const parsed = parseCsv(csv);
    setErrors(parsed.errors);
    if (parsed.rows.length === 0) return;
    onImport(parsed.rows, sourceLabel || undefined);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Import leads</DialogTitle>
          <DialogDescription>
            Paste CSV rows. The first column is the company name; duplicates are
            detected and skipped.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field
            label="CSV rows"
            htmlFor="import-csv"
            hint={`One lead per line: ${IMPORT_HEADER}`}
          >
            <Textarea
              id="import-csv"
              rows={7}
              value={csv}
              onChange={(event) => setCsv(event.target.value)}
              placeholder={`${IMPORT_HEADER}\nAcme Ltd,Jane Doe,jane@acme.com,+44 20 5555 0101,CTO,Software,London,120`}
              className="font-mono text-xs"
            />
          </Field>
          <Field
            label="Source label (optional)"
            htmlFor="import-source"
            hint="Recorded as the lead source, e.g. “Tradeshow list March”."
          >
            <Input
              id="import-source"
              value={sourceLabel}
              onChange={(event) => setSourceLabel(event.target.value)}
            />
          </Field>
          {errors.length > 0 ? (
            <ul className="list-inside list-disc rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">
              {errors.slice(0, 5).map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={loading || csv.trim().length === 0}>
            {loading ? "Importing…" : "Import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
