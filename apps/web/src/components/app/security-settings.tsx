"use client";

import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Copy, Download, ShieldCheck, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { formatDate } from "@/lib/utils";

interface OrgSummary {
  id: string;
  name: string;
  slug: string;
  plan: string;
  memberCount: number;
  createdAt: string;
  deletionRequestedAt: string | null;
}

interface Enrollment {
  secret: string;
  otpauthUri: string;
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function Section({
  title,
  description,
  children,
  tone = "default",
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  tone?: "default" | "danger";
}) {
  return (
    <section
      className={`space-y-4 rounded-lg border bg-card p-6 ${
        tone === "danger" ? "border-destructive/40" : ""
      }`}
    >
      <div>
        <h2 className={`font-semibold ${tone === "danger" ? "text-destructive" : ""}`}>{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

export function SecuritySettings() {
  return (
    <div className="space-y-6">
      <PasswordSection />
      <MfaSection />
      <DataExportSection />
      <DangerZone />
    </div>
  );
}

function PasswordSection() {
  const [current, setCurrent] = React.useState("");
  const [next, setNext] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: () => api.post("/auth/password/change", { currentPassword: current, newPassword: next }),
    onSuccess: () => {
      toast.success("Password updated. Other sessions were signed out.");
      setCurrent("");
      setNext("");
      setConfirm("");
    },
    onError: (err) => setError(errorText(err, "Could not change the password.")),
  });

  return (
    <Section
      title="Password"
      description="Changing your password signs out every other device. You stay signed in here."
    >
      <form
        className="grid gap-4 sm:max-w-md"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          if (next !== confirm) {
            setError("New passwords do not match");
            return;
          }
          mutation.mutate();
        }}
      >
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <Field label="Current password" htmlFor="pwd-current">
          <Input
            id="pwd-current"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
        </Field>
        <Field label="New password" htmlFor="pwd-new">
          <Input
            id="pwd-new"
            type="password"
            autoComplete="new-password"
            minLength={10}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            required
          />
        </Field>
        <Field label="Confirm new password" htmlFor="pwd-confirm">
          <Input
            id="pwd-confirm"
            type="password"
            autoComplete="new-password"
            minLength={10}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </Field>
        <div>
          <Button type="submit" disabled={mutation.isPending || next.length < 10}>
            {mutation.isPending ? "Saving…" : "Update password"}
          </Button>
        </div>
      </form>
    </Section>
  );
}

function MfaSection() {
  const session = useSession();
  const enabled = session.data?.mfaEnabled ?? false;
  const [enrollment, setEnrollment] = React.useState<Enrollment | null>(null);
  const [code, setCode] = React.useState("");
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const enroll = useMutation({
    mutationFn: () => api.post<Enrollment>("/auth/mfa/enroll"),
    onSuccess: (data) => {
      setError(null);
      setEnrollment(data);
    },
    onError: (err) => setError(errorText(err, "Could not start enrollment.")),
  });

  const enable = useMutation({
    mutationFn: () => api.post<{ enabled: boolean; recoveryCodes: string[] }>("/auth/mfa/enable", { code }),
    onSuccess: (data) => {
      setRecoveryCodes(data.recoveryCodes);
      setEnrollment(null);
      setCode("");
      void session.refetch();
      toast.success("Two-factor authentication enabled");
    },
    onError: (err) => setError(errorText(err, "Invalid code.")),
  });

  const disable = useMutation({
    mutationFn: () => api.post("/auth/mfa/disable", { code }),
    onSuccess: () => {
      setCode("");
      setRecoveryCodes(null);
      void session.refetch();
      toast.success("Two-factor authentication disabled");
    },
    onError: (err) => setError(errorText(err, "Invalid code.")),
  });

  return (
    <Section
      title="Two-factor authentication"
      description="Require a 6-digit code from an authenticator app in addition to your password."
    >
      <div className="flex items-center gap-2 text-sm">
        {enabled ? (
          <Badge variant="success" className="gap-1">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Enabled
          </Badge>
        ) : (
          <Badge variant="secondary" className="gap-1">
            <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" /> Not enabled
          </Badge>
        )}
        <span className="text-muted-foreground">
          {enabled ? "Sign-in requires an authenticator code." : "Turn it on to protect your account."}
        </span>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {recoveryCodes ? (
        <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <p className="font-medium">Save these recovery codes now — they are shown once.</p>
          <ul className="grid grid-cols-2 gap-1 font-mono text-xs sm:grid-cols-4">
            {recoveryCodes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void navigator.clipboard.writeText(recoveryCodes.join("\n"));
              toast.success("Recovery codes copied");
            }}
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy codes
          </Button>
        </div>
      ) : null}

      {enrollment ? (
        <div className="space-y-3 rounded-md border bg-muted/40 p-4">
          <p className="text-sm font-medium">1. Add this secret to your authenticator app</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded bg-background px-2 py-1 font-mono text-sm tracking-wider">
              {enrollment.secret}
            </code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                void navigator.clipboard.writeText(enrollment.secret);
                toast.success("Secret copied");
              }}
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy
            </Button>
          </div>
          <p className="text-xs text-muted-foreground break-all">
            Or open the otpauth link: {enrollment.otpauthUri}
          </p>
          <p className="text-sm font-medium">2. Enter the 6-digit code it generates</p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Code" htmlFor="mfa-enable-code">
              <Input
                id="mfa-enable-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                className="w-40"
              />
            </Field>
            <Button
              type="button"
              disabled={enable.isPending || code.trim().length < 6}
              onClick={() => enable.mutate()}
            >
              {enable.isPending ? "Verifying…" : "Enable 2FA"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEnrollment(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : enabled ? (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            disable.mutate();
          }}
        >
          <Field label="Code to confirm disabling" htmlFor="mfa-disable-code">
            <Input
              id="mfa-disable-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="w-40"
            />
          </Field>
          <Button type="submit" variant="destructive" disabled={disable.isPending || code.trim().length < 6}>
            {disable.isPending ? "Disabling…" : "Disable 2FA"}
          </Button>
        </form>
      ) : (
        <Button type="button" onClick={() => enroll.mutate()} disabled={enroll.isPending}>
          {enroll.isPending ? "Preparing…" : "Enable two-factor authentication"}
        </Button>
      )}
    </Section>
  );
}

