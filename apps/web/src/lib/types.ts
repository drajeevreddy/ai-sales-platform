// ---------------------------------------------------------------------------
// Domain types mirroring docs/api-contract-v1.md
// ---------------------------------------------------------------------------

export type MemberRole = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

export type {
  ApiResponse,
  Paginated,
  PaginationQuery,
  AuthUserDto,
  MembershipDto,
  SessionUserDto,
  AuditLogDto,
} from "@platform/shared-types";

// Business / onboarding ------------------------------------------------------

export interface BusinessProfile {
  industry: string | null;
  website: string | null;
  description: string | null;
  products: string | null;
  pricing: string | null;
  valueProposition: string | null;
  targetCustomers: string | null;
  territory: string | null;
  companySizeMin: number | null;
  companySizeMax: number | null;
  workingHours: string | null;
  communicationPreferences: string | null;
  onboardingCompletedAt: string | null;
}

export interface ScoringWeights {
  industry: number;
  location: number;
  size: number;
  businessFit: number;
  engagement: number;
  dataQuality: number;
}

export interface IcpConfig {
  industries: string[];
  locations: string[];
  companySizeMin: number | null;
  companySizeMax: number | null;
  keywords: string[];
  exclusions: string[];
  scoringWeights: ScoringWeights;
  minScore: number;
}

export interface BusinessGoals {
  monthlyMeetings: number | null;
  monthlyRevenue: number | null;
  monthlyQualifiedLeads: number | null;
}

export interface ServiceItem {
  id: string;
  name: string;
  description: string | null;
  priceFrom: number | null;
  priceTo: number | null;
}

export interface ApprovalPolicy {
  actionType: string;
  enabled: boolean;
  conditions: unknown;
}

export interface KnowledgeItem {
  id: string;
  name: string;
  status: string;
  createdAt: string;
}

export interface BusinessData {
  profile: BusinessProfile;
  services: ServiceItem[];
  icp: IcpConfig;
  goals: BusinessGoals;
  approvalPolicies: ApprovalPolicy[];
}

// Leads ----------------------------------------------------------------------

export type LeadStatus =
  | "NEW"
  | "QUALIFIED"
  | "DISQUALIFIED"
  | "CONTACTED"
  | "ENGAGED"
  | "MEETING_BOOKED"
  | "WON"
  | "LOST";

export interface LeadCard {
  id: string;
  contactName: string | null;
  companyName: string;
  email: string | null;
  status: LeadStatus | string;
  score: number;
  icpMatch: boolean;
  source: string | null;
  createdAt: string;
}

export interface ScoreBreakdownEntry {
  factor: string;
  points: number;
  maxPoints: number;
  detail?: string | null;
}

export interface LeadActivity {
  id: string;
  type: string;
  summary: string;
  createdAt: string;
}

export interface LeadScore {
  id: string;
  total: number;
  breakdown: Record<string, number>;
  version: number;
  createdAt: string;
}

export interface LeadDetail extends LeadCard {
  phone: string | null;
  jobTitle: string | null;
  industry: string | null;
  location: string | null;
  companySize: number | null;
  assignedUserId: string | null;
  company: unknown;
  activities: LeadActivity[];
  /** The API returns score records; the UI derives `scoreBreakdown` from them. */
  scores: LeadScore[];
  scoreBreakdown: ScoreBreakdownEntry[];
}

export interface LeadImportResult {
  imported: number;
  duplicates: unknown[];
  leads: LeadCard[];
}

export interface LeadListDto {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
}

// Campaigns ------------------------------------------------------------------

export type CampaignStatus =
  | "DRAFT"
  | "QUEUED"
  | "SENDING"
  | "PAUSED"
  | "AWAITING_APPROVAL"
  | "COMPLETED"
  | "CANCELLED";

export interface CampaignCard {
  id: string;
  name: string;
  channel: string;
  status: CampaignStatus | string;
  sentCount: number;
  audienceSize: number;
  replyRate: number;
  createdAt?: string;
}

export interface CampaignStats {
  sent: number;
  delivered: number;
  opened: number | null;
  replies: number;
  positiveReplies: number;
  unsubscribes: number;
}

export interface CampaignDetail extends CampaignCard {
  listId: string | null;
  templateId: string | null;
  dailyLimit: number | null;
  followUps: unknown;
  stats: CampaignStats;
}

export interface TemplateDto {
  id: string;
  name: string;
  channel: string;
  subject: string | null;
  body: string;
  variables: unknown;
  createdAt: string;
}

// Conversations --------------------------------------------------------------

export interface ConversationCard {
  id: string;
  lead: { id: string; contactName: string | null; companyName: string };
  channel: string;
  status: string;
  lastMessageAt: string;
  lastMessagePreview: string | null;
}

export interface MessageDto {
  id: string;
  direction: "INBOUND" | "OUTBOUND" | string;
  channel: string;
  body: string;
  classification?: string | null;
  sentByUserId: string | null;
  createdAt: string;
}

export interface ConversationDetail extends ConversationCard {
  messages: MessageDto[];
  lead: LeadCard | { id: string; contactName: string | null; companyName: string };
}

// Voice calls ----------------------------------------------------------------

export interface VoiceAgentConfig {
  displayName: string | null;
  qualificationScript: string | null;
  callingHours: string | null;
  discloseAi: boolean;
  provider?: string;
  providerConfig?: Record<string, unknown> | null;
  status?: string;
  sandbox?: boolean;
}

