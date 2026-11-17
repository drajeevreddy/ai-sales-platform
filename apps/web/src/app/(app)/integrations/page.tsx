"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, KeyRound, Plug, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ApiError, api } from "@/lib/api";
import { usePermissions } from "@/lib/use-permissions";
import type { IntegrationCard } from "@/lib/types";
import { formatDate, titleCase } from "@/lib/utils";

function statusVariant(status: string): "success" | "warning" | "destructive" | "secondary" {
  if (status === "ACTIVE" || status === "SANDBOX") return status === "SANDBOX" ? "warning" : "success";
  if (status === "ERROR" || status === "FAILED") return "destructive";
  if (status === "NEEDS_CONFIG" || status === "DISCONNECTED") return "warning";
  return "secondary";
}

export default function IntegrationsPage() {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canManage = can("integrations:manage");

  const integrations = useQuery<IntegrationCard[]>({
    queryKey: ["integrations"],
    queryFn: () => api.get<IntegrationCard[]>("/integrations"),
  });

  const [configureTarget, setConfigureTarget] = React.useState<IntegrationCard | null>(null);
  const [sandboxTarget, setSandboxTarget] = React.useState<IntegrationCard | null>(null);

  const items = integrations.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Integrations"
        description="Provider credentials are encrypted at rest and never returned to the browser."
      />

      {integrations.isPending ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      ) : integrations.isError ? (
        <ErrorState
          error={integrations.error}
          retry={() => {
            void integrations.refetch();
          }}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Plug}
          title="No integrations configured"
          description="Provider cards appear here once the platform registers them."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((integration) => (
            <Card key={`${integration.providerType}:${integration.provider}`}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">
                      {titleCase(integration.provider)}{" "}
                      <span className="text-sm font-normal text-muted-foreground">
                        ({titleCase(integration.providerType)})
                      </span>
                    </CardTitle>
                  </div>
                  <Badge variant={statusVariant(integration.status)}>
                    {titleCase(integration.status)}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p className="flex items-center gap-2">
                  <KeyRound className="size-4 text-muted-foreground" aria-hidden="true" />
                  {integration.hasCredentials
                    ? "Credentials stored (encrypted)"
                    : "No credentials stored yet"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Last checked:{" "}
                  {integration.lastCheckedAt ? formatDate(integration.lastCheckedAt) : "never"}
                </p>
                {integration.lastError ? (
                  <p role="alert" className="text-xs text-destructive">
                    {integration.lastError}
                  </p>
                ) : null}
              </CardContent>
              <CardFooter className="gap-2">
                {canManage ? (
                  <>
                    <Button variant="outline" size="sm" onClick={() => setConfigureTarget(integration)}>
                      <ShieldCheck aria-hidden="true" /> Configure
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setSandboxTarget(integration)}>
                      <FlaskConical aria-hidden="true" /> Switch to sandbox
                    </Button>
                  </>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Read-only — integrations:manage required to configure.
                  </span>
                )}
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      <ConfigureDialog
        target={configureTarget}
        onClose={() => setConfigureTarget(null)}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ["integrations"] });
        }}
      />

      <ConfirmDialog
        open={sandboxTarget !== null}
        onOpenChange={(open) => !open && setSandboxTarget(null)}
        title="Switch to sandbox mode"
        description="Sandbox mode uses an internal mock instead of the real provider. It is explicitly labelled in the UI and no external calls are made."
        confirmLabel="Switch to sandbox"
        loading={false}
        onConfirm={() => {
          const target = sandboxTarget;
          setSandboxTarget(null);
          if (!target) return;
          void api
            .post(
              `/integrations/${target.providerType}/${target.provider}/activate-sandbox`,
            )
            .then(() => {
              toast.success("Switched to sandbox mode");
              void queryClient.invalidateQueries({ queryKey: ["integrations"] });
            })
            .catch((error: unknown) => {
              toast.error(error instanceof ApiError ? error.message : "Switch failed");
            });
        }}
      />
    </div>
  );
}

function ConfigureDialog({
  target,
  onClose,
  onSaved,
}: {
  target: IntegrationCard | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [secretName, setSecretName] = React.useState("");
  const [secretValue, setSecretValue] = React.useState("");
  const [configJson, setConfigJson] = React.useState("");
  const [configError, setConfigError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (target) {
      setSecretName("");
      setSecretValue("");
      setConfigJson("");
      setConfigError(null);
    }
  }, [target]);

  const save = useMutation({
    mutationFn: () => {
      let config: unknown;
      if (configJson.trim().length > 0) {
        config = JSON.parse(configJson);
      }
      return api.put(`/integrations/${target?.providerType}/${target?.provider}`, {
        ...(config !== undefined ? { config } : {}),
        ...(secretName.trim() && secretValue.trim()
          ? { secrets: { [secretName.trim()]: secretValue.trim() } }
          : {}),
      });
    },
    onSuccess: () => {
      toast.success("Integration saved", {
        description: "Secrets are encrypted at rest and are never displayed again.",
      });
      onClose();
      onSaved();
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Save failed");
    },
  });

  function submit(): void {
    if (configJson.trim().length > 0) {
      try {
        JSON.parse(configJson);
      } catch {
        setConfigError("Config must be valid JSON.");
        return;
      }
    }
    setConfigError(null);
    save.mutate();
  }

  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            Configure {target ? titleCase(target.provider) : ""}
          </DialogTitle>
          <DialogDescription>
            Store credentials securely. They are encrypted with AES-256-GCM and
            never returned by the API.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Credential name" htmlFor="int-secret-name">
            <Input
              id="int-secret-name"
              value={secretName}
              onChange={(event) => setSecretName(event.target.value)}
              placeholder="e.g. apiKey, accessToken, clientId"
            />
          </Field>
          <Field label="Credential value" htmlFor="int-secret-value">
            <Input
              id="int-secret-value"
              type="password"
              value={secretValue}
              onChange={(event) => setSecretValue(event.target.value)}
              autoComplete="off"
            />
          </Field>
          <Field
            label="Extra config (optional JSON)"
            htmlFor="int-config"
            error={configError ?? undefined}
            hint="Provider options that are not secrets, e.g. {&quot;region&quot;: &quot;eu&quot;}"
          >
            <Textarea
              id="int-config"
              rows={3}
              value={configJson}
              onChange={(event) => setConfigJson(event.target.value)}
              className="font-mono text-xs"
              placeholder='{"region": "eu"}'
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={
              save.isPending ||
              ((secretName.trim().length === 0 || secretValue.trim().length === 0) &&
                configJson.trim().length === 0)
            }
            title={
              secretName.trim().length > 0 && secretValue.trim().length === 0
                ? "Enter the credential value"
                : undefined
            }
          >
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
