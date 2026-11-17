"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useOrgStore } from "@/lib/stores";
import type {
  ApprovalPolicy,
  BusinessData,
  MembershipDto,
} from "@/lib/types";
import { parseList } from "@/lib/utils";

const STEPS = [
  "Organisation",
  "Business profile",
  "Ideal customer profile",
  "Goals",
  "Approval policies",
  "Done",
] as const;

export default function OnboardingPage() {
  const router = useRouter();
  const session = useSession();
  const orgStore = useOrgStore();
  const queryClient = useQueryClient();

  const [step, setStep] = React.useState(0);
  const [needsOrg, setNeedsOrg] = React.useState(false);
  const [orgName, setOrgName] = React.useState("");

  const business = useQuery<BusinessData>({
    queryKey: ["business"],
    queryFn: () => api.get<BusinessData>("/business"),
    enabled:
      !needsOrg &&
      session.isSuccess &&
      resolveHasOrg(session.data?.memberships, orgStore.organisationId),
  });

  // A user with no memberships must create an organisation first.
  React.useEffect(() => {
    if (session.isSuccess) {
      const memberships = session.data.memberships ?? [];
      if (memberships.length === 0) {
        setNeedsOrg(true);
      } else {
        const stored = orgStore.organisationId;
        if (!stored || !memberships.some((m) => m.organisationId === stored)) {
          const first = memberships[0];
          if (first) orgStore.setOrg(first.organisationId, first.organisationName);
        }
      }
    }
  }, [session.isSuccess, session.data, orgStore]);

  if (session.isPending) {
    return (
      <Centered>
        <Skeleton className="h-96 w-full" />
      </Centered>
    );
  }

  if (session.isError) {
    return (
      <Centered>
        <ErrorState
          error={session.error}
          retry={() => {
            void session.refetch();
          }}
        />
      </Centered>
    );
  }

  const hasOrg = session.data.memberships.length > 0;
  return (
    <div className="flex min-h-screen flex-col items-center bg-muted/40 p-4 py-10">
      <h1 className="mb-2 text-xl font-semibold tracking-tight">Set up your workspace</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Step {Math.min(step + (hasOrg ? 1 : 0), STEPS.length - 1)} of {STEPS.length - 1} ·{" "}
        {STEPS[Math.min(step + (hasOrg ? 1 : 0), STEPS.length - 1)]}
      </p>

      <div className="w-full max-w-2xl">
        <Card>
          <CardContent className="pt-6">
            {step === 0 && needsOrg ? (
              <CreateOrgStep
                orgName={orgName}
                onNameChange={setOrgName}
                onCreated={(membership) => {
                  orgStore.setOrg(membership.organisationId, membership.organisationName);
                  setNeedsOrg(false);
                  queryClient.clear();
                  setStep(1);
                }}
              />
            ) : step === 0 && hasOrg ? (
              <IntroStep onStart={() => setStep(1)} />
            ) : step === 1 ? (
              <ProfileStep
                initial={business.data?.profile ?? null}
                loading={business.isPending}
                onNext={() => setStep(2)}
                onBack={() => setStep(0)}
              />
            ) : step === 2 ? (
              <IcpStep
                initial={business.data?.icp ?? null}
                loading={business.isPending}
                onNext={() => setStep(3)}
                onBack={() => setStep(1)}
              />
            ) : step === 3 ? (
              <GoalsStep
                initial={business.data?.goals ?? null}
                loading={business.isPending}
                onNext={() => setStep(4)}
                onBack={() => setStep(2)}
              />
            ) : step === 4 ? (
              <PoliciesStep
                initial={business.data?.approvalPolicies ?? null}
                loading={business.isPending}
                onNext={() => setStep(5)}
                onBack={() => setStep(3)}
              />
            ) : (
              <FinishStep
                onBack={() => setStep(4)}
                onDone={() => router.replace("/")}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function resolveHasOrg(
  memberships: MembershipDto[] | undefined,
  selected: string | null,
): boolean {
  if (!memberships) return false;
  if (memberships.length === 0) return false;
  return selected === null || memberships.some((m) => m.organisationId === selected);
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-2xl">{children}</div>
    </div>
  );
}

function IntroStep({ onStart }: { onStart: () => void }) {
  return (
    <div className="space-y-4">
      <CardHeader className="p-0">
        <CardTitle>Welcome</CardTitle>
        <CardDescription>
          Five quick steps so the agents know who to target and how boldly to act:
          business profile, ideal customer profile, monthly goals, and approval
          policies. You can change everything later in Settings.
        </CardDescription>
      </CardHeader>
      <Button onClick={onStart}>
        Get started <ArrowRight aria-hidden="true" />
      </Button>
    </div>
  );
}

function CreateOrgStep({
  orgName,
  onNameChange,
  onCreated,
}: {
  orgName: string;
  onNameChange: (value: string) => void;
  onCreated: (membership: MembershipDto) => void;
}) {
  const [error, setError] = React.useState<string | null>(null);

  const create = useMutation({
    mutationFn: () => api.post<MembershipDto>("/organisations", { name: orgName.trim() }),
    onSuccess: (membership) => {
      toast.success(`Organisation “${membership.organisationName}” created`);
      onCreated(membership);
    },
    onError: (caught) => {
      setError(errorMessage(caught, "Could not create the organisation"));
    },
  });

  return (
    <div className="space-y-4">
      <CardHeader className="p-0">
        <CardTitle>Create your organisation</CardTitle>
        <CardDescription>
          Your account isn&apos;t part of an organisation yet. Create one to start
          using the platform.
        </CardDescription>
      </CardHeader>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <Field label="Organisation name" htmlFor="onb-org">
        <Input
          id="onb-org"
          value={orgName}
          onChange={(event) => onNameChange(event.target.value)}
          placeholder="Acme Ltd"
        />
      </Field>
      <Button
        onClick={() => create.mutate()}
        disabled={create.isPending || orgName.trim().length === 0}
        title={orgName.trim().length === 0 ? "Enter a name first" : undefined}
      >
        {create.isPending ? (
          <>
            <Loader2 className="animate-spin" aria-hidden="true" /> Creating…
          </>
        ) : (
          "Create organisation"
        )}
      </Button>
    </div>
  );
}

function StepHeader({ title, description }: { title: string; description: string }) {
  return (
    <CardHeader className="p-0">
      <CardTitle>{title}</CardTitle>
      <CardDescription>{description}</CardDescription>
    </CardHeader>
  );
}

function StepNav({
  onBack,
  onNext,
  nextDisabled,
  nextTitle,
  loading,
  nextLabel = "Next",
}: {
  onBack: () => void;
  onNext: () => void;
  nextDisabled?: boolean;
  nextTitle?: string;
  loading?: boolean;
  nextLabel?: string;
}) {
  return (
    <div className="flex justify-between border-t pt-4">
      <Button variant="outline" onClick={onBack}>
        <ArrowLeft aria-hidden="true" /> Back
      </Button>
      <Button
        onClick={onNext}
        disabled={loading || nextDisabled}
        title={nextDisabled ? nextTitle : undefined}
      >
        {loading ? "Saving…" : nextLabel} <ArrowRight aria-hidden="true" />
      </Button>
    </div>
  );
}

function errorMessage(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

function ProfileStep({
  initial,
  loading,
  onNext,
  onBack,
}: {
  initial: BusinessData["profile"] | null;
  loading: boolean;
  onNext: () => void;
  onBack: () => void;
}) {
  const [form, setForm] = React.useState({
    industry: "",
    website: "",
    description: "",
    products: "",
    valueProposition: "",
    targetCustomers: "",
    territory: "",
  });

  React.useEffect(() => {
    if (initial) {
      setForm({
        industry: initial.industry ?? "",
        website: initial.website ?? "",
        description: initial.description ?? "",
        products: initial.products ?? "",
        valueProposition: initial.valueProposition ?? "",
        targetCustomers: initial.targetCustomers ?? "",
        territory: initial.territory ?? "",
      });
    }
  }, [initial]);

  const save = useMutation({
    mutationFn: () =>
      api.put("/business/profile", {
        industry: form.industry || undefined,
        website: form.website || undefined,
        description: form.description || undefined,
        products: form.products || undefined,
        valueProposition: form.valueProposition || undefined,
        targetCustomers: form.targetCustomers || undefined,
        territory: form.territory || undefined,
      }),
    onSuccess: onNext,
    onError: (error) => toast.error(errorMessage(error, "Save failed")),
  });

  function update(key: keyof typeof form) {
    return (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((previous) => ({ ...previous, [key]: event.target.value }));
  }

  return (
    <div className="space-y-4">
      <StepHeader
        title="Business profile"
        description="How agents describe and sell your company. Everything is editable later."
      />
      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Industry" htmlFor="ob-industry">
            <Input id="ob-industry" value={form.industry} onChange={update("industry")} />
          </Field>
          <Field label="Website" htmlFor="ob-website">
            <Input id="ob-website" type="url" value={form.website} onChange={update("website")} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="What you sell" htmlFor="ob-products">
              <Textarea id="ob-products" rows={3} value={form.products} onChange={update("products")} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Value proposition" htmlFor="ob-value">
              <Textarea id="ob-value" rows={2} value={form.valueProposition} onChange={update("valueProposition")} />
            </Field>
          </div>
          <Field label="Target customers" htmlFor="ob-target">
            <Input id="ob-target" value={form.targetCustomers} onChange={update("targetCustomers")} />
          </Field>
          <Field label="Territory" htmlFor="ob-territory">
            <Input id="ob-territory" value={form.territory} onChange={update("territory")} />
          </Field>
        </div>
      )}
      <StepNav
        onBack={onBack}
        onNext={() => save.mutate()}
        loading={save.isPending}
      />
    </div>
  );
}

function IcpStep({
  initial,
  loading,
  onNext,
  onBack,
}: {
  initial: BusinessData["icp"] | null;
  loading: boolean;
  onNext: () => void;
  onBack: () => void;
}) {
  const [industries, setIndustries] = React.useState("");
  const [locations, setLocations] = React.useState("");
  const [keywords, setKeywords] = React.useState("");
  const [exclusions, setExclusions] = React.useState("");
  const [minScore, setMinScore] = React.useState("70");

  React.useEffect(() => {
    if (initial) {
      setIndustries(initial.industries.join(", "));
      setLocations(initial.locations.join(", "));
      setKeywords(initial.keywords.join(", "));
      setExclusions(initial.exclusions.join(", "));
      setMinScore(initial.minScore?.toString() ?? "70");
    }
  }, [initial]);

  const save = useMutation({
    mutationFn: () =>
      api.put("/business/icp", {
        industries: parseList(industries),
        locations: parseList(locations),
        keywords: parseList(keywords),
        exclusions: parseList(exclusions),
        scoringWeights: {
          industry: 30,
          location: 20,
          size: 15,
          businessFit: 20,
          engagement: 10,
          dataQuality: 5,
        },
        minScore: minScore ? Number.parseInt(minScore, 10) : undefined,
      }),
    onSuccess: onNext,
    onError: (error) => toast.error(errorMessage(error, "Save failed")),
  });

  return (
    <div className="space-y-4">
      <StepHeader
        title="Ideal customer profile"
        description="Who counts as a good lead. A balanced default scoring weight is applied — fine-tune it later in Settings."
      />
      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <div className="grid gap-4">
          <Field label="Industries (comma-separated)" htmlFor="ob-icp-industries">
            <Input id="ob-icp-industries" value={industries} onChange={(e) => setIndustries(e.target.value)} placeholder="SaaS, Fintech" />
          </Field>
          <Field label="Locations (comma-separated)" htmlFor="ob-icp-locations">
            <Input id="ob-icp-locations" value={locations} onChange={(e) => setLocations(e.target.value)} placeholder="London, Berlin" />
          </Field>
          <Field label="Keywords (optional)" htmlFor="ob-icp-keywords">
            <Input id="ob-icp-keywords" value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="series B, hiring sales" />
          </Field>
          <Field label="Exclusions (optional)" htmlFor="ob-icp-exclusions">
            <Input id="ob-icp-exclusions" value={exclusions} onChange={(e) => setExclusions(e.target.value)} placeholder="competitors, agencies" />
          </Field>
          <Field label="Minimum score (0–100)" htmlFor="ob-icp-min">
            <Input id="ob-icp-min" type="number" min={0} max={100} value={minScore} onChange={(e) => setMinScore(e.target.value)} />
          </Field>
        </div>
      )}
      <StepNav
        onBack={onBack}
        onNext={() => save.mutate()}
        loading={save.isPending}
        nextDisabled={parseList(industries).length === 0 || parseList(locations).length === 0}
        nextTitle="Enter at least one industry and one location"
      />
    </div>
  );
}

function GoalsStep({
  initial,
  loading,
  onNext,
  onBack,
}: {
  initial: BusinessData["goals"] | null;
  loading: boolean;
  onNext: () => void;
  onBack: () => void;
}) {
  const [meetings, setMeetings] = React.useState("");
  const [revenue, setRevenue] = React.useState("");
  const [qualified, setQualified] = React.useState("");

  React.useEffect(() => {
    if (initial) {
      setMeetings(initial.monthlyMeetings?.toString() ?? "");
      setRevenue(initial.monthlyRevenue?.toString() ?? "");
      setQualified(initial.monthlyQualifiedLeads?.toString() ?? "");
    }
  }, [initial]);

  const save = useMutation({
    mutationFn: () =>
      api.put("/business/goals", {
        monthlyMeetings: meetings ? Number.parseInt(meetings, 10) : undefined,
        monthlyRevenue: revenue ? Number.parseInt(revenue, 10) : undefined,
        monthlyQualifiedLeads: qualified ? Number.parseInt(qualified, 10) : undefined,
      }),
    onSuccess: onNext,
    onError: (error) => toast.error(errorMessage(error, "Save failed")),
  });

  return (
    <div className="space-y-4">
      <StepHeader
        title="Monthly goals"
        description="Optional targets shown in progress tracking."
      />
      {loading ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Meetings / month" htmlFor="ob-g-meetings">
            <Input id="ob-g-meetings" type="number" min={0} value={meetings} onChange={(e) => setMeetings(e.target.value)} />
          </Field>
          <Field label="Revenue / month" htmlFor="ob-g-revenue">
            <Input id="ob-g-revenue" type="number" min={0} value={revenue} onChange={(e) => setRevenue(e.target.value)} />
          </Field>
          <Field label="Qualified leads / month" htmlFor="ob-g-qualified">
            <Input id="ob-g-qualified" type="number" min={0} value={qualified} onChange={(e) => setQualified(e.target.value)} />
          </Field>
        </div>
      )}
      <StepNav onBack={onBack} onNext={() => save.mutate()} loading={save.isPending} />
    </div>
  );
}

