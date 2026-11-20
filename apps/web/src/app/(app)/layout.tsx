"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Sidebar } from "@/components/app/sidebar";
import { Topbar } from "@/components/app/topbar";
import { useSession } from "@/lib/session";
import { useOrgStore } from "@/lib/stores";
import type { MembershipDto } from "@/lib/types";
import "./hallmark-app.css";

/**
 * Authenticated shell. Guarantees, in order:
 * 1. A valid session exists (401s anywhere send the user to /login).
 * 2. The selected organisation is one the user is actually a member of.
 * 3. No page renders until both are resolved — so every child request is
 *    already correctly org-scoped.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const orgStore = useOrgStore();

  const [orgReady, setOrgReady] = React.useState(false);

  React.useEffect(() => {
    if (!session.isSuccess) return;
    const memberships: MembershipDto[] = session.data.memberships ?? [];
    if (memberships.length === 0) {
      // Registered without an organisation: send them to onboarding to create one.
      router.replace("/onboarding");
      return;
    }
    const storedId = useOrgStore.getState().organisationId;
    const valid = memberships.some((m) => m.organisationId === storedId);
    if (!valid) {
      const first = memberships[0];
      if (first) {
        orgStore.setOrg(first.organisationId, first.organisationName);
        queryClient.clear();
      }
    }
    setOrgReady(true);
  }, [session.isSuccess, session.data, router, orgStore, queryClient]);

  if (session.isPending) {
    return (
      <div className="hallmark-app flex min-h-screen">
        <div className="hidden w-60 shrink-0 border-r lg:block">
          <Skeleton className="mx-4 mt-6 h-6 w-40" />
          <div className="mt-4 space-y-2 px-4">
            {Array.from({ length: 10 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        </div>
        <div className="flex-1">
          <div className="h-14 border-b" />
          <div className="space-y-4 p-6">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-40 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (session.isError) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-lg">
          <ErrorState
            error={session.error}
            retry={() => {
              void session.refetch();
            }}
          />
        </div>
      </div>
    );
  }

  if (!orgReady) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-muted-foreground" role="status">
          Preparing your workspace…
        </p>
      </div>
    );
  }

  return (
    <div className="hallmark-app flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
