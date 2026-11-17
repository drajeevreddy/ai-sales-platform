"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/ui/error-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ApiError, api } from "@/lib/api";
import { usePermissions } from "@/lib/use-permissions";
import type { PlanName, SubscriptionDto } from "@/lib/types";
import { formatNumber, titleCase } from "@/lib/utils";

const PLANS: PlanName[] = ["FREE", "STARTER", "GROWTH", "ENTERPRISE"];

export default function BillingPage() {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canManage = can("billing:manage");

  const subscription = useQuery<SubscriptionDto>({
    queryKey: ["subscription"],
    queryFn: () => api.get<SubscriptionDto>("/billing/subscription"),
  });

  const [checkoutTarget, setCheckoutTarget] = React.useState<PlanName | null>(null);

  const checkout = useMutation({
    mutationFn: (plan: PlanName) => api.post<{ subscription: SubscriptionDto }>("/billing/checkout", { plan }),
    onSuccess: () => {
      toast.success("Plan updated (sandbox)", {
        description:
          "Real payment processing needs the Razorpay adapter; the sandbox checkout activates the plan immediately and is labelled as such.",
      });
      void queryClient.invalidateQueries({ queryKey: ["subscription"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Checkout failed");
    },
  });

  const data = subscription.data;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing"
        description="Current plan, limits, and usage. Usage counters reset each billing period."
      />

      {subscription.isPending ? (
        <div className="space-y-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : subscription.isError ? (
        <ErrorState
          error={subscription.error}
          retry={() => {
            void subscription.refetch();
          }}
        />
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CreditCard className="size-4" aria-hidden="true" /> Current plan
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              <span className="text-2xl font-semibold">{data.plan}</span>
              <Badge
                variant={
                  data.status === "ACTIVE" ? "success" : data.status === "PAST_DUE" ? "destructive" : "secondary"
                }
              >
                {titleCase(data.status)}
              </Badge>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Usage this period</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {data.usage.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground sm:col-span-2">
                  No usage recorded yet this period.
                </p>
              ) : (
                data.usage.map((entry) => {
                  const pct =
                    entry.limit > 0 ? Math.min((entry.used / entry.limit) * 100, 100) : 0;
                  return (
                    <div key={entry.metric}>
                      <div className="mb-1 flex items-center justify-between text-sm">
                        <span>{titleCase(entry.metric)}</span>
                        <span className="tabular-nums text-muted-foreground">
                          {formatNumber(entry.used)} / {formatNumber(entry.limit)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-muted">
                        <div
                          className={`h-2 rounded-full ${pct >= 90 ? "bg-destructive" : "bg-primary"}`}
                          style={{ width: `${Math.max(pct, 1)}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <div>
            <h2 className="mb-3 text-lg font-semibold">Change plan</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PLANS.map((plan) => {
                const isCurrent = plan === data.plan;
                return (
                  <Card key={plan} className={isCurrent ? "border-primary" : undefined}>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base">{titleCase(plan)}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {isCurrent ? (
                        <p className="text-sm text-muted-foreground">Current plan</p>
                      ) : canManage ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setCheckoutTarget(plan)}
                        >
                          Switch to {titleCase(plan)}
                        </Button>
                      ) : (
                        <p
                          className="text-sm text-muted-foreground"
                          title="Requires the billing:manage permission (OWNER role)"
                        >
                          OWNER role required to change plan
                        </p>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={checkoutTarget !== null}
        onOpenChange={(open) => !open && setCheckoutTarget(null)}
        title={`Switch to ${checkoutTarget ? titleCase(checkoutTarget) : ""}`}
        description="Sandbox checkout: the plan activates immediately without a real payment. The Razorpay adapter activates once credentials are configured."
        confirmLabel="Activate plan"
        loading={checkout.isPending}
        onConfirm={() => {
          if (checkoutTarget) checkout.mutate(checkoutTarget);
          setCheckoutTarget(null);
        }}
      />
    </div>
  );
}
