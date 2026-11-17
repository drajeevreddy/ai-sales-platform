"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/session";
import { useOrgStore } from "@/lib/stores";
import type { MembershipDto } from "@/lib/types";

/**
 * Organisation switcher. Lists the memberships returned by /auth/me (never a
 * client-fabricated list) and persists the selection. Switching clears all
 * cached queries so no cross-tenant data lingers in memory or in the UI.
 */
export function OrgSwitcher() {
  const session = useSession();
  const orgStore = useOrgStore();
  const queryClient = useQueryClient();
  const [switching, setSwitching] = React.useState<string | null>(null);

  const memberships: MembershipDto[] = session.data?.memberships ?? [];
  const currentId = orgStore.organisationId;
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  function selectOrg(membership: MembershipDto): void {
    if (membership.organisationId === currentId) return;
    setSwitching(membership.organisationId);
    orgStore.setOrg(membership.organisationId, membership.organisationName);
    queryClient.clear();
    // Full navigation resets page-level state under the new org.
    setTimeout(() => {
      window.location.assign("/");
    }, 0);
  }

  const currentName = mounted
    ? memberships.find((m) => m.organisationId === currentId)?.organisationName ??
      orgStore.organisationName ??
      "Select organisation"
    : "Select organisation";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="max-w-[220px] justify-start gap-2"
          disabled={session.isLoading}
          title={session.isLoading ? "Loading memberships…" : "Switch organisation"}
        >
          <span className="truncate">{currentName}</span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Organisations</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {memberships.length === 0 ? (
          <div className="px-2 py-3 text-sm text-muted-foreground">
            No organisations yet.
          </div>
        ) : (
          memberships.map((membership) => (
            <DropdownMenuItem
              key={membership.organisationId}
              onSelect={() => selectOrg(membership)}
              className="justify-between"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {membership.organisationName}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {membership.role}
                </span>
              </span>
              {membership.organisationId === currentId ? (
                <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
              ) : switching === membership.organisationId ? (
                <span className="text-xs text-muted-foreground">Switching…</span>
              ) : null}
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            window.location.assign("/onboarding");
          }}
        >
          <Plus aria-hidden="true" /> New / setup organisation
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