function DataExportSection() {
  const [busy, setBusy] = React.useState(false);

  async function download(): Promise<void> {
    setBusy(true);
    try {
      const data = await api.get<unknown>("/organisations/current/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `organisation-export-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success("Export downloaded");
    } catch (error) {
      toast.error(errorText(error, "Export failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      title="Your data"
      description="Download everything this organisation stores: leads, conversations, calls, CRM records, workflows, audit history. Provider secrets are never included."
    >
      <Button type="button" variant="outline" onClick={() => void download()} disabled={busy}>
        <Download className="h-4 w-4" aria-hidden="true" />
        {busy ? "Preparing export…" : "Download JSON export"}
      </Button>
    </Section>
  );
}

function DangerZone() {
  const router = useRouter();
  const [org, setOrg] = React.useState<OrgSummary | null>(null);
  const [confirmation, setConfirmation] = React.useState("");
  const [orgError, setOrgError] = React.useState<string | null>(null);
  const [accountPassword, setAccountPassword] = React.useState("");
  const [accountConfirm, setAccountConfirm] = React.useState("");
  const [accountError, setAccountError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    api
      .get<OrgSummary>("/organisations/current")
      .then((data) => {
        if (active) setOrg(data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const requestDeletion = useMutation({
    mutationFn: () =>
      api.post<{ purgeAfter: string }>("/organisations/current/deletion-request", { confirmation }),
    onSuccess: (data) => {
      toast.success(`Deletion scheduled. Data is purged after ${formatDate(data.purgeAfter)}.`);
      setConfirmation("");
      setOrg((prev) => (prev ? { ...prev, deletionRequestedAt: new Date().toISOString() } : prev));
    },
    onError: (err) => setOrgError(errorText(err, "Could not schedule deletion.")),
  });

  const cancelDeletion = useMutation({
    mutationFn: () => api.delete("/organisations/current/deletion-request"),
    onSuccess: () => {
      toast.success("Deletion cancelled — full access restored");
      setOrg((prev) => (prev ? { ...prev, deletionRequestedAt: null } : prev));
      router.refresh();
    },
    onError: (err) => setOrgError(errorText(err, "Could not cancel deletion.")),
  });

  const deleteAccount = useMutation({
    mutationFn: () => api.post("/auth/account/delete", { password: accountPassword }),
    onSuccess: () => {
      toast.success("Your account has been deleted");
      window.location.assign("/login");
    },
    onError: (err) => setAccountError(errorText(err, "Could not delete the account.")),
  });

  return (
    <Section
      title="Danger zone"
      description="Deleting an organisation removes every tenant-owned record. Deletion is scheduled with a 14-day grace period and can be cancelled until the purge runs."
      tone="danger"
    >
      {org?.deletionRequestedAt ? (
        <div className="space-y-3 rounded-md border border-destructive/40 bg-destructive/5 p-4">
          <p className="text-sm">
            This organisation is pending deletion (requested {formatDate(org.deletionRequestedAt)}).
            All other actions are blocked until you cancel.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => cancelDeletion.mutate()}
            disabled={cancelDeletion.isPending}
          >
            {cancelDeletion.isPending ? "Cancelling…" : "Cancel deletion"}
          </Button>
        </div>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            setOrgError(null);
            requestDeletion.mutate();
          }}
        >
          {orgError ? (
            <p role="alert" className="text-sm text-destructive">
              {orgError}
            </p>
          ) : null}
          <p className="text-sm">
            To schedule deletion, type the organisation slug{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{org?.slug ?? "…"}</code>
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Organisation slug" htmlFor="org-confirm">
              <Input
                id="org-confirm"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                autoComplete="off"
                className="w-64"
              />
            </Field>
            <Button
              type="submit"
              variant="destructive"
              disabled={requestDeletion.isPending || !org || confirmation.trim() !== org.slug}
            >
              {requestDeletion.isPending ? "Scheduling…" : "Schedule deletion"}
            </Button>
          </div>
        </form>
      )}

      <div className="space-y-3 border-t pt-4">
        <h3 className="text-sm font-semibold">Delete your account</h3>
        <p className="text-sm text-muted-foreground">
          Anonymises your profile and signs you out everywhere. Transfer ownership of any shared
          organisation first.
        </p>
        {accountError ? (
          <p role="alert" className="text-sm text-destructive">
            {accountError}
          </p>
        ) : null}
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Password" htmlFor="account-password">
            <Input
              id="account-password"
              type="password"
              autoComplete="current-password"
              value={accountPassword}
              onChange={(e) => setAccountPassword(e.target.value)}
              className="w-56"
            />
          </Field>
          <Field label='Type "DELETE"' htmlFor="account-confirm">
            <Input
              id="account-confirm"
              value={accountConfirm}
              onChange={(e) => setAccountConfirm(e.target.value)}
              className="w-40"
            />
          </Field>
          <Button
            type="button"
            variant="destructive"
            disabled={deleteAccount.isPending || accountConfirm !== "DELETE" || !accountPassword}
            onClick={() => {
              setAccountError(null);
              deleteAccount.mutate();
            }}
          >
            {deleteAccount.isPending ? "Deleting…" : "Delete account"}
          </Button>
        </div>
      </div>
    </Section>
  );
}
