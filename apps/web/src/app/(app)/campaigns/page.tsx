"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Megaphone, Pause, Play, Plus, XCircle, Trash2, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Textarea } from "@/components/ui/input";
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
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ApiError, api } from "@/lib/api";
import { usePermissions } from "@/lib/use-permissions";
import type {
  CampaignCard,
  CampaignDetail,
  LeadListDto,
  TemplateDto,
} from "@/lib/types";
import { formatPercent, titleCase } from "@/lib/utils";

const CHANNELS = ["EMAIL", "LINKEDIN", "SMS"] as const;

function statusVariant(status: string): "success" | "warning" | "destructive" | "info" | "secondary" {
  if (status === "SENDING" || status === "COMPLETED") return "success";
  if (status === "AWAITING_APPROVAL") return "warning";
  if (status === "CANCELLED" || status === "FAILED") return "destructive";
  if (status === "QUEUED") return "info";
  return "secondary";
}

export default function CampaignsPage() {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canWrite = can("campaigns:write");
  const canSend = can("campaigns:send");

  const campaigns = useQuery<CampaignCard[]>({
    queryKey: ["campaigns"],
    queryFn: () => api.get<CampaignCard[]>("/campaigns"),
  });

  const templates = useQuery<TemplateDto[]>({
    queryKey: ["templates"],
    queryFn: () => api.get<TemplateDto[]>("/templates"),
  });

  const lists = useQuery<LeadListDto[]>({
    queryKey: ["lead-lists"],
    queryFn: () => api.get<LeadListDto[]>("/lead-lists"),
  });

  const [wizardOpen, setWizardOpen] = React.useState(false);
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [cancelId, setCancelId] = React.useState<string | null>(null);
  const [deleteTemplateId, setDeleteTemplateId] = React.useState<string | null>(null);

  const launch = useMutation({
    mutationFn: (id: string) => api.post<{ status: string }>(`/campaigns/${id}/launch`),
    onSuccess: (result) => {
      if (result.status === "AWAITING_APPROVAL") {
        toast.info("Approval required", {
          description: "This campaign is waiting in the approvals inbox.",
        });
      } else {
        toast.success("Campaign launched");
      }
      void queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Launch failed");
    },
  });

  const lifecycle = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "pause" | "resume" }) =>
      api.post(`/campaigns/${id}/${action}`),
    onSuccess: (_data, variables) => {
      toast.success(`Campaign ${variables.action}d`);
      void queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Action failed");
    },
  });

  const cancel = useMutation({
    mutationFn: (id: string) => api.post(`/campaigns/${id}/cancel`),
    onSuccess: () => {
      toast.success("Campaign cancelled");
      void queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Cancel failed");
    },
  });

  const deleteTemplate = useMutation({
    mutationFn: (id: string) => api.delete(`/templates/${id}`),
    onSuccess: () => {
      toast.success("Template deleted");
      void queryClient.invalidateQueries({ queryKey: ["templates"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Delete failed");
    },
  });

  function actionDisabled(action: "launch" | "pause" | "resume"): string | undefined {
    if (!canSend) return "Requires the campaigns:send permission";
    if (action !== "launch" && !canWrite) return "Requires the campaigns:write permission";
    return undefined;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campaigns"
        description="Multi-step outreach over email and other channels, with approval-gated launches."
        actions={
          canWrite ? (
            <Button onClick={() => setWizardOpen(true)}>
              <Plus aria-hidden="true" /> New campaign
            </Button>
          ) : null
        }
      />

      <Tabs defaultValue="campaigns">
        <TabsList>
          <TabsTrigger value="campaigns">Campaigns</TabsTrigger>
          <TabsTrigger value="templates">Templates</TabsTrigger>
        </TabsList>

        <TabsContent value="campaigns" className="space-y-4">
          {campaigns.isPending ? (
            <TableSkeleton rows={4} cols={6} />
          ) : campaigns.isError ? (
            <ErrorState
              error={campaigns.error}
              retry={() => {
                void campaigns.refetch();
              }}
            />
          ) : (campaigns.data ?? []).length === 0 ? (
            <EmptyState
              icon={Megaphone}
              title="No campaigns yet"
              description="Create a campaign to reach a lead list with a message template."
              action={
                canWrite ? (
                  <Button variant="outline" onClick={() => setWizardOpen(true)}>
                    <Plus aria-hidden="true" /> New campaign
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Channel</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Sent</TableHead>
                  <TableHead className="text-right">Audience</TableHead>
                  <TableHead className="text-right">Reply rate</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(campaigns.data ?? []).map((campaign) => (
                  <TableRow key={campaign.id}>
                    <TableCell className="font-medium">{campaign.name}</TableCell>
                    <TableCell>{titleCase(campaign.channel)}</TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(campaign.status)}>
                        {titleCase(campaign.status)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {campaign.sentCount}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {campaign.audienceSize}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatPercent(campaign.replyRate)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          title={actionDisabled("launch") ?? "View stats"}
                          onClick={() => setDetailId(campaign.id)}
                        >
                          <ChevronRight aria-hidden="true" />
                          <span className="sr-only">View stats</span>
                        </Button>
                        {campaign.status === "DRAFT" || campaign.status === "PAUSED" ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={launch.isPending || lifecycle.isPending}
                            title={
                              campaign.status === "DRAFT"
                                ? (actionDisabled("launch") ?? "Launch campaign")
                                : (actionDisabled("resume") ?? "Resume campaign")
                            }
                            onClick={() =>
                              campaign.status === "DRAFT"
                                ? launch.mutate(campaign.id)
                                : lifecycle.mutate({ id: campaign.id, action: "resume" })
                            }
                          >
                            <Play aria-hidden="true" />
                            <span className="sr-only">
                              {campaign.status === "DRAFT" ? "Launch" : "Resume"}
                            </span>
                          </Button>
                        ) : null}
                        {campaign.status === "SENDING" ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={lifecycle.isPending}
                            title={actionDisabled("pause") ?? "Pause campaign"}
                            onClick={() => lifecycle.mutate({ id: campaign.id, action: "pause" })}
                          >
                            <Pause aria-hidden="true" />
                            <span className="sr-only">Pause</span>
                          </Button>
                        ) : null}
                        {["DRAFT", "QUEUED", "SENDING", "PAUSED", "AWAITING_APPROVAL"].includes(
                          campaign.status,
                        ) ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={cancel.isPending}
                            title={
                              canWrite
                                ? "Cancel campaign"
                                : "Requires the campaigns:write permission"
                            }
                            onClick={() => setCancelId(campaign.id)}
                          >
                            <XCircle aria-hidden="true" />
                            <span className="sr-only">Cancel</span>
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TabsContent>

        <TabsContent value="templates" className="space-y-4">
          {templates.isPending ? (
            <TableSkeleton rows={3} cols={4} />
          ) : templates.isError ? (
            <ErrorState
              error={templates.error}
              retry={() => {
                void templates.refetch();
              }}
            />
          ) : (templates.data ?? []).length === 0 ? (
            <EmptyState
              title="No templates yet"
              description="Templates define subject and body; variables like {{contactName}} are substituted per lead."
              action={
                <TemplateCreateDialog
                  trigger={
                    <Button variant="outline">
                      <Plus aria-hidden="true" /> New template
                    </Button>
                  }
                />
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {(templates.data ?? []).map((template) => (
                <Card key={template.id}>
                  <CardHeader className="flex-row items-start justify-between space-y-0">
                    <div>
                      <CardTitle className="text-base">{template.name}</CardTitle>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {titleCase(template.channel)}
                        {template.subject ? ` · ${template.subject}` : ""}
                      </p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={!canWrite}
                      title={
                        canWrite
                          ? "Delete template"
                          : "Requires the campaigns:write permission"
                      }
                      onClick={() => setDeleteTemplateId(template.id)}
                    >
                      <Trash2 aria-hidden="true" />
                      <span className="sr-only">Delete template</span>
                    </Button>
                  </CardHeader>
                  <CardContent>
                    <p className="max-h-24 overflow-y-auto whitespace-pre-wrap text-sm text-muted-foreground">
                      {template.body}
                    </p>
                  </CardContent>
                </Card>
              ))}
              <TemplateCreateDialog
                trigger={
                  <Button variant="outline" className="w-full">
                    <Plus aria-hidden="true" /> New template
                  </Button>
                }
              />
            </div>
          )}
        </TabsContent>
      </Tabs>

      <CampaignWizard
        open={wizardOpen}
        onOpenChange={setWizardOpen}
        lists={lists.data ?? []}
        templates={templates.data ?? []}
        canSend={canSend}
      />

      <CampaignDetailDialog id={detailId} onClose={() => setDetailId(null)} />

      <ConfirmDialog
        open={cancelId !== null}
        onOpenChange={(open) => !open && setCancelId(null)}
        title="Cancel campaign"
        description="Queued messages will not be sent and the campaign cannot be resumed afterwards."
        confirmLabel="Cancel campaign"
        destructive
        loading={cancel.isPending}
        onConfirm={() => {
          if (cancelId !== null) cancel.mutate(cancelId);
          setCancelId(null);
        }}
      />

      <ConfirmDialog
        open={deleteTemplateId !== null}
        onOpenChange={(open) => !open && setDeleteTemplateId(null)}
        title="Delete template"
        description="Campaigns using this template will keep their copy, but it can no longer be selected for new campaigns."
        confirmLabel="Delete"
        destructive
        loading={deleteTemplate.isPending}
        onConfirm={() => {
          if (deleteTemplateId !== null) deleteTemplate.mutate(deleteTemplateId);
          setDeleteTemplateId(null);
        }}
      />
    </div>
  );
}

function CampaignDetailDialog({
  id,
  onClose,
}: {
  id: string | null;
  onClose: () => void;
}) {
  const detail = useQuery<CampaignDetail>({
    queryKey: ["campaign", id],
    queryFn: () => api.get<CampaignDetail>(`/campaigns/${id}`),
    enabled: id !== null,
  });
  const stats = detail.data?.stats;
  const rows: [string, number | null][] = stats
    ? [
        ["Sent", stats.sent],
        ["Delivered", stats.delivered],
        ["Opened", stats.opened],
        ["Replies", stats.replies],
        ["Positive replies", stats.positiveReplies],
        ["Unsubscribes", stats.unsubscribes],
      ]
    : [];
  return (
    <Dialog open={id !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{detail.data?.name ?? "Campaign"}</DialogTitle>
          <DialogDescription>
            Channel: {detail.data ? titleCase(detail.data.channel) : "—"}
          </DialogDescription>
        </DialogHeader>
        {detail.isPending ? (
          <div className="flex justify-center py-6">
            <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden="true" />
          </div>
        ) : detail.isError ? (
          <p className="text-sm text-destructive">
            Could not load campaign stats.
          </p>
        ) : (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">
                  {value ?? "—"}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TemplateCreateDialog({ trigger }: { trigger: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [channel, setChannel] = React.useState<string>("EMAIL");
  const [subject, setSubject] = React.useState("");
  const [body, setBody] = React.useState("");

  const create = useMutation({
    mutationFn: () =>
      api.post<TemplateDto>("/templates", {
        name,
        channel,
        subject: subject || undefined,
        body,
      }),
    onSuccess: () => {
      toast.success("Template created");
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["templates"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Create failed");
    },
  });

  return (
    <>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New template</DialogTitle>
            <DialogDescription>
              Use {"{{variables}}"} such as contactName, companyName, or
              serviceName — they are substituted per lead.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label="Name" htmlFor="tpl-name">
              <Input
                id="tpl-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Intro email — warm outbound"
              />
            </Field>
            <Field label="Channel" htmlFor="tpl-channel">
              <Select
                id="tpl-channel"
                value={channel}
                onChange={(event) => setChannel(event.target.value)}
              >
                {CHANNELS.map((option) => (
                  <option key={option} value={option}>
                    {titleCase(option)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Subject (email)" htmlFor="tpl-subject">
              <Input
                id="tpl-subject"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                placeholder="Quick question for {{contactName}}"
              />
            </Field>
            <Field label="Body" htmlFor="tpl-body">
              <Textarea
                id="tpl-body"
                rows={5}
                value={body}
                onChange={(event) => setBody(event.target.value)}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={create.isPending}>
              Cancel
            </Button>
            <Button
              onClick={() => create.mutate()}
              disabled={create.isPending || name.trim().length === 0 || body.trim().length === 0}
              title={
                name.trim().length === 0 || body.trim().length === 0
                  ? "Name and body are required"
                  : undefined
              }
            >
              {create.isPending ? "Creating…" : "Create template"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function CampaignWizard({
  open,
  onOpenChange,
  lists,
  templates,
  canSend,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lists: LeadListDto[];
  templates: TemplateDto[];
  canSend: boolean;
}) {
  const queryClient = useQueryClient();
  const [step, setStep] = React.useState(1);
  const [name, setName] = React.useState("");
  const [channel, setChannel] = React.useState<string>("EMAIL");
  const [listId, setListId] = React.useState("");
  const [newListName, setNewListName] = React.useState("");
  const [templateId, setTemplateId] = React.useState("");
  const [followUps, setFollowUps] = React.useState("");
  const [dailyLimit, setDailyLimit] = React.useState("");

  React.useEffect(() => {
    if (open) {
      setStep(1);
      setName("");
      setChannel("EMAIL");
      setListId("");
      setNewListName("");
      setTemplateId("");
      setFollowUps("");
      setDailyLimit("");
    }
  }, [open]);

  const filteredTemplates = templates.filter(
    (template) => template.channel === channel,
  );

  const createList = useMutation({
    mutationFn: () => api.post<LeadListDto>("/lead-lists", { name: newListName.trim() }),
    onSuccess: (list) => {
      toast.success(`List “${list.name}” created — add leads on the Leads page`);
      setListId(list.id);
      setNewListName("");
      void queryClient.invalidateQueries({ queryKey: ["lead-lists"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Could not create list");
    },
  });

  const createCampaign = useMutation({
    mutationFn: () =>
      api.post<CampaignCard>("/campaigns", {
        name: name.trim(),
        channel,
        listId,
        templateId,
        followUps: followUps ? Number.parseInt(followUps, 10) : undefined,
        dailyLimit: dailyLimit ? Number.parseInt(dailyLimit, 10) : undefined,
      }),
    onSuccess: (campaign) => {
      toast.success(`Campaign “${campaign.name}” created`);
      onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Could not create campaign");
    },
  });

  const channelTemplatesReady = filteredTemplates.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New campaign — step {step} of 3</DialogTitle>
          <DialogDescription>
            {step === 1 && "Name the campaign and pick the channel."}
            {step === 2 && "Choose the audience list and message template."}
            {step === 3 && "Set pacing, then create the campaign as a draft."}
          </DialogDescription>
        </DialogHeader>

        {step === 1 ? (
          <div className="space-y-4">
            <Field label="Campaign name" htmlFor="camp-name">
              <Input
                id="camp-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Q1 SaaS outreach"
              />
            </Field>
            <Field label="Channel" htmlFor="camp-channel">
              <Select
                id="camp-channel"
                value={channel}
                onChange={(event) => setChannel(event.target.value)}
              >
                {CHANNELS.map((option) => (
                  <option key={option} value={option}>
                    {titleCase(option)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-4">
            <Field
              label="Audience list"
              htmlFor="camp-list"
              hint={
                lists.length === 0
                  ? "Create a list first, then add leads from the Leads page."
                  : undefined
              }
            >
              <Select
                id="camp-list"
                value={listId}
                onChange={(event) => setListId(event.target.value)}
              >
                <option value="">Choose a list…</option>
                {lists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.name}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex items-end gap-2">
              <Field label="Or create a new list" htmlFor="camp-new-list" className="flex-1">
                <Input
                  id="camp-new-list"
                  value={newListName}
                  onChange={(event) => setNewListName(event.target.value)}
                  placeholder="Q1 SaaS list"
                />
              </Field>
              <Button
                variant="secondary"
                disabled={newListName.trim().length === 0 || createList.isPending}
                onClick={() => createList.mutate()}
              >
                {createList.isPending ? "Creating…" : "Create"}
              </Button>
            </div>
            <Field
              label="Template"
              htmlFor="camp-template"
              hint={
                channelTemplatesReady
                  ? undefined
                  : `No ${titleCase(channel)} templates yet — create one on the Templates tab.`
              }
            >
              <Select
                id="camp-template"
                value={templateId}
                onChange={(event) => setTemplateId(event.target.value)}
              >
                <option value="">Choose a template…</option>
                {filteredTemplates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-4">
            <Field
              label="Follow-ups (optional)"
              htmlFor="camp-followups"
              hint="Number of automatic follow-up messages per non-responder."
            >
              <Input
                id="camp-followups"
                type="number"
                min={0}
                value={followUps}
                onChange={(event) => setFollowUps(event.target.value)}
              />
            </Field>
            <Field
              label="Daily send limit (optional)"
              htmlFor="camp-limit"
              hint="Caps sends per day to stay within channel eligibility rules."
            >
              <Input
                id="camp-limit"
                type="number"
                min={1}
                value={dailyLimit}
                onChange={(event) => setDailyLimit(event.target.value)}
              />
            </Field>
            <p className="rounded-md border bg-muted/50 p-3 text-sm text-muted-foreground">
              Review: <strong>{name || "—"}</strong> · {titleCase(channel)} ·{" "}
              {lists.find((list) => list.id === listId)?.name ?? "no list"} ·{" "}
              {filteredTemplates.find((t) => t.id === templateId)?.name ?? "no template"}
              {!canSend
                ? " · You can create the draft, but launching requires the campaigns:send permission."
                : ""}
            </p>
          </div>
        ) : null}

        <DialogFooter>
          {step > 1 ? (
            <Button variant="outline" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          ) : null}
          {step < 3 ? (
            <Button
              onClick={() => setStep(step + 1)}
              disabled={
                (step === 1 && name.trim().length === 0) ||
                (step === 2 && (listId.length === 0 || templateId.length === 0))
              }
              title={
                step === 2 && !channelTemplatesReady
                  ? `Create a ${titleCase(channel)} template first`
                  : undefined
              }
            >
              Next
            </Button>
          ) : (
            <Button onClick={() => createCampaign.mutate()} disabled={createCampaign.isPending}>
              {createCampaign.isPending ? "Creating…" : "Create campaign"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
