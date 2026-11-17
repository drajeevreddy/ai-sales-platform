"use client";

import * as React from "react";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MobileSidebar } from "./sidebar";
import { OrgSwitcher } from "./org-switcher";
import { UserMenu } from "./user-menu";

export function Topbar() {
  const [navOpen, setNavOpen] = React.useState(false);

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
      <div className="ml-auto">
        <UserMenu />
      </div>
      <MobileSidebar open={navOpen} onClose={() => setNavOpen(false)} />
    </header>
  );
}
