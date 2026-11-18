"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Shield, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError, api } from "@/lib/api";
import type { CustomRoleDto, MemberDto } from "@/lib/types";
import { titleCase } from "@/lib/utils";

const PERMISSION_LABELS: Record<string, string> = {
  "org:read": "View organisation",
  "org:manage": "Manage organisation (incl. deletion)",
  "members:read": "View members",
  "members:manage": "Manage members",
  "invitations:manage": "Invite members",
  "settings:read": "View settings",
  "settings:manage": "Manage settings",
  "leads:read": "View leads",
  "leads:write": "Create and edit leads",
  "campaigns:read": "View campaigns",
  "campaigns:write": "Create and edit campaigns",
  "campaigns:send": "Send campaigns",
  "conversations:read": "View conversations",
  "conversations:write": "Reply and take over conversations",
  "calls:read": "View calls",
  "calls:write": "Start and control calls",
  "crm:read": "View CRM data",
  "crm:manage": "Manage CRM sync and records",
  "approvals:read": "View approvals",
  "approvals:decide": "Approve or reject actions",
  "integrations:read": "View integrations",
  "integrations:manage": "Configure integrations and credentials",
  "audit:read": "View audit log",
  "billing:manage": "Manage billing",
};

/** Grouped for readability: "org:read" → "org". */
function groupPermissions(permissions: string[]): Array<{ group: string; items: string[] }> {
  const groups = new Map<string, string[]>();
  for (const p of permissions) {
    const group = p.split(":")[0] ?? "other";
    groups.set(group, [...(groups.get(group) ?? []), p]);
  }
  return [...groups.entries()].map(([group, items]) => ({ group, items }));
}

