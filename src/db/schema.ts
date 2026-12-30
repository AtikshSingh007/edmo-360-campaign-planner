import { index, integer, jsonb, pgTable, text } from 'drizzle-orm/pg-core';
import type {
  AdCopyContent,
  AssetCheckResult,
  CampaignOption,
  EventBrief,
  LandingPageContent,
  LaunchRecord,
  RegistrationFormContent,
} from '@/lib/types';

export const campaigns = pgTable('campaigns', {
  id: text('id').primaryKey(),
  status: text('status').notNull(),
  brief: jsonb('brief').$type<EventBrief | null>(),
  recommendations: jsonb('recommendations').$type<CampaignOption[]>().notNull(),
  planApprovedAt: text('plan_approved_at'),
  planApprovedBy: text('plan_approved_by'),
  launch: jsonb('launch').$type<LaunchRecord | null>(),
  generatorProvider: text('generator_provider').notNull(),
  updatedAt: text('updated_at').notNull(),
  version: integer('version').notNull().default(1),
});

export const assets = pgTable('assets', {
  id: text('id').primaryKey(),
  campaignId: text('campaign_id')
    .notNull()
    .references(() => campaigns.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  label: text('label').notNull(),
  status: text('status').notNull(),
  version: integer('version').notNull(),
  content: jsonb('content')
    .$type<AdCopyContent | LandingPageContent | RegistrationFormContent>()
    .notNull(),
  checks: jsonb('checks').$type<AssetCheckResult>().notNull(),
  providerUsed: text('provider_used').notNull(),
  approvedAt: text('approved_at'),
  approvedBy: text('approved_by'),
  updatedAt: text('updated_at').notNull(),
});

export const auditLog = pgTable(
  'audit_log',
  {
    id: text('id').primaryKey(),
    timestamp: text('timestamp').notNull(),
    userId: text('user_id').notNull(),
    userName: text('user_name').notNull(),
    userEmail: text('user_email').notNull(),
    role: text('role').notNull(),
    action: text('action').notNull(),
    target: text('target').notNull(),
    details: text('details').notNull(),
  },
  (table) => [index('audit_log_timestamp_idx').on(table.timestamp)]
);
