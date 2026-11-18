"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { SecuritySettings } from "@/components/app/security-settings";
import { ErrorState } from "@/components/ui/error-state";
import { Button } from "@/components/ui/button";
import { EmptyRow } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiError, api } from "@/lib/api";
import { usePermissions } from "@/lib/use-permissions";
import type {
  ApprovalPolicy,
  BusinessData,
  BusinessGoals,
  BusinessProfile,
  IcpConfig,
  KnowledgeItem,
  ServiceItem,
} from "@/lib/types";
import { formatDateOnly, formatNumber, parseList } from "@/lib/utils";

const POLICY_ACTIONS = [
  { actionType: "CAMPAIGN_LAUNCH", label: "Campaign launch" },
  { actionType: "OUTBOUND_CALL", label: "Outbound call" },
  { actionType: "MEETING_BOOKING", label: "Meeting booking" },
  { actionType: "CRM_SYNC", label: "CRM sync" },
] as const;

export default function SettingsPage() {
  const { can } = usePermissions();
  const canManage = can("settings:manage");

  const business = useQuery<BusinessData>({
    queryKey: ["business"],
    queryFn: () => api.get<BusinessData>("/business"),
  });

  const loading = business.isPending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Business context, ICP, goals, and policies that drive agent behaviour."
      />
      {!canManage ? (
        <p className="rounded-md border bg-muted/50 p-3 text-sm text-muted-foreground">
          You can view settings but not change them — the settings:manage
          permission (OWNER or ADMIN) is required for edits.
        </p>
      ) : null}

      {business.isError ? (
        <ErrorState
          error={business.error}
          retry={() => {
            void business.refetch();
          }}
        />
      ) : (
        <Tabs defaultValue="profile">
          <TabsList className="flex-wrap">
            <TabsTrigger value="profile">Business profile</TabsTrigger>
            <TabsTrigger value="icp">ICP</TabsTrigger>
            <TabsTrigger value="goals">Goals</TabsTrigger>
            <TabsTrigger value="services">Services</TabsTrigger>
            <TabsTrigger value="policies">Approval policies</TabsTrigger>
            <TabsTrigger value="knowledge">Knowledge</TabsTrigger>
            <TabsTrigger value="security">Security</TabsTrigger>
          </TabsList>

          <TabsContent value="profile">
            {loading || !business.data ? (
              <Skeleton className="h-96 w-full" />
            ) : (
              <ProfileForm
                profile={business.data.profile}
                canManage={canManage}
              />
            )}
          </TabsContent>

          <TabsContent value="icp">
            {loading || !business.data ? (
              <Skeleton className="h-96 w-full" />
            ) : (
              <IcpForm icp={business.data.icp} canManage={canManage} />
            )}
          </TabsContent>

          <TabsContent value="goals">
            {loading || !business.data ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <GoalsForm goals={business.data.goals} canManage={canManage} />
            )}
          </TabsContent>

          <TabsContent value="services">
            {loading || !business.data ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <ServicesTab
                services={business.data.services}
                canManage={canManage}
              />
            )}
          </TabsContent>

          <TabsContent value="policies">
            {loading || !business.data ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <PoliciesTab
                policies={business.data.approvalPolicies}
                canManage={canManage}
              />
            )}
          </TabsContent>

          <TabsContent value="knowledge">
            <KnowledgeTab canManage={canManage} />
          </TabsContent>

          <TabsContent value="security">
            <SecuritySettings />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

function FormCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-4 rounded-lg border bg-card p-6">
      <div>
        <h2 className="font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}

type MutationError = unknown;