export function RolesManager({ canManage }: { canManage: boolean }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = React.useState<CustomRoleDto | "new" | null>(null);

  const roles = useQuery<CustomRoleDto[]>({
    queryKey: ["roles"],
    queryFn: () => api.get<CustomRoleDto[]>("/organisations/current/roles"),
  });
  const permissions = useQuery<string[]>({
    queryKey: ["roles", "permissions"],
    queryFn: () => api.get<string[]>("/organisations/current/roles/permissions"),
  });
  const members = useQuery<MemberDto[]>({
    queryKey: ["members"],
    queryFn: () => api.get<MemberDto[]>("/organisations/current/members"),
  });

  const removeRole = useMutation({
    mutationFn: (id: string) => api.delete(`/organisations/current/roles/${id}`),
    onSuccess: () => {
      toast.success("Role deleted");
      void queryClient.invalidateQueries({ queryKey: ["roles"] });
      void queryClient.invalidateQueries({ queryKey: ["members"] });
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : "Could not delete the role"),
  });

  const assign = useMutation({
    mutationFn: ({ memberId, customRoleId }: { memberId: string; customRoleId: string | null }) =>
      api.post(`/organisations/current/roles/assign/${memberId}`, { customRoleId }),
    onSuccess: () => {
      toast.success("Custom role updated");
      void queryClient.invalidateQueries({ queryKey: ["members"] });
      void queryClient.invalidateQueries({ queryKey: ["session"] });
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : "Could not assign the role"),
  });

  const roleItems = roles.data ?? [];
  const memberItems = members.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Shield className="size-4 text-muted-foreground" aria-hidden="true" />
            Custom roles
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Optional per-organisation permission sets. Assigning a custom role replaces that
            member&apos;s system role permissions (the OWNER role cannot be replaced).
          </p>
        </div>
        {canManage ? (
          <Button variant="outline" onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" /> New role
          </Button>
        ) : null}
      </div>

      {roles.isError ? (
        <p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {roles.error instanceof ApiError ? roles.error.message : "Could not load roles"}
        </p>
      ) : roleItems.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          No custom roles yet. System roles (Admin, Member, Viewer) still apply.
        </p>
      ) : (
        <div className="divide-y rounded-lg border bg-card">
          {roleItems.map((role) => (
            <div key={role.id} className="flex flex-wrap items-start gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{role.name}</span>
                  <Badge variant="secondary">
                    {role.memberCount} {role.memberCount === 1 ? "member" : "members"}
                  </Badge>
                  <Badge variant="outline">{role.permissions.length} permissions</Badge>
                </div>
                {role.description ? (
                  <p className="mt-1 text-sm text-muted-foreground">{role.description}</p>
                ) : null}
                <p className="mt-1 text-xs text-muted-foreground">
                  {role.permissions.map((p) => PERMISSION_LABELS[p] ?? p).join(" · ")}
                </p>
              </div>
              {canManage ? (
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(role)} title="Edit role">
                    <Pencil aria-hidden="true" />
                    <span className="sr-only">Edit {role.name}</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => removeRole.mutate(role.id)}
                    disabled={removeRole.isPending || role.memberCount > 0}
                    title={
                      role.memberCount > 0
                        ? "Reassign members before deleting"
                        : `Delete ${role.name}`
                    }
                  >
                    <Trash2 aria-hidden="true" />
                    <span className="sr-only">Delete {role.name}</span>
                  </Button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {canManage && roleItems.length > 0 && memberItems.length > 0 ? (
        <div className="space-y-2 rounded-lg border bg-card p-4">
          <h3 className="text-sm font-semibold">Assign custom roles</h3>
          <p className="text-sm text-muted-foreground">
            Leave as “System role” to keep the role matrix (Admin/Member/Viewer).
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {memberItems
              .filter((m) => m.role !== "OWNER")
              .map((member) => (
                <label key={member.id} className="flex flex-col gap-1 text-sm">
                  <span className="text-muted-foreground">{member.email}</span>
                  <Select
                    aria-label={`Custom role for ${member.email}`}
                    value={member.customRole?.id ?? ""}
                    disabled={assign.isPending}
                    onChange={(event) =>
                      assign.mutate({
                        memberId: member.id,
                        customRoleId: event.target.value || null,
                      })
                    }
                  >
                    <option value="">System role — {titleCase(member.role)}</option>
                    {roleItems.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </Select>
                </label>
              ))}
          </div>
        </div>
      ) : null}

      <RoleDialog
        open={editing !== null}
        role={editing === "new" ? null : editing}
        permissions={permissions.data ?? []}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        onSaved={() => {
          setEditing(null);
          void queryClient.invalidateQueries({ queryKey: ["roles"] });
        }}
      />
    </div>
  );
}

function RoleDialog({
  open,
  role,
  permissions,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  role: CustomRoleDto | null;
  permissions: string[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [selected, setSelected] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setName(role?.name ?? "");
    setDescription(role?.description ?? "");
    setSelected(role?.permissions ?? []);
    setError(null);
  }, [open, role]);

  const save = useMutation({
    mutationFn: () => {
      const body = { name, description: description || null, permissions: selected };
      return role
        ? api.patch(`/organisations/current/roles/${role.id}`, body)
        : api.post("/organisations/current/roles", body);
    },
    onSuccess: () => {
      toast.success(role ? "Role updated" : "Role created");
      onSaved();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Could not save the role"),
  });

  const toggle = (permission: string): void =>
    setSelected((prev) =>
      prev.includes(permission) ? prev.filter((p) => p !== permission) : [...prev, permission],
    );

  const groups = groupPermissions(permissions.length > 0 ? permissions : Object.keys(PERMISSION_LABELS));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{role ? `Edit ${role.name}` : "New custom role"}</DialogTitle>
          <DialogDescription>
            Select the permissions this role grants. It applies only within this organisation.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            save.mutate();
          }}
        >
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" htmlFor="role-name">
              <Input
                id="role-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                required
                placeholder="Sales reviewer"
              />
            </Field>
            <Field label="Description (optional)" htmlFor="role-description">
              <Input
                id="role-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={300}
              />
            </Field>
          </div>
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">Permissions</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {groups.map(({ group, items }) => (
                <div key={group} className="space-y-1.5 rounded-md border p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {titleCase(group)}
                  </p>
                  {items.map((permission) => (
                    <label key={permission} className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-0.5 accent-primary"
                        checked={selected.includes(permission)}
                        onChange={() => toggle(permission)}
                      />
                      <span>{PERMISSION_LABELS[permission] ?? permission}</span>
                    </label>
                  ))}
                </div>
              ))}
            </div>
          </fieldset>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending || !name.trim() || selected.length === 0}>
              {save.isPending ? "Saving…" : role ? "Save changes" : "Create role"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
