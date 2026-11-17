"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Inbox, Send } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiError, api } from "@/lib/api";
import { usePermissions } from "@/lib/use-permissions";
import type { ConversationCard, ConversationDetail, Paginated } from "@/lib/types";
import { cn, formatDate, formatTime, titleCase } from "@/lib/utils";

const CHANNELS = ["EMAIL", "LINKEDIN", "SMS", "VOICE"] as const;
const STATUSES = ["OPEN", "ACTIVE", "CLOSED", "HANDOFF"] as const;

export default function ConversationsPage() {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canWrite = can("conversations:write");

  const [channel, setChannel] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [reply, setReply] = React.useState("");

  React.useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput), 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const conversations = useQuery<Paginated<ConversationCard>>({
    queryKey: ["conversations", { channel, status, search }],
    queryFn: () =>
      api.get<Paginated<ConversationCard>>("/conversations", {
        channel: channel || undefined,
        status: status || undefined,
        q: search || undefined,
      }),
  });

  // Auto-select the first conversation when the list loads/changes.
  React.useEffect(() => {
    const items = conversations.data?.items ?? [];
    if (items.length > 0 && (!selectedId || !items.some((c) => c.id === selectedId))) {
      setSelectedId(items[0]?.id ?? null);
    }
  }, [conversations.data, selectedId]);

  const thread = useQuery<ConversationDetail>({
    queryKey: ["conversation", selectedId],
    queryFn: () => api.get<ConversationDetail>(`/conversations/${selectedId}`),
    enabled: selectedId !== null,
  });

  const sendMessage = useMutation({
    mutationFn: () =>
      api.post(`/conversations/${selectedId}/messages`, { body: reply }),
    onSuccess: () => {
      setReply("");
      toast.success("Reply sent");
      void queryClient.invalidateQueries({ queryKey: ["conversation", selectedId] });
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Send failed");
    },
  });

  const close = useMutation({
    mutationFn: () => api.post(`/conversations/${selectedId}/close`),
    onSuccess: () => {
      toast.success("Conversation closed");
      void queryClient.invalidateQueries({ queryKey: ["conversation", selectedId] });
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Action failed");
    },
  });

  const handoff = useMutation({
    mutationFn: () => api.post(`/conversations/${selectedId}/handoff`),
    onSuccess: () => {
      toast.success("Flagged for human handoff");
      void queryClient.invalidateQueries({ queryKey: ["conversation", selectedId] });
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Action failed");
    },
  });

  const items = conversations.data?.items ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Conversations"
        description="Replies across channels, classified by the outreach agent."
      />

      <div className="flex flex-wrap gap-3">
        <Input
          aria-label="Search conversations"
          placeholder="Search leads or text…"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          className="min-w-[200px] flex-1"
        />
        <Select
          aria-label="Filter by channel"
          value={channel}
          onChange={(event) => setChannel(event.target.value)}
          className="w-40"
        >
          <option value="">All channels</option>
          {CHANNELS.map((option) => (
            <option key={option} value={option}>
              {titleCase(option)}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="w-40"
        >
          <option value="">All statuses</option>
          {STATUSES.map((option) => (
            <option key={option} value={option}>
              {titleCase(option)}
            </option>
          ))}
        </Select>
      </div>

      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        {/* List */}
        <Card className="max-h-[70vh] overflow-y-auto">
          <CardContent className="p-2">
            {conversations.isPending ? (
              <div className="space-y-2 p-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : conversations.isError ? (
              <ErrorState
                error={conversations.error}
                retry={() => {
                  void conversations.refetch();
                }}
                className="m-2"
              />
            ) : items.length === 0 ? (
              <EmptyState
                icon={Inbox}
                className="m-2 border-0"
                title="No conversations"
                description="Replies to your outreach will appear here."
              />
            ) : (
              <ul className="space-y-1" aria-label="Conversation list">
                {items.map((conversation) => (
                  <li key={conversation.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(conversation.id)}
                      aria-current={selectedId === conversation.id ? "true" : undefined}
                      className={cn(
                        "w-full rounded-md p-3 text-left transition-colors",
                        selectedId === conversation.id
                          ? "bg-primary/10"
                          : "hover:bg-accent",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium">
                          {conversation.lead.contactName ?? conversation.lead.companyName}
                        </span>
                        <Badge
                          variant={
                            conversation.status === "CLOSED"
                              ? "secondary"
                              : conversation.status === "HANDOFF"
                                ? "warning"
                                : "info"
                          }
                        >
                          {titleCase(conversation.status)}
                        </Badge>
                      </div>
                      <p className="mt-1 truncate text-xs text-muted-foreground">
                        {conversation.lead.companyName} · {titleCase(conversation.channel)}
                      </p>
                      {conversation.lastMessagePreview ? (
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                          {conversation.lastMessagePreview}
                        </p>
                      ) : null}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatDate(conversation.lastMessageAt)}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Thread */}
        <Card>
          {selectedId === null ? (
            <CardContent className="flex h-96 items-center justify-center text-sm text-muted-foreground">
              Select a conversation to read the thread.
            </CardContent>
          ) : thread.isPending ? (
            <CardContent className="space-y-3 pt-6">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-2/3" />
              ))}
            </CardContent>
          ) : thread.isError ? (
            <CardContent className="pt-6">
              <ErrorState
                error={thread.error}
                retry={() => {
                  void thread.refetch();
                }}
              />
            </CardContent>
          ) : (
            <>
              <CardHeader className="flex-row items-start justify-between space-y-0 border-b">
                <div>
                  <CardTitle className="text-base">
                    {thread.data.lead.contactName ?? thread.data.lead.companyName} ·{" "}
                    {thread.data.lead.companyName}
                  </CardTitle>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {titleCase(thread.data.channel)} · {titleCase(thread.data.status)}
                  </p>
                </div>
                <div className="flex gap-2">
                  {canWrite && thread.data.status !== "CLOSED" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={handoff.isPending}
                      onClick={() => handoff.mutate()}
                    >
                      Handoff to human
                    </Button>
                  ) : null}
                  {canWrite && thread.data.status !== "CLOSED" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={close.isPending}
                      onClick={() => close.mutate()}
                    >
                      Close
                    </Button>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-3 pt-4">
                <div className="max-h-[40vh] space-y-3 overflow-y-auto">
                  {thread.data.messages.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      No messages in this thread yet.
                    </p>
                  ) : (
                    thread.data.messages.map((message) => (
                      <div
                        key={message.id}
                        className={cn(
                          "max-w-[80%] rounded-lg border p-3 text-sm",
                          message.direction === "OUTBOUND"
                            ? "ml-auto bg-primary/10"
                            : "bg-card",
                        )}
                      >
                        <p className="whitespace-pre-wrap">{message.body}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {message.direction === "OUTBOUND" ? "You" : titleCase(message.direction)} ·{" "}
                          {formatTime(message.createdAt)} · {formatDate(message.createdAt)}
                          {message.classification
                            ? ` · classified: ${titleCase(message.classification)}`
                            : ""}
                        </p>
                      </div>
                    ))
                  )}
                </div>
                {canWrite && thread.data.status !== "CLOSED" ? (
                  <form
                    className="flex items-end gap-2 border-t pt-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (reply.trim().length > 0) sendMessage.mutate();
                    }}
                  >
                    <Textarea
                      aria-label="Reply message"
                      placeholder="Write a reply…"
                      value={reply}
                      onChange={(event) => setReply(event.target.value)}
                      rows={2}
                      className="flex-1"
                    />
                    <Button
                      type="submit"
                      disabled={sendMessage.isPending || reply.trim().length === 0}
                      title={
                        reply.trim().length === 0 ? "Write a reply first" : undefined
                      }
                    >
                      <Send aria-hidden="true" />
                      {sendMessage.isPending ? "Sending…" : "Send"}
                    </Button>
                  </form>
                ) : (
                  <p className="border-t pt-3 text-sm text-muted-foreground">
                    {canWrite
                      ? "This conversation is closed — reopen by starting new outreach."
                      : "You do not have the conversations:write permission to reply."}
                  </p>
                )}
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
