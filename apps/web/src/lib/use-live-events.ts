"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useOrgStore } from "./stores";

/**
 * Subscribes to the organisation's Server-Sent Events feed and invalidates the
 * affected React Query caches. Events are hints only: the REST endpoints remain
 * authoritative, so a dropped connection degrades to normal polling behaviour.
 *
 * EventSource cannot send headers, so the org id goes in the query string and is
 * re-validated against membership by the API before streaming.
 */
const AFFECTED_QUERIES: Record<string, string[]> = {
  "notification.created": ["notifications"],
  "approval.created": ["approvals", "workflows", "dashboard"],
  "approval.decided": ["approvals", "workflows", "dashboard"],
  "workflow.updated": ["workflows", "approvals", "dashboard"],
  "conversation.updated": ["conversations", "dashboard"],
  "insight.updated": ["analytics", "dashboard"],
};

export function useLiveEvents(): { connected: boolean } {
  const orgId = useOrgStore((state) => state.organisationId);
  const queryClient = useQueryClient();
  const [connected, setConnected] = React.useState(false);

  React.useEffect(() => {
    if (!orgId || typeof window === "undefined" || typeof EventSource === "undefined") {
      return;
    }
    const source = new EventSource(
      `/api/v1/events/stream?organisationId=${encodeURIComponent(orgId)}`,
    );
    const handler = (event: MessageEvent<string>): void => {
      if (event.type === "ping") return;
      const keys = AFFECTED_QUERIES[event.type] ?? [];
      for (const key of keys) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    };
    const types = Object.keys(AFFECTED_QUERIES);
    for (const type of types) source.addEventListener(type, handler);
    source.addEventListener("open", () => setConnected(true));
    // EventSource reconnects automatically; keep the flag honest for the UI.
    source.addEventListener("error", () => setConnected(false));

    return () => {
      for (const type of types) source.removeEventListener(type, handler);
      source.close();
      setConnected(false);
    };
  }, [orgId, queryClient]);

  return { connected };
}
