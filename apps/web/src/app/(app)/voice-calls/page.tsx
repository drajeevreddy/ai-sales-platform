"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Phone, PhoneCall, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyRow, EmptyState } from "@/components/ui/empty-state";
import { Skeleton, TableSkeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import type { CallCard, LeadCard, Paginated, VoiceAgentConfig } from "@/lib/types";
import { formatDate, formatDuration, titleCase } from "@/lib/utils";

const CALL_STATUSES = ["INITIATED", "RINGING", "CONNECTED", "COMPLETED", "FAILED", "HANDOFF"] as const;

interface VoiceAgentResponse {
  config: VoiceAgentConfig;
}

export default function VoiceCallsPage() {
  const { can } = usePermissions();
  const canWrite = can("calls:write");
  const canManage = can("settings:manage");

  const [status, setStatus] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [callOpen, setCallOpen] = React.useState(false);
  const [configOpen, setConfigOpen] = React.useState(false);

  const agent = useQuery<VoiceAgentResponse>({
    queryKey: ["voice-agent"],
    queryFn: () => api.get<VoiceAgentResponse>("/voice-agent"),
  });

  const calls = useQuery<Paginated<CallCard>>({
    queryKey: ["calls", { status, page }],
    queryFn: () =>
      api.get<Paginated<CallCard>>("/calls", {
        status: status || undefined,
        page,
        pageSize: 15,
      }),
  });

  const leads = useQuery<Paginated<LeadCard>>({
    queryKey: ["leads", "for-call-picker"],
    queryFn: () => api.get<Paginated<LeadCard>>("/leads", { page: 1, pageSize: 100, sort: "created_desc" }),
    enabled: canWrite,
  });

  function leadLabel(lead: CallCard["lead"]): string {
    if (!lead || typeof lead === "string") return "Lead removed";
    return lead.contactName ?? lead.companyName ?? "Unknown lead";
  }

  const pageCount = calls.data?.pageCount ?? 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Voice Calls"
        description="AI sales calls placed through provider adapters. Every call identifies itself as AI and offers a human handoff."
        actions={
          <>
            {canManage ? (
              <Button variant="outline" onClick={() => setConfigOpen(true)}>
                <Settings2 aria-hidden="true" /> Voice agent settings
              </Button>
            ) : null}
            {canWrite ? (
              <Button onClick={() => setCallOpen(true)}>
                <PhoneCall aria-hidden="true" /> New call
              </Button>
            ) : null}
          </>
        }
      />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Phone className="size-4" aria-hidden="true" /> Voice agent
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          {agent.isPending ? (
            <Skeleton className="h-10 w-72" />
          ) : agent.isError ? (
            <p className="text-muted-foreground">Could not load voice agent configuration.</p>
          ) : agent.data.config ? (
            <p>
              Speaking as{" "}
              <strong>{agent.data.config.displayName || "the voice agent"}</strong> ·{" "}
              {agent.data.config.discloseAi ? "discloses it is AI" : "AI disclosure off"} ·{" "}
              Calling hours: {agent.data.config.callingHours ?? "not set"}
            </p>
          ) : (
            <p className="text-muted-foreground">No voice agent configuration yet.</p>
          )}
        </CardContent>
      </Card>

      <Select
        aria-label="Filter calls by status"
        value={status}
        onChange={(event) => {
          setStatus(event.target.value);
          setPage(1);
        }}
        className="w-48"
      >
        <option value="">All statuses</option>
        {CALL_STATUSES.map((option) => (
          <option key={option} value={option}>
            {titleCase(option)}
          </option>
        ))}
      </Select>

      {calls.isPending ? (
        <TableSkeleton rows={5} cols={5} />
      ) : calls.isError ? (
        <ErrorState
          error={calls.error}
          retry={() => {
            void calls.refetch();
          }}
        />
      ) : (calls.data?.items ?? []).length === 0 ? (
        <EmptyState
          icon={PhoneCall}
          title={status ? `No ${titleCase(status)} calls` : "No calls yet"}
          description={
            canWrite
              ? "Start a call from a lead, or simulate one in sandbox mode."
              : "Calls placed for this organisation will appear here."
          }
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Lead</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Outcome</TableHead>
                <TableHead className="text-right">Duration</TableHead>
                <TableHead>Started</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(calls.data?.items ?? []).map((call) => (
                <TableRow key={call.id}>
                  <TableCell className="font-medium">
                    <Link href={`/voice-calls/${call.id}`} className="text-primary hover:underline">
                      {leadLabel(call.lead)}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        call.status === "COMPLETED" || call.status === "CONNECTED"
                          ? "success"
                          : call.status === "FAILED"
                            ? "destructive"
                            : "info"
                      }
                    >
                      {titleCase(call.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>{call.outcome ? titleCase(call.outcome) : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDuration(call.durationSec)}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(call.startedAt ?? call.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
              {calls.data && calls.data.items.length === 0 ? (
                <EmptyRow colSpan={5} label="No calls for this filter" />
              ) : null}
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

      <NewCallDialog
        open={callOpen}
        onOpenChange={setCallOpen}
        leads={leads.data?.items ?? []}
      />

      <VoiceAgentConfigDialog
        open={configOpen}
        onOpenChange={setConfigOpen}
        config={agent.data?.config ?? null}
      />
    </div>
  );
}

function NewCallDialog({
  open,
  onOpenChange,
  leads,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leads: LeadCard[];
}) {
  const queryClient = useQueryClient();
  const [leadId, setLeadId] = React.useState("");

  React.useEffect(() => {
    if (open) setLeadId("");
  }, [open]);

  const placeCall = useMutation({
    mutationFn: () => api.post<{ call: CallCard }>("/calls", { leadId }),
    onSuccess: (result) => {
      toast.success("Call started", {
        description: "Eligibility was checked; see the call detail for progress.",
      });
      onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: ["calls"] });
      if (result.call?.id) window.location.assign(`/voice-calls/${result.call.id}`);
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Could not start call");
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Start a call</DialogTitle>
          <DialogDescription>
            The platform checks consent, suppression, calling hours, and provider
            eligibility before dialling.
          </DialogDescription>
        </DialogHeader>
        <Field label="Lead" htmlFor="call-lead">
          <Select
            id="call-lead"
            value={leadId}
            onChange={(event) => setLeadId(event.target.value)}
          >
            <option value="">Choose a lead…</option>
            {leads.map((lead) => (
              <option key={lead.id} value={lead.id}>
                {lead.companyName} — {lead.contactName ?? "no contact name"}
              </option>
            ))}
          </Select>
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => placeCall.mutate()}
            disabled={placeCall.isPending || leadId.length === 0}
            title={leadId.length === 0 ? "Choose a lead first" : undefined}
          >
            {placeCall.isPending ? "Dialling…" : "Start call"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function VoiceAgentConfigDialog({
  open,
  onOpenChange,
  config,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: VoiceAgentConfig | null;
}) {
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = React.useState("");
  const [qualificationScript, setQualificationScript] = React.useState("");
  const [callingHours, setCallingHours] = React.useState("");
  const [discloseAi, setDiscloseAi] = React.useState(true);
  const [provider, setProvider] = React.useState("sandbox");
  const [agentId, setAgentId] = React.useState("");

  React.useEffect(() => {
    if (open && config) {
      setDisplayName(config.displayName ?? "");
      setQualificationScript(config.qualificationScript ?? "");
      setCallingHours(config.callingHours ?? "");
      setDiscloseAi(config.discloseAi);
      setProvider(config.provider ?? "sandbox");
      const providerConfig = (config.providerConfig ?? {}) as Record<string, unknown>;
      setAgentId(typeof providerConfig.agentId === "number" ? String(providerConfig.agentId) : "");
    }
  }, [open, config]);

  const save = useMutation({
    mutationFn: () =>
      api.put("/voice-agent", {
        displayName,
        qualificationScript: qualificationScript || undefined,
        callingHours: callingHours || undefined,
        discloseAi,
        provider,
        ...(provider === "omnidim" && agentId.trim()
          ? { agentId: Number(agentId.trim()) }
          : {}),
      }),
    onSuccess: () => {
      toast.success("Voice agent settings saved");
      onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: ["voice-agent"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Save failed");
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Voice agent settings</DialogTitle>
          <DialogDescription>
            How the AI identifies itself on calls and when it is allowed to call.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field
            label="Voice provider"
            htmlFor="va-provider"
            hint="Sandbox simulates the full call lifecycle. OmniDimension places real AI voice calls once its API key is connected under Integrations."
          >
            <select
              id="va-provider"
              value={provider}
              onChange={(event) => setProvider(event.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="sandbox">Sandbox (simulated calls)</option>
              <option value="omnidim">OmniDimension (real AI voice calls)</option>
            </select>
          </Field>
          {provider === "omnidim" ? (
            <Field
              label="OmniDimension agent ID"
              htmlFor="va-agent-id"
              hint="The numeric agent ID from your OmniDimension dashboard."
            >
              <Input
                id="va-agent-id"
                inputMode="numeric"
                value={agentId}
                onChange={(event) => setAgentId(event.target.value)}
                placeholder="158910"
              />
            </Field>
          ) : null}
          <Field label="Display name" htmlFor="va-name">
            <Input
              id="va-name"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Alex from Acme"
            />
          </Field>
          <Field
            label="Qualification script"
            htmlFor="va-script"
            hint="Questions the agent asks to qualify the prospect."
          >
            <Textarea
              id="va-script"
              rows={4}
              value={qualificationScript}
              onChange={(event) => setQualificationScript(event.target.value)}
            />
          </Field>
          <Field
            label="Calling hours"
            htmlFor="va-hours"
            hint="e.g. Mon–Fri 09:00–17:00 Europe/London"
          >
            <Input
              id="va-hours"
              value={callingHours}
              onChange={(event) => setCallingHours(event.target.value)}
            />
          </Field>
          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <p className="text-sm font-medium">Disclose that the caller is AI</p>
              <p className="text-xs text-muted-foreground">
                Required for consent-friendly outbound calling.
              </p>
            </div>
            <Switch
              label="Disclose AI"
              checked={discloseAi}
              onCheckedChange={setDiscloseAi}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save settings"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
