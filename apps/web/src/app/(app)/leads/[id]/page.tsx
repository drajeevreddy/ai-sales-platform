"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Sparkles, UserPlus, ListPlus, Workflow } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/ui/error-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError, api } from "@/lib/api";
import { usePermissions } from "@/lib/use-permissions";
import type { LeadCard, LeadDetail, LeadListDto, MemberDto } from "@/lib/types";
import { formatDate, titleCase } from "@/lib/utils";

interface QualifyResult {
  lead: LeadCard;
  score: number;
  icpMatch: boolean;
  status: string;
  missingFields: string[];
  recommendedAction: string;
}

export default function LeadDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const router = useRouter();
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canWrite = can("leads:write");

  const lead = useQuery<LeadDetail>({
    queryKey: ["lead", id],
    queryFn: () => api.get<LeadDetail>(`/leads/${id}`),
    enabled: id.length > 0,
  });

  const members = useQuery<MemberDto[]>({
    queryKey: ["members"],
    queryFn: () => api.get<MemberDto[]>("/organisations/current/members"),
  });

  const leadLists = useQuery<LeadListDto[]>({
    queryKey: ["lead-lists"],
    queryFn: () => api.get<LeadListDto[]>("/lead-lists"),
  });

  const qualify = useMutation({
    mutationFn: () => api.post<QualifyResult>(`/leads/${id}/qualify`),
    onSuccess: (result) => {
      toast.success(`Lead scored ${result.score}`, {
        description: result.recommendedAction,
      });
      void queryClient.invalidateQueries({ queryKey: ["lead", id] });
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Qualification failed");
    },
  });

  const assign = useMutation({
    mutationFn: (userId?: string) =>
      api.post(`/leads/${id}/assign`, userId ? { userId } : undefined),
    onSuccess: () => {
      toast.success("Lead assigned");
      void queryClient.invalidateQueries({ queryKey: ["lead", id] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Assignment failed");
    },
  });

  const addToList = useMutation({
    mutationFn: (listId: string) =>
      api.post<{ added: number }>(`/lead-lists/${listId}/members`, {
        leadIds: [id],
      }),
    onSuccess: (result) => {
      toast.success(result.added > 0 ? "Added to list" : "Already in this list");
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Could not add lead");
    },
  });

  const createList = useMutation({
    mutationFn: (name: string) => api.post<LeadListDto>("/lead-lists", { name }),
    onSuccess: (list) => {
      toast.success(`List “${list.name}” created`);
      void queryClient.invalidateQueries({ queryKey: ["lead-lists"] });
      addToList.mutate(list.id);
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Could not create list");
    },
  });

  const startFunnel = useMutation({
    mutationFn: () => api.post<{ execution: { id: string } }>("/workflows/lead-funnel/start", { leadId: id }),
    onSuccess: (result) => {
      toast.success("Lead funnel started");
      router.push(`/workflows/${result.execution.id}`);
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Could not start workflow");
    },
  });

  const [assignOpen, setAssignOpen] = React.useState(false);
  const [listOpen, setListOpen] = React.useState(false);
  const [newListName, setNewListName] = React.useState("");
  const [selectedList, setSelectedList] = React.useState("");
  const [assignUser, setAssignUser] = React.useState("");

  const data = lead.data;
  // The API returns score records (`scores[0].breakdown` is a factor→points
  // map); render it in the shape the UI has always used.
  const SCORE_MAX: Record<string, number> = {
    industry: 25,
    location: 15,
    size: 15,
    businessFit: 20,
    engagement: 15,
    dataQuality: 10,
  };
  const scoreBreakdown = Object.entries(data?.scores?.[0]?.breakdown ?? {}).map(
    ([factor, points]) => ({
      factor,
      points,
      maxPoints: SCORE_MAX[factor] ?? 25,
    }),
  );
  if (!data) return null;

  if (lead.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-64 lg:col-span-2" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  if (lead.isError) {
    return (
      <ErrorState
        error={lead.error}
        retry={() => {
          void lead.refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <Link
        href="/leads"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to leads
      </Link>

      <PageHeader
        title={data.companyName}
        description={data.contactName ? `Contact: ${data.contactName}` : "No contact name"}
        actions={
          <>
            {canWrite ? (
              <Button
                variant="outline"
                onClick={() => qualify.mutate()}
                disabled={qualify.isPending}
              >
                <Sparkles aria-hidden="true" />
                {qualify.isPending ? "Qualifying…" : "Qualify"}
              </Button>
            ) : null}
            {canWrite ? (
              <Button
                variant="outline"
                onClick={() => setAssignOpen(true)}
              >
                <UserPlus aria-hidden="true" /> Assign
              </Button>
            ) : null}
            {canWrite ? (
              <Button variant="outline" onClick={() => setListOpen(true)}>
                <ListPlus aria-hidden="true" /> Add to list
              </Button>
            ) : null}
            {canWrite ? (
              <Button
                onClick={() => startFunnel.mutate()}
                disabled={startFunnel.isPending}
              >
                <Workflow aria-hidden="true" />
                {startFunnel.isPending ? "Starting…" : "Run lead funnel"}
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <DetailItem label="Status">
              <Badge
                variant={
                  data.status === "QUALIFIED" || data.status === "WON"
                    ? "success"
                    : data.status === "LOST" || data.status === "DISQUALIFIED"
                      ? "destructive"
                      : "secondary"
                }
              >
                {titleCase(data.status)}
              </Badge>
            </DetailItem>
            <DetailItem label="ICP match">
              <Badge variant={data.icpMatch ? "success" : "outline"}>
                {data.icpMatch ? "Match" : "No match"}
              </Badge>
            </DetailItem>
            <DetailItem label="Email">{data.email ?? "—"}</DetailItem>
            <DetailItem label="Phone">{data.phone ?? "—"}</DetailItem>
            <DetailItem label="Job title">{data.jobTitle ?? "—"}</DetailItem>
            <DetailItem label="Industry">{data.industry ?? "—"}</DetailItem>
            <DetailItem label="Location">{data.location ?? "—"}</DetailItem>
            <DetailItem label="Company size">
              {data.companySize ?? "—"}
            </DetailItem>
            <DetailItem label="Source">{data.source ?? "—"}</DetailItem>
            <DetailItem label="Created">{formatDate(data.createdAt)}</DetailItem>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Score breakdown</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {scoreBreakdown.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Not qualified yet. Run “Qualify” to compute the score.
              </p>
            ) : (
              scoreBreakdown.map((entry) => (
                <div key={entry.factor}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span>{titleCase(entry.factor)}</span>
                    <span className="tabular-nums">
                      {entry.points}/{entry.maxPoints}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-muted">
                    <div
                      className="h-2 rounded-full bg-primary"
                      style={{
                        width: `${Math.max((entry.points / Math.max(entry.maxPoints, 1)) * 100, 2)}%`,
                      }}
                    />
                  </div>
                </div>
              ))
            )}
            <p className="pt-1 text-2xl font-semibold tabular-nums">
              Total score: {data.score}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Activities</CardTitle>
        </CardHeader>
        <CardContent>
          {data.activities.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No activities recorded yet.
            </p>
          ) : (
            <ol className="space-y-3">
              {data.activities.map((activity) => (
                <li key={activity.id} className="flex gap-3 text-sm">
                  <span
                    aria-hidden="true"
                    className="mt-1.5 size-2 shrink-0 rounded-full bg-primary"
                  />
                  <div>
                    <p>{activity.summary}</p>
                    <p className="text-xs text-muted-foreground">
                      {titleCase(activity.type)} · {formatDate(activity.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Assign lead</DialogTitle>
            <DialogDescription>
              Choose a team member, or leave unselected to assign to yourself.
            </DialogDescription>
          </DialogHeader>
          <Field label="Team member" htmlFor="assign-member">
            <Select
              id="assign-member"
              value={assignUser}
              onChange={(event) => setAssignUser(event.target.value)}
            >
              <option value="">Assign to me (clear current owner)</option>
              {(members.data ?? []).map((member) => (
                <option key={member.id} value={member.userId}>
                  {member.name ?? member.email} · {member.role}
                </option>
              ))}
            </Select>
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={assign.isPending}
              onClick={() => {
                assign.mutate(assignUser || undefined);
                setAssignOpen(false);
              }}
            >
              {assign.isPending ? "Assigning…" : "Assign"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={listOpen} onOpenChange={setListOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add to lead list</DialogTitle>
            <DialogDescription>
              Lists become campaign audiences.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label="Existing list" htmlFor="lead-list-select">
              <Select
                id="lead-list-select"
                value={selectedList}
                onChange={(event) => setSelectedList(event.target.value)}
              >
                <option value="">Choose a list…</option>
                {(leadLists.data ?? []).map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.name}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex items-end gap-2">
              <Field
                label="Or create a new list"
                htmlFor="lead-list-new"
                className="flex-1"
              >
                <Input
                  id="lead-list-new"
                  value={newListName}
                  onChange={(event) => setNewListName(event.target.value)}
                  placeholder="Q1 outreach"
                />
              </Field>
              <Button
                variant="secondary"
                disabled={newListName.trim().length === 0 || createList.isPending}
                onClick={() => createList.mutate(newListName.trim())}
              >
                {createList.isPending ? "Creating…" : "Create & add"}
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setListOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={selectedList.length === 0 || addToList.isPending}
              onClick={() => {
                addToList.mutate(selectedList);
                setListOpen(false);
              }}
            >
              {addToList.isPending ? "Adding…" : "Add"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DetailItem({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <div className="mt-1 text-sm">{children}</div>
    </div>
  );
}
