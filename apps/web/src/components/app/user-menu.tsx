"use client";

import * as React from "react";
import { LogOut, Settings, User } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { useLogout, useSession } from "@/lib/session";
import { initials } from "@/lib/utils";
import { ThemeToggle } from "./theme-toggle";

export function UserMenu() {
  const session = useSession();
  const logout = useLogout();
  const [loggingOut, setLoggingOut] = React.useState(false);

  const user = session.data;

  return (
    <div className="flex items-center gap-1">
      <ThemeToggle />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full"
            disabled={!user}
            title={!user ? "Loading user…" : "Account menu"}
          >
            <span
              aria-hidden="true"
              className="flex size-8 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
            >
              {user ? initials(user.name, user.email) : <User className="size-4" />}
            </span>
            <span className="sr-only">Account menu</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="font-medium">
            <span className="block truncate">{user?.name ?? "—"}</span>
            <span className="block truncate text-xs font-normal text-muted-foreground">
              {user?.email ?? ""}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <a href="/settings">
              <Settings aria-hidden="true" /> Settings
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              setLoggingOut(true);
              void logout().finally(() => setLoggingOut(false));
            }}
            disabled={loggingOut}
            title={loggingOut ? "Signing out…" : undefined}
          >
            <LogOut aria-hidden="true" /> {loggingOut ? "Signing out…" : "Sign out"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
