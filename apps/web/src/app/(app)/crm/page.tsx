"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderKanban, Link2, ListTodo, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyRow, EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ApiError, api } from "@/lib/api";
import { usePermissions } from "@/lib/use-permissions";
import type {
  CrmConnection,
  CrmProvider,
  DealDto,
  LeadCard,
  Paginated,
  PipelineStage,
  SyncJob,
  TaskDto,
} from "@/lib/types";
import { formatDate, formatNumber, titleCase } from "@/lib/utils";

const PROVIDERS: CrmProvider[] = ["hubspot", "salesforce", "pipedrive", "sandbox"];

function statusVariant(status: string): "success" | "warning" | "destructive" | "info" | "secondary" {
  if (status === "CONNECTED" || status === "SUCCEEDED" || status === "WON") return "success";
  if (status === "PENDING" || status === "RUNNING" || status === "OPEN") return "info";
  if (status === "ERROR" || status === "FAILED" || status === "LOST") return "destructive";
  if (status === "DISCONNECTED" || status === "NEEDS_AUTH") return "warning";
  return "secondary";
}

export default function CrmPage() {
  const { can } = usePermissions();
  const canManage = can("crm:manage");

  return (
    <div className="space-y-6">
      <PageHeader
        title="CRM"
        description="Two-way sync of contacts, companies, deals, and tasks through CRM adapters."
      />
      <Tabs defaultValue="deals">
        <TabsList>
          <TabsTrigger value="deals">Deals</TabsTrigger>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger value="connections">Connections</TabsTrigger>
          <TabsTrigger value="sync">Sync jobs</TabsTrigger>
        </TabsList>
        <TabsContent value="deals">
          <DealsTab canManage={canManage} />
        </TabsContent>
        <TabsContent value="tasks">
          <TasksTab canManage={canManage} />
        </TabsContent>
        <TabsContent value="connections">
          <ConnectionsTab canManage={canManage} />
        </TabsContent>
        <TabsContent value="sync">
          <SyncJobsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function DealsTab({ canManage }: { canManage: boolean }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [stageOpen, setStageOpen] = React.useState(false);

  const deals = useQuery<DealDto[]>({
    queryKey: ["deals", status],
    queryFn: () => api.get<DealDto[]>("/deals", { status: status || undefined }),
  });

  const stages = useQuery<PipelineStage[]>({
    queryKey: ["pipeline-stages"],
    queryFn: () => api.get<PipelineStage[]>("/crm/pipeline-stages"),
  });

  const leads = useQuery<Paginated<LeadCard>>({
    queryKey: ["leads", "for-deal-picker"],
    queryFn: () => api.get<Paginated<LeadCard>>("/leads", { page: 1, pageSize: 100 }),
    enabled: canManage,
  });

  const patchDeal = useMutation({
    mutationFn: ({ id, stageId }: { id: string; stageId: string }) =>
      api.patch(`/deals/${id}`, { stageId }),
    onSuccess: () => {
      toast.success("Deal updated");
      void queryClient.invalidateQueries({ queryKey: ["deals"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Update failed");
    },
  });

  const createStage = useMutation({
    mutationFn: (name: string) => api.post<PipelineStage>("/crm/pipeline-stages", { name }),
    onSuccess: () => {
      toast.success("Stage added");
      setStageOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["pipeline-stages"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Create failed");
    },
  });

  const items = deals.data ?? [];
  const openValue = items
    .filter((deal) => deal.status === "OPEN")
    .reduce((sum, deal) => sum + (deal.value ?? 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select
          aria-label="Filter deals by status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="w-40"
        >
          <option value="">All statuses</option>
          <option value="OPEN">Open</option>
          <option value="WON">Won</option>
          <option value="LOST">Lost</option>
        </Select>
        {items.length > 0 ? (
          <p className="text-sm text-muted-foreground">
            Open value: <strong>{formatNumber(openValue)}</strong>
          </p>
        ) : null}
        {canManage ? (
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setStageOpen(true)}>
              <Plus aria-hidden="true" /> Add stage
            </Button>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus aria-hidden="true" /> New deal
            </Button>
          </div>
        ) : null}
      </div>

      {deals.isPending ? (
        <TableSkeleton rows={4} cols={5} />
      ) : deals.isError ? (
        <ErrorState
          error={deals.error}
          retry={() => {
            void deals.refetch();
          }}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No deals yet"
          description="Deals are created as leads progress through the funnel, or manually below."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Deal</TableHead>
              <TableHead className="text-right">Value</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Stage</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((deal) => {
              const stageName =
                typeof deal.stage === "string" ? deal.stage : (deal.stage?.name ?? null);
              return (
                <TableRow key={deal.id}>
                  <TableCell className="font-medium">{deal.title}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {deal.value !== null
                      ? `${deal.currency ?? ""} ${formatNumber(deal.value)}`.trim()
                      : "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusVariant(deal.status)}>{titleCase(deal.status)}</Badge>
                  </TableCell>
                  <TableCell>
                    {canManage ? (
                      <Select
                        aria-label={`Stage for ${deal.title}`}
                        value={deal.stageId ?? ""}
                        onChange={(event) =>
                          patchDeal.mutate({ id: deal.id, stageId: event.target.value })
                        }
                        disabled={patchDeal.isPending}
                        className="h-8 w-40"
                      >
                        <option value="">—</option>
                        {(stages.data ?? []).map((stage) => (
                          <option key={stage.id} value={stage.id}>
                            {stage.name}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      stageName ?? "—"
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(deal.createdAt)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <CreateDealDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        leads={leads.data?.items ?? []}
      />

      <SimpleInputDialog
        open={stageOpen}
        onOpenChange={setStageOpen}
        title="Add pipeline stage"
        description="Stages order deals from first contact to close."
        label="Stage name"
        placeholder="Proposal sent"
        submitLabel="Add stage"
        loading={createStage.isPending}
        onSubmit={(value) => createStage.mutate(value)}
      />
    </div>
  );
}

function TasksTab({ canManage }: { canManage: boolean }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);

  const tasks = useQuery<TaskDto[]>({
    queryKey: ["tasks", status],
    queryFn: () => api.get<TaskDto[]>("/tasks", { status: status || undefined }),
  });

  const patchTask = useMutation({
    mutationFn: ({ id, taskStatus }: { id: string; taskStatus: string }) =>
      api.patch(`/tasks/${id}`, { status: taskStatus }),
    onSuccess: () => {
      toast.success("Task updated");
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Update failed");
    },
  });

  const items = tasks.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Select
          aria-label="Filter tasks by status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="w-40"
        >
          <option value="">All statuses</option>
          <option value="OPEN">Open</option>
          <option value="DONE">Done</option>
          <option value="CANCELLED">Cancelled</option>
        </Select>
        {canManage ? (
          <Button className="ml-auto" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus aria-hidden="true" /> New task
          </Button>
        ) : null}
      </div>

      {tasks.isPending ? (
        <TableSkeleton rows={3} cols={4} />
      ) : tasks.isError ? (
        <ErrorState
          error={tasks.error}
          retry={() => {
            void tasks.refetch();
          }}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ListTodo}
          title="No tasks"
          description="Tasks created by agents or teammates will appear here."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Task</TableHead>
              <TableHead>Due</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((task) => (
              <TableRow key={task.id}>
                <TableCell>
                  <span className="font-medium">{task.title}</span>
                  {task.description ? (
                    <span className="block text-xs text-muted-foreground">{task.description}</span>
                  ) : null}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {task.dueAt ? formatDate(task.dueAt) : "—"}
                </TableCell>
                <TableCell>
                  <Badge variant={task.status === "DONE" ? "success" : "info"}>
                    {titleCase(task.status)}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  {canManage && task.status !== "DONE" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={patchTask.isPending}
                      onClick={() => patchTask.mutate({ id: task.id, taskStatus: "DONE" })}
                    >
                      Mark done
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
            {items.length === 0 ? <EmptyRow colSpan={4} label="No tasks found" /> : null}
          </TableBody>
        </Table>
      )}

      <CreateTaskDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}

function ConnectionsTab({ canManage }: { canManage: boolean }) {
  const queryClient = useQueryClient();
  const [connectProvider, setConnectProvider] = React.useState<CrmProvider | null>(null);
  const [removeId, setRemoveId] = React.useState<string | null>(null);

  const connections = useQuery<CrmConnection[]>({
    queryKey: ["crm-connections"],
    queryFn: () => api.get<CrmConnection[]>("/crm/connections"),
  });

  const connect = useMutation({
    mutationFn: (provider: CrmProvider) => api.post<CrmConnection>("/crm/connections", { provider }),
    onSuccess: (connection) => {
      toast.success(`${titleCase(connection.provider)} connection created`);
      void queryClient.invalidateQueries({ queryKey: ["crm-connections"] });
      setConnectProvider(null);
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Connect failed");
    },
  });

  const test = useMutation({
    mutationFn: (id: string) =>
      api.post<{ status: string; lastError?: string }>(`/crm/connections/${id}/test`),
    onSuccess: (result) => {
      if (result.status === "CONNECTED") {
        toast.success("Connection test passed");
      } else {
        toast.warning(`Connection test: ${titleCase(result.status)}`, {
          description: result.lastError,
        });
      }
      void queryClient.invalidateQueries({ queryKey: ["crm-connections"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Test failed");
    },
  });

  const items = connections.data ?? [];

  return (
    <div className="space-y-4">
      {canManage ? (
        <div className="flex flex-wrap gap-2">
          {PROVIDERS.filter(
            (provider) => !items.some((connection) => connection.provider === provider),
          ).map((provider) => (
            <Button
              key={provider}
              variant="outline"
              size="sm"
              onClick={() => setConnectProvider(provider)}
            >
              <Link2 aria-hidden="true" /> Connect {titleCase(provider)}
            </Button>
          ))}
        </div>
      ) : null}

      {connections.isPending ? (
        <TableSkeleton rows={2} cols={4} />
      ) : connections.isError ? (
        <ErrorState
          error={connections.error}
          retry={() => {
            void connections.refetch();
          }}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Link2}
          title="No CRM connections"
          description="Connect a CRM to sync contacts, companies, and deals. The sandbox provider needs no credentials."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Provider</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Last sync</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((connection) => (
              <TableRow key={connection.id}>
                <TableCell className="font-medium">{titleCase(connection.provider)}</TableCell>
                <TableCell>
                  <Badge variant={statusVariant(connection.status)}>
                    {titleCase(connection.status)}
                  </Badge>
                  {connection.lastError ? (
                    <span className="mt-1 block text-xs text-destructive">
                      {connection.lastError}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {connection.lastSyncAt ? formatDate(connection.lastSyncAt) : "never"}
                </TableCell>
                <TableCell className="text-right">
                  {canManage ? (
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={test.isPending}
                        onClick={() => test.mutate(connection.id)}
                      >
                        Test
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setRemoveId(connection.id)}
                      >
                        Remove
                      </Button>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Read-only (crm:manage required)
                    </span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <ConfirmDialog
        open={connectProvider !== null}
        onOpenChange={(open) => !open && setConnectProvider(null)}
        title={`Connect ${connectProvider ? titleCase(connectProvider) : ""}`}
        description={
          connectProvider === "sandbox"
            ? "The sandbox CRM runs locally and needs no credentials."
            : "Credentials are configured under Integrations. The connection stays disconnected until a test passes."
        }
        confirmLabel="Connect"
        loading={connect.isPending}
        onConfirm={() => {
          if (connectProvider) connect.mutate(connectProvider);
        }}
      />

      <ConfirmDialog
        open={removeId !== null}
        onOpenChange={(open) => !open && setRemoveId(null)}
        title="Remove connection"
        description="Records already synced remain, but new syncs will stop for this provider."
        confirmLabel="Remove"
        destructive
        onConfirm={() => {
          if (removeId !== null) {
            void api
              .delete(`/crm/connections/${removeId}`)
              .then(() => {
                toast.success("Connection removed");
                void queryClient.invalidateQueries({ queryKey: ["crm-connections"] });
              })
              .catch((error: unknown) => {
                toast.error(error instanceof ApiError ? error.message : "Remove failed");
              });
          }
          setRemoveId(null);
        }}
      />
    </div>
  );
}

function SyncJobsTab() {
  const queryClient = useQueryClient();
  const syncJobs = useQuery<SyncJob[]>({
    queryKey: ["crm-sync-jobs"],
    queryFn: () => api.get<SyncJob[]>("/crm/sync-jobs"),
  });

  const retry = useMutation({
    mutationFn: (id: string) => api.post(`/crm/sync-jobs/${id}/retry`),
    onSuccess: () => {
      toast.success("Job re-queued");
      void queryClient.invalidateQueries({ queryKey: ["crm-sync-jobs"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Retry failed");
    },
  });

  const items = syncJobs.data ?? [];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Sync jobs are queued when a contact, company, or deal is pushed to a CRM.
      </p>
      {syncJobs.isPending ? (
        <TableSkeleton rows={3} cols={5} />
      ) : syncJobs.isError ? (
        <ErrorState
          error={syncJobs.error}
          retry={() => {
            void syncJobs.refetch();
          }}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={RefreshCw}
          title="No sync jobs"
          description="Jobs appear when records are pushed to a connected CRM."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Entity</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Attempts</TableHead>
              <TableHead>Error</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((job) => (
              <TableRow key={job.id}>
                <TableCell>{titleCase(job.entityType)}</TableCell>
                <TableCell>
                  <Badge variant={statusVariant(job.status)}>{titleCase(job.status)}</Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums">{job.attempts ?? 0}</TableCell>
                <TableCell className="max-w-40 truncate text-xs text-destructive">
                  {job.lastError ?? "—"}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {formatDate(job.createdAt)}
                </TableCell>
                <TableCell className="text-right">
                  {job.status === "FAILED" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={retry.isPending}
                      onClick={() => retry.mutate(job.id)}
                    >
                      Retry
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function CreateDealDialog({
  open,
  onOpenChange,
  leads,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leads: LeadCard[];
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = React.useState("");
  const [leadId, setLeadId] = React.useState("");
  const [value, setValue] = React.useState("");
  const [currency, setCurrency] = React.useState("USD");

  React.useEffect(() => {
    if (open) {
      setTitle("");
      setLeadId("");
      setValue("");
    }
  }, [open]);

  const create = useMutation({
    mutationFn: () =>
      api.post<DealDto>("/deals", {
        title: title.trim(),
        leadId: leadId || undefined,
        value: value ? Number.parseFloat(value) : undefined,
        currency: currency || undefined,
      }),
    onSuccess: () => {
      toast.success("Deal created");
      onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: ["deals"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Create failed");
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New deal</DialogTitle>
          <DialogDescription>Optionally link the deal to a lead.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Title" htmlFor="deal-title">
            <Input
              id="deal-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Acme — annual contract"
            />
          </Field>
          <Field label="Lead (optional)" htmlFor="deal-lead">
            <Select
              id="deal-lead"
              value={leadId}
              onChange={(event) => setLeadId(event.target.value)}
            >
              <option value="">No lead</option>
              {leads.map((lead) => (
                <option key={lead.id} value={lead.id}>
                  {lead.companyName}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Value (optional)" htmlFor="deal-value">
              <Input
                id="deal-value"
                type="number"
                min={0}
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
            </Field>
            <Field label="Currency" htmlFor="deal-currency">
              <Select
                id="deal-currency"
                value={currency}
                onChange={(event) => setCurrency(event.target.value)}
              >
                {["USD", "EUR", "GBP", "INR"].map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={create.isPending}>
            Cancel
          </Button>
          <Button
            onClick={() => create.mutate()}
            disabled={create.isPending || title.trim().length === 0}
          >
            {create.isPending ? "Creating…" : "Create deal"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateTaskDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [dueAt, setDueAt] = React.useState("");

  React.useEffect(() => {
    if (open) {
      setTitle("");
      setDescription("");
      setDueAt("");
    }
  }, [open]);

  const create = useMutation({
    mutationFn: () =>
      api.post<TaskDto>("/tasks", {
        title: title.trim(),
        description: description || undefined,
        dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
      }),
    onSuccess: () => {
      toast.success("Task created");
      onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Create failed");
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New task</DialogTitle>
          <DialogDescription>Assigned to you until someone takes it over.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Title" htmlFor="task-title">
            <Input
              id="task-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </Field>
          <Field label="Description (optional)" htmlFor="task-desc">
            <Input
              id="task-desc"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
          <Field label="Due (optional)" htmlFor="task-due">
            <Input
              id="task-due"
              type="datetime-local"
              value={dueAt}
              onChange={(event) => setDueAt(event.target.value)}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={create.isPending}>
            Cancel
          </Button>
          <Button
            onClick={() => create.mutate()}
            disabled={create.isPending || title.trim().length === 0}
          >
            {create.isPending ? "Creating…" : "Create task"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SimpleInputDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  placeholder,
  submitLabel,
  loading,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  label: string;
  placeholder: string;
  submitLabel: string;
  loading: boolean;
  onSubmit: (value: string) => void;
}) {
  const [value, setValue] = React.useState("");
  React.useEffect(() => {
    if (open) setValue("");
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Field label={label} htmlFor="simple-input">
          <Input
            id="simple-input"
            value={value}
            placeholder={placeholder}
            onChange={(event) => setValue(event.target.value)}
          />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              onSubmit(value.trim());
            }}
            disabled={loading || value.trim().length === 0}
          >
            {loading ? "Saving…" : submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
