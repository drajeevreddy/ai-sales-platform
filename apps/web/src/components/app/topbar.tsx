"use client";

import * as React from "react";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLiveEvents } from "@/lib/use-live-events";
import { MobileSidebar } from "./sidebar";
import { OrgSwitcher } from "./org-switcher";
import { UserMenu } from "./user-menu";

export function Topbar() {
  const [navOpen, setNavOpen] = React.useState(false);
  const { connected } = useLiveEvents();

  return (
    <header className="flex h-14 items-center gap-2 border-b bg-background px-4">
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        aria-label="Open navigation"
        onClick={() => setNavOpen(true)}
      >
        <Menu aria-hidden="true" />
      </Button>
      <OrgSwitcher />
      <div className="ml-auto flex items-center gap-3">
        <span
          className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex"
          title={
            connected
              ? "Live updates connected — lists refresh when agents act"
              : "Live updates reconnecting — data still loads on demand"
          }
          role="status"
          aria-live="polite"
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              connected ? "bg-emerald-500" : "bg-amber-500"
            }`}
          />
          {connected ? "Live" : "Polling"}
        </span>
        <UserMenu />
      </div>
      <MobileSidebar open={navOpen} onClose={() => setNavOpen(false)} />
    </header>
  );
}