function PoliciesStep({
  initial,
  loading,
  onNext,
  onBack,
}: {
  initial: ApprovalPolicy[] | null;
  loading: boolean;
  onNext: () => void;
  onBack: () => void;
}) {
  const [state, setState] = React.useState<Record<string, boolean>>({
    CAMPAIGN_LAUNCH: true,
    OUTBOUND_CALL: true,
    MEETING_BOOKING: false,
    CRM_SYNC: false,
  });

  React.useEffect(() => {
    if (initial && initial.length > 0) {
      // Merge server policies over the defaults without depending on `state`.
      setState((previous) => {
        const next: Record<string, boolean> = { ...previous };
        for (const policy of initial) {
          next[policy.actionType] = policy.enabled;
        }
        return next;
      });
    }
  }, [initial]);

  const save = useMutation({
    mutationFn: () =>
      api.put(
        "/business/approval-policies",
        Object.entries(state).map(([actionType, enabled]) => ({
          actionType,
          enabled,
          conditions: null,
        })),
      ),
    onSuccess: onNext,
    onError: (error) => toast.error(errorMessage(error, "Save failed")),
  });

  return (
    <div className="space-y-4">
      <StepHeader
        title="Human approval policies"
        description="Where the agents must stop and wait for a human decision. You can require approval for sensitive actions."
      />
      {loading ? (
        <Skeleton className="h-32 w-full" />
      ) : (
        <div className="space-y-3">
          {[
            { key: "CAMPAIGN_LAUNCH", label: "Campaign launch", hint: "Approve campaigns before messages are sent." },
            { key: "OUTBOUND_CALL", label: "Outbound calls", hint: "Approve calls the AI wants to place." },
            { key: "MEETING_BOOKING", label: "Meeting booking", hint: "Approve calendar bookings made by agents." },
            { key: "CRM_SYNC", label: "CRM sync", hint: "Approve pushing records to your CRM." },
          ].map((item) => (
            <div key={item.key} className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">{item.label}</p>
                <p className="text-xs text-muted-foreground">{item.hint}</p>
              </div>
              <Switch
                label={`${item.label} requires approval`}
                checked={state[item.key] ?? false}
                onCheckedChange={(checked) =>
                  setState((previous) => ({ ...previous, [item.key]: checked }))
                }
              />
            </div>
          ))}
        </div>
      )}
      <StepNav onBack={onBack} onNext={() => save.mutate()} loading={save.isPending} />
    </div>
  );
}

function FinishStep({
  onBack,
  onDone,
}: {
  onBack: () => void;
  onDone: () => void;
}) {
  const complete = useMutation({
    mutationFn: () =>
      api.post<{ completedAt: string }>("/business/onboarding/complete"),
    onSuccess: () => {
      toast.success("Setup complete");
      onDone();
    },
    onError: (error) => toast.error(errorMessage(error, "Could not complete setup")),
  });

  return (
    <div className="space-y-4">
      <StepHeader
        title="You're all set"
        description="Complete onboarding to unlock the dashboard. Every step can be revisited in Settings."
      />
      <ul className="space-y-2 text-sm">
        {["Business profile", "Ideal customer profile", "Monthly goals", "Approval policies"].map(
          (item) => (
            <li key={item} className="flex items-center gap-2">
              <Check className="size-4 text-emerald-600" aria-hidden="true" /> {item}
            </li>
          ),
        )}
      </ul>
      <StepNav onBack={onBack} onNext={() => complete.mutate()} loading={complete.isPending} nextLabel="Finish setup" />
    </div>
  );
}
