export type UserRole = 'marketing' | 'admissions';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  title: string;
}

export type EventType =
  | 'Webinar'
  | 'Info Session'
  | 'Virtual Open House'
  | 'Campus Visit'
  | 'Workshop';

export interface EventBrief {
  eventType: EventType;
  program: string;
  title: string;
  dateTime: string; // ISO datetime-local string
  audience: string;
  registrationGoal: number;
  paidBudget: number;
}

export type ChannelId =
  | 'google_search'
  | 'meta'
  | 'linkedin'
  | 'retargeting'
  | 'email'
  | 'organic';

export interface ChannelSpec {
  id: ChannelId;
  name: string;
  category: 'paid' | 'owned';
  costPerRegistration: number;
  headlineLimit: number;
  descriptionLimit: number;
  defaultShare: number;
  tagline: string;
}

export interface CampaignOption {
  id: string;
  channelId: ChannelId;
  channelName: string;
  category: 'paid' | 'owned';
  audience: string;
  reason: string;
  budget: number;
  costPerRegistration: number;
  estimatedRegistrations: number;
  selected: boolean;
}

export type AssetKind = 'ad_copy' | 'landing_page' | 'registration_form';
export type AssetStatus = 'draft' | 'approved';

export interface FormField {
  id: string;
  label: string;
  type: 'text' | 'email' | 'select' | 'checkbox';
  required: boolean;
  purpose: 'standard' | 'email_consent';
  options?: string[];
}

export interface AdCopyContent {
  headline: string;
  description: string;
  cta: string;
  displayUrl: string;
}

export interface LandingPageContent {
  headline: string;
  subheadline: string;
  body: string;
  highlights: string[];
  ctaText: string;
  contactEmail: string;
}

export interface RegistrationFormContent {
  title: string;
  description: string;
  submitLabel: string;
  fields: FormField[];
}

export type ComplianceSeverity = 'error' | 'warning';

export interface ComplianceIssue {
  code:
    | 'HEADLINE_TOO_LONG'
    | 'DESCRIPTION_TOO_LONG'
    | 'PROMISES_ADMISSION_OR_OUTCOME'
    | 'MISSING_EMAIL_CONSENT';
  severity: ComplianceSeverity;
  field: string;
  message: string;
}

export interface AssetCheckResult {
  passed: boolean;
  issues: ComplianceIssue[];
}

export interface BaseAsset {
  id: string;
  kind: AssetKind;
  label: string;
  status: AssetStatus;
  version: number;
  updatedAt: string;
  approvedAt?: string;
  approvedBy?: string;
  providerUsed: 'template' | 'llm';
  checks: AssetCheckResult;
}

export interface AdCopyAsset extends BaseAsset {
  kind: 'ad_copy';
  channelId: ChannelId;
  channelName: string;
  headlineLimit: number;
  descriptionLimit: number;
  content: AdCopyContent;
}

export interface LandingPageAsset extends BaseAsset {
  kind: 'landing_page';
  content: LandingPageContent;
}

export interface RegistrationFormAsset extends BaseAsset {
  kind: 'registration_form';
  content: RegistrationFormContent;
}

export type CampaignAsset =
  | AdCopyAsset
  | LandingPageAsset
  | RegistrationFormAsset;

export interface LaunchedChannelSummary {
  channelId: ChannelId;
  channelName: string;
  budget: number;
  estimatedRegistrations: number;
  audience: string;
  simulatedLiveUrl: string;
  status: 'live';
}

export interface LaunchRecord {
  launchedAt: string;
  launchedBy: string;
  referenceId: string;
  totalBudget: number;
  totalEstimatedRegistrations: number;
  registrationGoal: number;
  landingPageUrl: string;
  formUrl: string;
  channels: LaunchedChannelSummary[];
}

export type AuditAction =
  | 'brief_saved'
  | 'recommendations_generated'
  | 'plan_updated'
  | 'plan_approved'
  | 'drafts_generated'
  | 'asset_edited'
  | 'asset_regenerated'
  | 'asset_approved'
  | 'campaign_launched'
  | 'campaign_reset'
  | 'access_denied';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: UserRole;
  action: AuditAction;
  target: string;
  details: string;
}

export type WorkflowStatus =
  | 'brief'
  | 'plan_review'
  | 'draft_review'
  | 'ready_to_launch'
  | 'launched';

export interface CampaignState {
  id: string;
  status: WorkflowStatus;
  brief: EventBrief | null;
  recommendations: CampaignOption[];
  planApprovedAt: string | null;
  planApprovedBy: string | null;
  assets: CampaignAsset[];
  launch: LaunchRecord | null;
  generatorProvider: 'template' | 'llm';
  updatedAt: string;
}

export interface StoreData {
  campaign: CampaignState;
  auditLog: AuditLogEntry[];
}

export interface PlanTotals {
  selectedCount: number;
  totalPaidBudget: number;
  totalBudget: number;
  paidBudgetCap: number;
  budgetRemaining: number;
  overBudget: boolean;
  totalEstimatedRegistrations: number;
  registrationGoal: number;
  goalCoveragePct: number;
  meetsGoal: boolean;
}