export interface CallCard {
  id: string;
  lead: { id: string; contactName: string | null; companyName: string } | string | null;
  status: string;
  outcome: string | null;
  durationSec: number | null;
  direction?: string | null;
  startedAt: string | null;
  createdAt: string;
}

export interface CallEvent {
  id: string;
  type: string;
  detail: unknown;
  occurredAt: string;
}

export interface CallQualification {
  intent: string | null;
  budget: string | null;
  timeline: string | null;
  answers: unknown;
}

export interface CallDetail extends CallCard {
  transcript: string | null;
  events: CallEvent[];
  /** Raw API fields, normalised into the fields above by the detail page. */
  callEvents?: CallEvent[];
  qualificationResults?: CallQualification[];
  qualification: CallQualification | null;
  handoffAt: string | null;
}

// Calendar -------------------------------------------------------------------

export interface AvailabilitySlot {
  startAt: string;
  endAt: string;
}

export interface MeetingDto {
  id: string;
  leadId: string | null;
  title: string;
  startAt: string;
  endAt: string;
  status: string | null;
}

// CRM ------------------------------------------------------------------------

export type CrmProvider = "hubspot" | "salesforce" | "pipedrive" | "sandbox";

export interface CrmConnection {
  id: string;
  provider: CrmProvider | string;
  status: string;
  lastSyncAt: string | null;
  lastError: string | null;
  createdAt: string;
}

export interface SyncJob {
  id: string;
  entityType: string;
  entityId: string;
  status: string;
  attempts: number | null;
  lastError: string | null;
  createdAt: string;
}

export interface PipelineStage {
  id: string;
  name: string;
  position: number | null;
  isWon: boolean;
  isLost: boolean;
}

export interface DealDto {
  id: string;
  title: string;
  value: number | null;
  currency: string | null;
  status: string;
  stage: PipelineStage | string | null;
  stageId: string | null;
  leadId: string | null;
  createdAt: string;
}

export interface TaskDto {
  id: string;
  title: string;
  description: string | null;
  status: string;
  dueAt: string | null;
  assignedUserId: string | null;
  leadId: string | null;
  createdAt: string;
}

// Workflows ------------------------------------------------------------------

export type WorkflowStatus =
  | "RUNNING"
  | "PAUSED"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export interface WorkflowCard {
  id: string;
  workflowKey: string;
  status: WorkflowStatus | string;
  currentStep: string | null;
  subjectId: string;
  startedAt: string;
  error: string | null;
}

export interface WorkflowEvent {
  id: string;
  type: string;
  step: string | null;
  detail: unknown;
  createdAt: string;
}

export interface WorkflowTimer {
  id: string;
  fireAt: string;
  payload: { resumeStep?: string } | null;
  firedAt: string | null;
  cancelledAt: string | null;
}

export interface WorkflowDetail extends WorkflowCard {
  events: WorkflowEvent[];
  timers: WorkflowTimer[];
}

// Approvals ------------------------------------------------------------------

export interface ApprovalCard {
  id: string;
  actionType: string;
  reason: string | null;
  status: string;
  createdAt: string;
  expiresAt: string | null;
  payloadSummary: string | null;
}

export interface ApprovalDecision {
  id: string;
  decision: string;
  comment: string | null;
  decidedByUserId: string | null;
  decidedAt: string;
}

export interface ApprovalDetail extends ApprovalCard {
  payload: unknown;
  decisions: ApprovalDecision[];
}

// Agents ---------------------------------------------------------------------

export type AgentType =
  | "lead_generation"
  | "outreach"
  | "sales_calling"
  | "crm_integration";

export interface AgentCard {
  type: AgentType | string;
  name: string;
  description: string;
  status: string;
  enabled: boolean;
  executions: number;
  successRate: number | null;
  lastExecutionAt: string | null;
}

// Analytics ------------------------------------------------------------------

export interface AnalyticsOverview {
  leads: { total: number; qualified: number; avgScore: number };
  outreach: {
    sent: number;
    delivered: number;
    replies: number;
    positiveReplies: number;
    replyRate: number;
    unsubscribes: number;
  };
  calls: {
    initiated: number;
    connected: number;
    avgDurationSec: number;
    meetingsBooked: number;
  };
  pipeline: {
    openValue: number;
    wonValue: number;
    wonCount: number;
    lostCount: number;
  };
  agents: { executions: number; successRate: number | null };
  funnel: { stage: string; count: number }[];
}

export interface TimeSeriesPoint {
  date: string;
  value: number;
}

// Billing --------------------------------------------------------------------

export type PlanName = "FREE" | "STARTER" | "GROWTH" | "ENTERPRISE";

export interface UsageEntry {
  metric: string;
  used: number;
  limit: number;
}

export interface SubscriptionDto {
  plan: PlanName | string;
  status: string;
  limits: unknown;
  usage: UsageEntry[];
}

// Integrations ---------------------------------------------------------------

export interface IntegrationCard {
  providerType: string;
  provider: string;
  status: string;
  lastCheckedAt: string | null;
  lastError: string | null;
  hasCredentials: boolean;
}

// Team -----------------------------------------------------------------------

export interface MemberDto {
  id: string;
  userId: string;
  name: string | null;
  email: string;
  role: MemberRole | string;
  status: string;
  createdAt: string;
  customRole?: { id: string; name: string } | null;
}

export interface CustomRoleDto {
  id: string;
  name: string;
  description: string | null;
  permissions: string[];
  memberCount: number;
  createdAt: string;
}

export interface InvitationDto {
  id: string;
  email: string;
  role: MemberRole | string;
  status: string;
  expiresAt: string | null;
  createdAt: string;
}