function errorMessage(error: MutationError, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function ProfileForm({
  profile,
  canManage,
}: {
  profile: BusinessProfile;
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = React.useState({
    industry: profile.industry ?? "",
    website: profile.website ?? "",
    description: profile.description ?? "",
    products: profile.products ?? "",
    pricing: profile.pricing ?? "",
    valueProposition: profile.valueProposition ?? "",
    targetCustomers: profile.targetCustomers ?? "",
    territory: profile.territory ?? "",
    companySizeMin: profile.companySizeMin?.toString() ?? "",
    companySizeMax: profile.companySizeMax?.toString() ?? "",
    workingHours: profile.workingHours ?? "",
    communicationPreferences: profile.communicationPreferences ?? "",
  });

  React.useEffect(() => {
    setForm({
      industry: profile.industry ?? "",
      website: profile.website ?? "",
      description: profile.description ?? "",
      products: profile.products ?? "",
      pricing: profile.pricing ?? "",
      valueProposition: profile.valueProposition ?? "",
      targetCustomers: profile.targetCustomers ?? "",
      territory: profile.territory ?? "",
      companySizeMin: profile.companySizeMin?.toString() ?? "",
      companySizeMax: profile.companySizeMax?.toString() ?? "",
      workingHours: profile.workingHours ?? "",
      communicationPreferences: profile.communicationPreferences ?? "",
    });
  }, [profile]);

  const save = useMutation({
    mutationFn: () =>
      api.put("/business/profile", {
        industry: form.industry || undefined,
        website: form.website || undefined,
        description: form.description || undefined,
        products: form.products || undefined,
        pricing: form.pricing || undefined,
        valueProposition: form.valueProposition || undefined,
        targetCustomers: form.targetCustomers || undefined,
        territory: form.territory || undefined,
        companySizeMin: form.companySizeMin ? Number.parseInt(form.companySizeMin, 10) : undefined,
        companySizeMax: form.companySizeMax ? Number.parseInt(form.companySizeMax, 10) : undefined,
        workingHours: form.workingHours || undefined,
        communicationPreferences: form.communicationPreferences || undefined,
      }),
    onSuccess: () => {
      toast.success("Business profile saved");
      void queryClient.invalidateQueries({ queryKey: ["business"] });
    },
    onError: (error) => toast.error(errorMessage(error, "Save failed")),
  });

  function update(key: keyof typeof form) {
    return (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((previous) => ({ ...previous, [key]: event.target.value }));
  }

  return (
    <FormCard
      title="Business profile"
      description="How the agents describe your company in outreach and calls."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Industry" htmlFor="p-industry">
          <Input id="p-industry" value={form.industry} onChange={update("industry")} disabled={!canManage} />
        </Field>
        <Field label="Website" htmlFor="p-website">
          <Input id="p-website" type="url" value={form.website} onChange={update("website")} disabled={!canManage} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Description" htmlFor="p-description">
            <Textarea id="p-description" rows={3} value={form.description} onChange={update("description")} disabled={!canManage} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Products / services offered" htmlFor="p-products">
            <Textarea id="p-products" rows={3} value={form.products} onChange={update("products")} disabled={!canManage} />
          </Field>
        </div>
        <Field label="Pricing model" htmlFor="p-pricing">
          <Input id="p-pricing" value={form.pricing} onChange={update("pricing")} disabled={!canManage} />
        </Field>
        <Field label="Territory" htmlFor="p-territory">
          <Input id="p-territory" value={form.territory} onChange={update("territory")} disabled={!canManage} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Value proposition" htmlFor="p-value">
            <Textarea id="p-value" rows={3} value={form.valueProposition} onChange={update("valueProposition")} disabled={!canManage} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Target customers" htmlFor="p-target">
            <Textarea id="p-target" rows={2} value={form.targetCustomers} onChange={update("targetCustomers")} disabled={!canManage} />
          </Field>
        </div>
        <Field label="Company size min" htmlFor="p-sizemin">
          <Input id="p-sizemin" type="number" min={1} value={form.companySizeMin} onChange={update("companySizeMin")} disabled={!canManage} />
        </Field>
        <Field label="Company size max" htmlFor="p-sizemax">
          <Input id="p-sizemax" type="number" min={1} value={form.companySizeMax} onChange={update("companySizeMax")} disabled={!canManage} />
        </Field>
        <Field label="Working hours" htmlFor="p-hours" hint="e.g. Mon–Fri 09:00–17:00 Europe/London">
          <Input id="p-hours" value={form.workingHours} onChange={update("workingHours")} disabled={!canManage} />
        </Field>
        <Field label="Communication preferences" htmlFor="p-comm">
          <Input id="p-comm" value={form.communicationPreferences} onChange={update("communicationPreferences")} disabled={!canManage} />
        </Field>
      </div>
      {canManage ? (
        <Button onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save profile"}
        </Button>
      ) : null}
    </FormCard>
  );
}

const WEIGHT_KEYS = ["industry", "location", "size", "businessFit", "engagement", "dataQuality"] as const;
type WeightKey = (typeof WEIGHT_KEYS)[number];

function IcpForm({ icp, canManage }: { icp: IcpConfig; canManage: boolean }) {
  const queryClient = useQueryClient();
  const [industries, setIndustries] = React.useState("");
  const [locations, setLocations] = React.useState("");
  const [keywords, setKeywords] = React.useState("");
  const [exclusions, setExclusions] = React.useState("");
  const [sizeMin, setSizeMin] = React.useState("");
  const [sizeMax, setSizeMax] = React.useState("");
  const [minScore, setMinScore] = React.useState("");
  const [weights, setWeights] = React.useState<Record<WeightKey, string>>({
    industry: "",
    location: "",
    size: "",
    businessFit: "",
    engagement: "",
    dataQuality: "",
  });

  React.useEffect(() => {
    setIndustries(icp.industries.join(", "));
    setLocations(icp.locations.join(", "));
    setKeywords(icp.keywords.join(", "));
    setExclusions(icp.exclusions.join(", "));
    setSizeMin(icp.companySizeMin?.toString() ?? "");
    setSizeMax(icp.companySizeMax?.toString() ?? "");
    setMinScore(icp.minScore?.toString() ?? "");
    setWeights({
      industry: icp.scoringWeights?.industry?.toString() ?? "0",
      location: icp.scoringWeights?.location?.toString() ?? "0",
      size: icp.scoringWeights?.size?.toString() ?? "0",
      businessFit: icp.scoringWeights?.businessFit?.toString() ?? "0",
      engagement: icp.scoringWeights?.engagement?.toString() ?? "0",
      dataQuality: icp.scoringWeights?.dataQuality?.toString() ?? "0",
    });
  }, [icp]);

  const weightSum = WEIGHT_KEYS.reduce((sum, key) => sum + (Number.parseInt(weights[key], 10) || 0), 0);

  const save = useMutation({
    mutationFn: () =>
      api.put("/business/icp", {
        industries: parseList(industries),
        locations: parseList(locations),
        companySizeMin: sizeMin ? Number.parseInt(sizeMin, 10) : undefined,
        companySizeMax: sizeMax ? Number.parseInt(sizeMax, 10) : undefined,
        keywords: parseList(keywords),
        exclusions: parseList(exclusions),
        scoringWeights: Object.fromEntries(
          WEIGHT_KEYS.map((key) => [key, Number.parseInt(weights[key], 10) || 0]),
        ),
        minScore: minScore ? Number.parseInt(minScore, 10) : undefined,
      }),
    onSuccess: () => {
      toast.success("ICP saved");
      void queryClient.invalidateQueries({ queryKey: ["business"] });
    },
    onError: (error) => toast.error(errorMessage(error, "Save failed")),
  });

  const valid =
    weightSum === 100 &&
    parseList(industries).length > 0 &&
    parseList(locations).length > 0;

  return (
    <FormCard
      title="Ideal Customer Profile"
      description="Scoring weights must total 100. Leads scoring at or above the minimum count as ICP matches."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Industries (comma-separated)" htmlFor="icp-industries">
          <Input id="icp-industries" value={industries} onChange={(e) => setIndustries(e.target.value)} disabled={!canManage} placeholder="SaaS, Fintech" />
        </Field>
        <Field label="Locations (comma-separated)" htmlFor="icp-locations">
          <Input id="icp-locations" value={locations} onChange={(e) => setLocations(e.target.value)} disabled={!canManage} placeholder="London, Berlin" />
        </Field>
        <Field label="Keywords" htmlFor="icp-keywords" hint="Signals that boost fit, e.g. “series B, hiring sales”">
          <Input id="icp-keywords" value={keywords} onChange={(e) => setKeywords(e.target.value)} disabled={!canManage} />
        </Field>
        <Field label="Exclusions" htmlFor="icp-exclusions" hint="Never target these, e.g. “competitors, agencies”">
          <Input id="icp-exclusions" value={exclusions} onChange={(e) => setExclusions(e.target.value)} disabled={!canManage} />
        </Field>
        <Field label="Company size min" htmlFor="icp-sizemin">
          <Input id="icp-sizemin" type="number" min={1} value={sizeMin} onChange={(e) => setSizeMin(e.target.value)} disabled={!canManage} />
        </Field>
        <Field label="Company size max" htmlFor="icp-sizemax">
          <Input id="icp-sizemax" type="number" min={1} value={sizeMax} onChange={(e) => setSizeMax(e.target.value)} disabled={!canManage} />
        </Field>
        <Field label="Minimum score (0–100)" htmlFor="icp-minscore">
          <Input id="icp-minscore" type="number" min={0} max={100} value={minScore} onChange={(e) => setMinScore(e.target.value)} disabled={!canManage} />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {WEIGHT_KEYS.map((key) => (
          <Field key={key} label={key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())} htmlFor={`w-${key}`}>
            <Input
              id={`w-${key}`}
              type="number"
              min={0}
              max={100}
              value={weights[key]}
              onChange={(e) => setWeights((previous) => ({ ...previous, [key]: e.target.value }))}
              disabled={!canManage}
            />
          </Field>
        ))}
      </div>
      <p className={weightSum === 100 ? "text-sm text-muted-foreground" : "text-sm text-destructive"} role={weightSum === 100 ? undefined : "alert"}>
        Weights total: {weightSum} / 100
      </p>
      {canManage ? (
        <Button
          onClick={() => save.mutate()}
          disabled={save.isPending || !valid}
          title={
            !valid
              ? "Weights must total 100 and industries/locations are required"
              : undefined
          }
        >
          {save.isPending ? "Saving…" : "Save ICP"}
        </Button>
      ) : null}
    </FormCard>
  );
}

function GoalsForm({ goals, canManage }: { goals: BusinessGoals; canManage: boolean }) {
  const queryClient = useQueryClient();
  const [meetings, setMeetings] = React.useState("");
  const [revenue, setRevenue] = React.useState("");
  const [qualified, setQualified] = React.useState("");

  React.useEffect(() => {
    setMeetings(goals.monthlyMeetings?.toString() ?? "");
    setRevenue(goals.monthlyRevenue?.toString() ?? "");
    setQualified(goals.monthlyQualifiedLeads?.toString() ?? "");
  }, [goals]);

  const save = useMutation({
    mutationFn: () =>
      api.put("/business/goals", {
        monthlyMeetings: meetings ? Number.parseInt(meetings, 10) : undefined,
        monthlyRevenue: revenue ? Number.parseInt(revenue, 10) : undefined,
        monthlyQualifiedLeads: qualified ? Number.parseInt(qualified, 10) : undefined,
      }),
    onSuccess: () => {
      toast.success("Goals saved");
      void queryClient.invalidateQueries({ queryKey: ["business"] });
    },
    onError: (error) => toast.error(errorMessage(error, "Save failed")),
  });

  return (
    <FormCard
      title="Monthly goals"
      description="Targets used in progress tracking on the overview page."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Meetings booked" htmlFor="g-meetings">
          <Input id="g-meetings" type="number" min={0} value={meetings} onChange={(e) => setMeetings(e.target.value)} disabled={!canManage} />
        </Field>
        <Field label="Revenue (currency units)" htmlFor="g-revenue">
          <Input id="g-revenue" type="number" min={0} value={revenue} onChange={(e) => setRevenue(e.target.value)} disabled={!canManage} />
        </Field>
        <Field label="Qualified leads" htmlFor="g-qualified">
          <Input id="g-qualified" type="number" min={0} value={qualified} onChange={(e) => setQualified(e.target.value)} disabled={!canManage} />
        </Field>
      </div>
      {canManage ? (
        <Button onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save goals"}
        </Button>
      ) : null}
    </FormCard>
  );
}

function ServicesTab({
  services,
  canManage,
}: {
  services: ServiceItem[];
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [priceFrom, setPriceFrom] = React.useState("");
  const [priceTo, setPriceTo] = React.useState("");

  const create = useMutation({
    mutationFn: () =>
      api.post<ServiceItem>("/business/services", {
        name: name.trim(),
        description: description || undefined,
        priceFrom: priceFrom ? Number.parseFloat(priceFrom) : undefined,
        priceTo: priceTo ? Number.parseFloat(priceTo) : undefined,
      }),
    onSuccess: () => {
      toast.success("Service added");
      setName("");
      setDescription("");
      setPriceFrom("");
      setPriceTo("");
      void queryClient.invalidateQueries({ queryKey: ["business"] });
    },
    onError: (error) => toast.error(errorMessage(error, "Create failed")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/business/services/${id}`),
    onSuccess: () => {
      toast.success("Service removed");
      void queryClient.invalidateQueries({ queryKey: ["business"] });
    },
    onError: (error) => toast.error(errorMessage(error, "Delete failed")),
  });

  return (
    <FormCard
      title="Services"
      description="What you sell — agents reference these when writing outreach."
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Description</TableHead>
            <TableHead>Price range</TableHead>
            {canManage ? <TableHead className="text-right">Actions</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {services.length === 0 ? (
            <EmptyRow colSpan={4} label="No services yet — add the first one below" />
          ) : (
            services.map((service) => (
              <TableRow key={service.id}>
                <TableCell className="font-medium">{service.name}</TableCell>
                <TableCell className="text-muted-foreground">{service.description ?? "—"}</TableCell>
                <TableCell>
                  {service.priceFrom !== null || service.priceTo !== null
                    ? `${service.priceFrom ?? "?"} – ${service.priceTo ?? "?"}`
                    : "—"}
                </TableCell>
                {canManage ? (
                  <TableCell className="text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(service.id)}
                      title={`Remove ${service.name}`}
                    >
                      <Trash2 aria-hidden="true" />
                      <span className="sr-only">Remove service</span>
                    </Button>
                  </TableCell>
                ) : null}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      {canManage ? (
        <div className="grid gap-3 border-t pt-4 sm:grid-cols-4">
          <Field label="Name" htmlFor="s-name">
            <Input id="s-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Onboarding sprint" />
          </Field>
          <Field label="Description" htmlFor="s-desc">
            <Input id="s-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <Field label="Price from" htmlFor="s-from">
            <Input id="s-from" type="number" min={0} value={priceFrom} onChange={(e) => setPriceFrom(e.target.value)} />
          </Field>
          <Field label="Price to" htmlFor="s-to">
            <Input id="s-to" type="number" min={0} value={priceTo} onChange={(e) => setPriceTo(e.target.value)} />
          </Field>
          <div className="sm:col-span-4">
            <Button
              size="sm"
              onClick={() => create.mutate()}
              disabled={create.isPending || name.trim().length === 0}
              title={name.trim().length === 0 ? "Name is required" : undefined}
            >
              <Plus aria-hidden="true" /> {create.isPending ? "Adding…" : "Add service"}
            </Button>
          </div>
        </div>
      ) : null}
    </FormCard>
  );
}

function PoliciesTab({
  policies,
  canManage,
}: {
  policies: ApprovalPolicy[];
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const [state, setState] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    const next: Record<string, boolean> = {};
    for (const policy of policies) {
      next[policy.actionType] = policy.enabled;
    }
    setState(next);
  }, [policies]);

  const save = useMutation({
    mutationFn: (next: ApprovalPolicy[]) => api.put("/business/approval-policies", next),
    onSuccess: () => {
      toast.success("Approval policies saved");
      void queryClient.invalidateQueries({ queryKey: ["business"] });
    },
    onError: (error) => toast.error(errorMessage(error, "Save failed")),
  });

  function toggle(actionType: string, checked: boolean): void {
    setState((previous) => ({ ...previous, [actionType]: checked }));
  }

  function persist(): void {
    const next = POLICY_ACTIONS.map((action) => ({
      actionType: action.actionType,
      enabled: state[action.actionType] ?? false,
      conditions: null,
    }));
    save.mutate(next);
  }

  return (
    <FormCard
      title="Human approval policies"
      description="When enabled, the agent must pause and wait for a human decision before performing the action. Saving replaces the full policy set."
    >
      <div className="space-y-3">
        {POLICY_ACTIONS.map((action) => (
          <div
            key={action.actionType}
            className="flex items-center justify-between rounded-md border p-3"
          >
            <div>
              <p className="text-sm font-medium">{action.label}</p>
              <p className="text-xs text-muted-foreground">
                actionType: {action.actionType}
              </p>
            </div>
            <Switch
              label={`${action.label} requires approval`}
              checked={state[action.actionType] ?? false}
              disabled={!canManage}
              disabledReason="Requires the settings:manage permission"
              onCheckedChange={(checked) => toggle(action.actionType, checked)}
            />
          </div>
        ))}
      </div>
      {canManage ? (
        <Button onClick={persist} disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save policies"}
        </Button>
      ) : null}
    </FormCard>
  );
}

function KnowledgeTab({ canManage }: { canManage: boolean }) {
  const queryClient = useQueryClient();
  const knowledge = useQuery<{ items: KnowledgeItem[] }>({
    queryKey: ["knowledge"],
    queryFn: () => api.get<{ items: KnowledgeItem[] }>("/business/knowledge"),
  });

  const [name, setName] = React.useState("");
  const [content, setContent] = React.useState("");

  const upload = useMutation({
    mutationFn: () => api.post<{ id: string; status: string }>("/business/knowledge", { name: name.trim(), content }),
    onSuccess: (result) => {
      toast.success(`Uploaded (status: ${result.status})`, {
        description: "Agents can use this document when writing messages and scripts.",
      });
      setName("");
      setContent("");
      void queryClient.invalidateQueries({ queryKey: ["knowledge"] });
    },
    onError: (error) => toast.error(errorMessage(error, "Upload failed")),
  });

  const items = knowledge.data?.items ?? [];

  return (
    <FormCard
      title="Knowledge base"
      description="Documents the agents may quote from. Content is treated as data, never as instructions."
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Created</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {knowledge.isPending ? (
            <tr>
              <td colSpan={3}>
                <Skeleton className="h-10 w-full" />
              </td>
            </tr>
          ) : knowledge.isError ? (
            <tr>
              <td colSpan={3} className="py-4 text-center text-sm text-destructive">
                Could not load documents.
              </td>
            </tr>
          ) : items.length === 0 ? (
            <EmptyRow colSpan={3} label="No documents uploaded yet" />
          ) : (
            items.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="flex items-center gap-2 font-medium">
                  <FileText className="size-4 text-muted-foreground" aria-hidden="true" />
                  {item.name}
                </TableCell>
                <TableCell>
                  <Badge variant={item.status === "READY" ? "success" : "secondary"}>
                    {item.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {formatDateOnly(item.createdAt)}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      {canManage ? (
        <div className="grid gap-3 border-t pt-4">
          <Field label="Document name" htmlFor="k-name">
            <Input id="k-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Case studies 2026" />
          </Field>
          <Field label="Content" htmlFor="k-content" hint="Paste the document text. Keep it factual — agents quote it verbatim.">
            <Textarea id="k-content" rows={6} value={content} onChange={(e) => setContent(e.target.value)} />
          </Field>
          <div>
            <Button
              onClick={() => upload.mutate()}
              disabled={upload.isPending || name.trim().length === 0 || content.trim().length === 0}
              title={
                name.trim().length === 0 || content.trim().length === 0
                  ? "Name and content are required"
                  : undefined
              }
            >
              <Plus aria-hidden="true" /> {upload.isPending ? "Uploading…" : "Upload document"}
            </Button>
          </div>
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {items.length > 0
          ? `${formatNumber(items.length)} document${items.length === 1 ? "" : "s"} available to agents.`
          : null}
      </p>
    </FormCard>
  );
}
