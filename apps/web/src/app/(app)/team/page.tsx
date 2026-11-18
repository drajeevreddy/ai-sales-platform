"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyRow } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { RolesManager } from "@/components/app/roles-manager";
import { ApiError, api } from "@/lib/api";
import { usePermissions } from "@/lib/use-permissions";
import { useSession } from "@/lib/session";
import type { InvitationDto, MemberDto, MemberRole } from "@/lib/types";
import { formatDate, titleCase } from "@/lib/utils";

const ROLES: MemberRole[] = ["ADMIN", "MEMBER", "VIEWER", "OWNER"];

export default function TeamPage() {
  const queryClient = useQueryClient();
  const session = useSession();
  const { can } = usePermissions();
  const canManage = can("members:manage");
  const canInvite = can("invitations:manage");

  const currentUserId = session.data?.id;

  const members = useQuery<MemberDto[]>({
    queryKey: ["members"],
    queryFn: () => api.get<MemberDto[]>("/organisations/current/members"),
  });

  const invitations = useQuery<InvitationDto[]>({
    queryKey: ["invitations"],
    queryFn: () => api.get<InvitationDto[]>("/organisations/current/invitations"),
  });

  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [removeTarget, setRemoveTarget] = React.useState<MemberDto | null>(null);

  const changeRole = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: string }) =>
      api.patch(`/organisations/current/members/${memberId}`, { role }),
    onSuccess: () => {
      toast.success("Role updated");
      void queryClient.invalidateQueries({ queryKey: ["members"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Update failed");
    },
  });

  const removeMember = useMutation({
    mutationFn: (memberId: string) =>
      api.delete(`/organisations/current/members/${memberId}`),
    onSuccess: () => {
      toast.success("Member removed");
      setRemoveTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["members"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Remove failed");
    },
  });

  const deleteInvitation = useMutation({
    mutationFn: (id: string) => api.delete(`/organisations/current/invitations/${id}`),
    onSuccess: () => {
      toast.success("Invitation cancelled");
      void queryClient.invalidateQueries({ queryKey: ["invitations"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Delete failed");
    },
  });

  const memberItems = members.data ?? [];
  const invitationItems = invitations.data ?? [];
  const ownerCount = memberItems.filter((member) => member.role === "OWNER").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team"
        description="Members, roles, and pending invitations. Role changes and removals are recorded in the audit log."
        actions={
          canInvite ? (
            <Button onClick={() => setInviteOpen(true)}>
              <UserPlus aria-hidden="true" /> Invite member
            </Button>
          ) : null
        }
      />

      {members.isPending ? (
        <TableSkeleton rows={3} cols={4} />
      ) : members.isError ? (
        <ErrorState
          error={members.error}
          retry={() => {
            void members.refetch();
          }}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Member</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Joined</TableHead>
              {canManage ? <TableHead className="text-right">Actions</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {memberItems.map((member) => {
              const isSelf = member.userId === currentUserId;
              return (
                <TableRow key={member.id}>
                  <TableCell>
                    <span className="font-medium">{member.name ?? member.email}</span>
                    <span className="block text-xs text-muted-foreground">{member.email}</span>
                  </TableCell>
                  <TableCell>
                    {canManage && !isSelf ? (
                      <Select
                        aria-label={`Role for ${member.email}`}
                        value={member.role}
                        onChange={(event) =>
                          changeRole.mutate({ memberId: member.id, role: event.target.value })
                        }
                        disabled={changeRole.isPending}
                        className="h-8 w-36"
                        title={
                          member.role === "OWNER"
                            ? "Demote the last owner first"
                            : undefined
                        }
                      >
                        {ROLES.map((role) => (
                          <option key={role} value={role} disabled={role === "OWNER" && ownerCount <= 1}>
                            {titleCase(role)}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Badge variant="secondary">{titleCase(member.role)}</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(member.createdAt)}
                  </TableCell>
                  {canManage ? (
                    <TableCell className="text-right">
                      {!isSelf ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setRemoveTarget(member)}
                          title={`Remove ${member.email}`}
                        >
                          <Trash2 aria-hidden="true" />
                          <span className="sr-only">Remove member</span>
                        </Button>
                      ) : null}
                    </TableCell>
                  ) : null}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Pending invitations</h2>
        {invitations.isPending ? (
          <TableSkeleton rows={2} cols={3} />
        ) : invitations.isError ? (
          <ErrorState
            error={invitations.error}
            retry={() => {
              void invitations.refetch();
            }}
          />
        ) : invitationItems.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No pending invitations.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Invited</TableHead>
                {canInvite ? <TableHead className="text-right">Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {invitationItems.map((invitation) => (
                <TableRow key={invitation.id}>
                  <TableCell className="flex items-center gap-2 font-medium">
                    <Mail className="size-4 text-muted-foreground" aria-hidden="true" />
                    {invitation.email}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{titleCase(invitation.role)}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(invitation.createdAt)}
                    {invitation.expiresAt
                      ? ` · expires ${formatDate(invitation.expiresAt)}`
                      : ""}
                  </TableCell>
                  {canInvite ? (
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => deleteInvitation.mutate(invitation.id)}
                        title="Cancel this invitation"
                      >
                        <Trash2 aria-hidden="true" />
                        <span className="sr-only">Cancel invitation</span>
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
              {invitationItems.length === 0 ? (
                <EmptyRow colSpan={4} label="No invitations" />
              ) : null}
            </TableBody>
          </Table>
        )}
      </div>

      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} />

      <RolesManager canManage={canManage} />

      <ConfirmDialog
        open={removeTarget !== null}
        onOpenChange={(open) => !open && setRemoveTarget(null)}
        title="Remove member"
        description={
          removeTarget
            ? `${removeTarget.email} loses access to this organisation immediately.`
            : ""
        }
        confirmLabel="Remove"
        destructive
        loading={removeMember.isPending}
        onConfirm={() => {
          if (removeTarget) removeMember.mutate(removeTarget.id);
        }}
      />
    </div>
  );
}

function InviteDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState("MEMBER");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setEmail("");
      setRole("MEMBER");
      setError(null);
    }
  }, [open]);

  const invite = useMutation({
    mutationFn: () =>
      api.post<InvitationDto>("/organisations/current/invitations", {
        email: email.trim(),
        role,
      }),
    onSuccess: () => {
      toast.success("Invitation sent", {
        description: "The member joins once they accept the emailed link.",
      });
      onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: ["invitations"] });
    },
    onError: (caught) => {
      if (caught instanceof ApiError) setError(caught.message);
      else setError("Could not send invitation");
    },
  });

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Invite a member</DialogTitle>
          <DialogDescription>
            They receive an email with an accept link. Invites expire if unused.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <Field label="Email" htmlFor="invite-email" error={email.length > 0 && !emailValid ? "Enter a valid email address" : undefined}>
            <Input
              id="invite-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="teammate@company.com"
            />
          </Field>
          <Field
            label="Role"
            htmlFor="invite-role"
            hint="OWNER grants full control including billing."
          >
            <Select
              id="invite-role"
              value={role}
              onChange={(event) => setRole(event.target.value)}
            >
              {ROLES.map((option) => (
                <option key={option} value={option}>
                  {titleCase(option)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={invite.isPending}>
            Cancel
          </Button>
          <Button
            onClick={() => invite.mutate()}
            disabled={invite.isPending || !emailValid}
            title={!emailValid ? "Enter a valid email address" : undefined}
          >
            {invite.isPending ? "Inviting…" : "Send invitation"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
