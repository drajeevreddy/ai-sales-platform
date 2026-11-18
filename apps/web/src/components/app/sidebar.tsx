"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  Calendar,
  ClipboardCheck,
  CreditCard,
  FolderKanban,
  Gauge,
  Home,
  Inbox,
  MessageSquare,
  Phone,
  Plug,
  ScrollText,
  Settings,
  Users,
  Workflow,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type NavEntry = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
};

type NavGroup = {
  label: string;
  items: NavEntry[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Pipeline",
    items: [
      { href: "/dashboard", label: "Overview", icon: Home },
      { href: "/leads", label: "Leads", icon: Users },
      { href: "/agents", label: "Agents", icon: Bot },
      { href: "/workflows", label: "Workflows", icon: Workflow },
      { href: "/approvals", label: "Approvals", icon: ClipboardCheck },
    ],
  },
  {
    label: "Engagement",
    items: [
      { href: "/campaigns", label: "Campaigns", icon: MessageSquare },
      { href: "/conversations", label: "Conversations", icon: Inbox },
      { href: "/voice-calls", label: "Voice Calls", icon: Phone },
      { href: "/calendar", label: "Calendar", icon: Calendar },
    ],
  },
  {
    label: "Records",
    items: [
      { href: "/crm", label: "CRM", icon: FolderKanban },
      { href: "/analytics", label: "Analytics", icon: Gauge },
    ],
  },
  {
    label: "Workspace",
    items: [
      { href: "/integrations", label: "Integrations", icon: Plug },
      { href: "/team", label: "Team", icon: Users },
      { href: "/billing", label: "Billing", icon: CreditCard },
      { href: "/settings", label: "Settings", icon: Settings },
      { href: "/audit", label: "Audit Log", icon: ScrollText },
    ],
  },
];

export const NAV_ITEMS: NavEntry[] = NAV_GROUPS.flatMap((g) => g.items);

function isActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: NavEntry["icon"];
  active: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13.5px] font-medium transition-colors",
        active
          ? "bg-primary/10 text-primary"
          : "text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      <Icon
        className={cn(
          "size-4 shrink-0 transition-colors",
          active ? "text-primary" : "text-muted-foreground/80 group-hover:text-foreground",
        )}
        aria-hidden="true"
      />
      {label}
    </Link>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 pb-4 pt-1">
      {NAV_GROUPS.map((group, gi) => (
        <div key={group.label} className={cn(gi > 0 && "mt-5")}>
          <p className="px-2.5 pb-1.5 text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted-foreground/70">
            {group.label}
          </p>
          <div className="space-y-0.5">
            {group.items.map((item) => (
              <NavLink
                key={item.href}
                {...item}
                active={isActive(pathname, item.href)}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar() {
  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground lg:flex">
      <div className="flex h-14 items-center border-b px-4">
        <Link href="/dashboard" className="text-sm font-semibold tracking-tight">
          AI Sales Platform
        </Link>
      </div>
      <NavList />
    </aside>
  );
}

export function MobileSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
      <button
        type="button"
        aria-label="Close navigation"
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />
      <div className="absolute inset-y-0 left-0 flex w-64 flex-col bg-sidebar text-sidebar-foreground shadow-xl">
        <div className="flex h-14 items-center justify-between border-b px-4">
          <span className="text-sm font-semibold tracking-tight">AI Sales Platform</span>
          <Button variant="ghost" size="icon" aria-label="Close navigation" onClick={onClose}>
            <X aria-hidden="true" />
          </Button>
        </div>
        <NavList onNavigate={onClose} />
      </div>
    </div>
  );
}
