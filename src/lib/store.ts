// Atiksh Singh
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { ensureDbSchema, getDb } from '@/db';
import { assets as assetsTable, auditLog as auditLogTable, campaigns as campaignsTable } from '@/db/schema';
import { CHANNEL_SPECS } from './constants';
import {
  AdCopyContent,
  AuditAction,
  AuditLogEntry,
  CampaignAsset,
  CampaignState,
  ChannelId,
  LandingPageContent,
  RegistrationFormContent,
  SessionUser,
  StoreData,
  UserRole,
  WorkflowStatus,
} from './types';

const DEFAULT_CAMPAIGN_ID = 'cmp_connected_001';
const AUDIT_LOG_CAP = 250;

const globalForLocks = globalThis as unknown as {
  fileStoreQueues?: Map<string, Promise<unknown>>;
};

function getFileQueueMap(): Map<string, Promise<unknown>> {
  if (!globalForLocks.fileStoreQueues) {
    globalForLocks.fileStoreQueues = new Map<string, Promise<unknown>>();
  }
  return globalForLocks.fileStoreQueues;
}

function enqueueFileLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  const queues = getFileQueueMap();
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.then(task, task);
  queues.set(key, next.catch(() => undefined));
  return next;
}

function resolveStorePath(): string {
  if (process.env.EDMO_STORE_PATH) {
    return path.resolve(process.env.EDMO_STORE_PATH);
  }
  if (process.env.VERCEL) {
    return path.join('/tmp', 'edmo-360-store.json');
  }
  return path.join(process.cwd(), '.data', 'edmo-store.json');
}

export function createInitialCampaignState(): CampaignState {
  return {
    id: DEFAULT_CAMPAIGN_ID,
    status: 'brief',
    brief: null,
    recommendations: [],
    planApprovedAt: null,
    planApprovedBy: null,
    assets: [],
    launch: null,
    generatorProvider:
      process.env.TEXT_GENERATOR_PROVIDER === 'llm' && process.env.LLM_API_KEY
        ? 'llm'
        : 'template',
    updatedAt: new Date().toISOString(),
  };
}

export function createInitialStore(): StoreData {
  return {
    campaign: createInitialCampaignState(),
    auditLog: [],
  };
}

function readFileStoreSync(filePath: string): StoreData {
  try {
    if (!fs.existsSync(filePath)) {
      return createInitialStore();
    }
    const raw = fs.readFileSync(filePath, 'utf-8');
    if (!raw.trim()) return createInitialStore();
    const parsed = JSON.parse(raw) as StoreData;
    if (!parsed || !parsed.campaign || !Array.isArray(parsed.auditLog)) {
      return createInitialStore();
    }
    return parsed;
  } catch {
    return createInitialStore();
  }
}

function writeFileStoreSync(data: StoreData, filePath: string): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  data.campaign.updatedAt = new Date().toISOString();
  if (data.auditLog.length > AUDIT_LOG_CAP) {
    data.auditLog = data.auditLog.slice(0, AUDIT_LOG_CAP);
  }
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function rowToAsset(row: typeof assetsTable.$inferSelect): CampaignAsset {
  const base = {
    id: row.id,
    label: row.label,
    status: row.status as 'draft' | 'approved',
    version: row.version,
    updatedAt: row.updatedAt,
    approvedAt: row.approvedAt ?? undefined,
    approvedBy: row.approvedBy ?? undefined,
    providerUsed: row.providerUsed as 'template' | 'llm',
    checks: row.checks,
  };

  if (row.kind === 'ad_copy') {
    const channelId = row.id.replace(/^asset_ad_/, '') as ChannelId;
    const spec = CHANNEL_SPECS[channelId] ?? CHANNEL_SPECS.google_search;
    return {
      ...base,
      kind: 'ad_copy',
      channelId: spec.id,
      channelName: spec.name,
      headlineLimit: spec.headlineLimit,
      descriptionLimit: spec.descriptionLimit,
      content: row.content as AdCopyContent,
    };
  }

  if (row.kind === 'landing_page') {
    return {
      ...base,
      kind: 'landing_page',
      content: row.content as LandingPageContent,
    };
  }

  return {
    ...base,
    kind: 'registration_form',
    content: row.content as RegistrationFormContent,
  };
}

function rowToAuditEntry(row: typeof auditLogTable.$inferSelect): AuditLogEntry {
  return {
    id: row.id,
    timestamp: row.timestamp,
    userId: row.userId,
    userName: row.userName,
    userEmail: row.userEmail,
    role: row.role as UserRole,
    action: row.action as AuditAction,
    target: row.target,
    details: row.details,
  };
}

type DbLike = NonNullable<ReturnType<typeof getDb>>;
type TxLike = Parameters<Parameters<DbLike['transaction']>[0]>[0];

async function readStoreFromDb(client: DbLike | TxLike): Promise<StoreData> {
  const campaignRows = await client
    .select()
    .from(campaignsTable)
    .where(eq(campaignsTable.id, DEFAULT_CAMPAIGN_ID))
    .limit(1);

  const assetRows = await client
    .select()
    .from(assetsTable)
    .where(eq(assetsTable.campaignId, DEFAULT_CAMPAIGN_ID));

  const auditRows = await client
    .select()
    .from(auditLogTable)
    .orderBy(desc(auditLogTable.timestamp), desc(auditLogTable.id))
    .limit(AUDIT_LOG_CAP);

  const campaignRow = campaignRows[0];
  const campaign: CampaignState = campaignRow
    ? {
        id: campaignRow.id,
        status: campaignRow.status as WorkflowStatus,
        brief: campaignRow.brief,
        recommendations: campaignRow.recommendations,
        planApprovedAt: campaignRow.planApprovedAt,
        planApprovedBy: campaignRow.planApprovedBy,
        assets: assetRows.map(rowToAsset),
        launch: campaignRow.launch,
        generatorProvider: campaignRow.generatorProvider as 'template' | 'llm',
        updatedAt: campaignRow.updatedAt,
      }
    : createInitialCampaignState();

  return {
    campaign,
    auditLog: auditRows.map(rowToAuditEntry),
  };
}

async function writeStoreToTx(tx: TxLike, data: StoreData): Promise<void> {
  const now = new Date().toISOString();
  data.campaign.updatedAt = now;

  await tx.execute(
    sql`SELECT id FROM campaigns WHERE id = ${data.campaign.id} FOR UPDATE`
  );

  await tx
    .insert(campaignsTable)
    .values({
      id: data.campaign.id,
      status: data.campaign.status,
      brief: data.campaign.brief,
      recommendations: data.campaign.recommendations,
      planApprovedAt: data.campaign.planApprovedAt,
      planApprovedBy: data.campaign.planApprovedBy,
      launch: data.campaign.launch,
      generatorProvider: data.campaign.generatorProvider,
      updatedAt: now,
      version: 1,
    })
    .onConflictDoUpdate({
      target: campaignsTable.id,
      set: {
        status: data.campaign.status,
        brief: data.campaign.brief,
        recommendations: data.campaign.recommendations,
        planApprovedAt: data.campaign.planApprovedAt,
        planApprovedBy: data.campaign.planApprovedBy,
        launch: data.campaign.launch,
        generatorProvider: data.campaign.generatorProvider,
        updatedAt: now,
        version: sql`${campaignsTable.version} + 1`,
      },
    });

  await tx.delete(assetsTable).where(eq(assetsTable.campaignId, data.campaign.id));

  if (data.campaign.assets.length > 0) {
    await tx.insert(assetsTable).values(
      data.campaign.assets.map((asset) => ({
        id: asset.id,
        campaignId: data.campaign.id,
        kind: asset.kind,
        label: asset.label,
        status: asset.status,
        version: asset.version,
        content: asset.content,
        checks: asset.checks,
        providerUsed: asset.providerUsed,
        approvedAt: asset.approvedAt ?? null,
        approvedBy: asset.approvedBy ?? null,
        updatedAt: asset.updatedAt,
      }))
    );
  }

  if (data.auditLog.length > 0) {
    const capped = data.auditLog.slice(0, AUDIT_LOG_CAP);
    await tx
      .insert(auditLogTable)
      .values(
        capped.map((entry) => ({
          id: entry.id,
          timestamp: entry.timestamp,
          userId: entry.userId,
          userName: entry.userName,
          userEmail: entry.userEmail,
          role: entry.role,
          action: entry.action,
          target: entry.target,
          details: entry.details,
        }))
      )
      .onConflictDoNothing({ target: auditLogTable.id });

    const keepRows = await tx
      .select({ id: auditLogTable.id })
      .from(auditLogTable)
      .orderBy(desc(auditLogTable.timestamp), desc(auditLogTable.id))
      .limit(AUDIT_LOG_CAP);

    const keepIds = keepRows.map((r) => r.id);
    if (keepIds.length === AUDIT_LOG_CAP) {
      const allRows = await tx.select({ id: auditLogTable.id }).from(auditLogTable);
      const keepSet = new Set(keepIds);
      const toDelete = allRows.map((r) => r.id).filter((id) => !keepSet.has(id));
      if (toDelete.length > 0) {
        await tx.delete(auditLogTable).where(inArray(auditLogTable.id, toDelete));
      }
    }
    data.auditLog = capped;
  }
}

export async function readStore(customPath?: string): Promise<StoreData> {
  const db = customPath ? null : getDb();
  if (db) {
    await ensureDbSchema();
    return readStoreFromDb(db);
  }
  const filePath = customPath ?? resolveStorePath();
  return readFileStoreSync(filePath);
}

export async function writeStore(data: StoreData, customPath?: string): Promise<void> {
  const db = customPath ? null : getDb();
  if (db) {
    await ensureDbSchema();
    await db.transaction(async (tx) => {
      await writeStoreToTx(tx, data);
    });
    return;
  }
  const filePath = customPath ?? resolveStorePath();
  await enqueueFileLock(filePath, async () => {
    writeFileStoreSync(data, filePath);
  });
}

export async function withStoreTransaction<T>(
  mutator: (store: StoreData) => Promise<T> | T,
  customPath?: string
): Promise<T> {
  const db = customPath ? null : getDb();
  if (db) {
    await ensureDbSchema();
    return db.transaction(async (tx) => {
      const initial = createInitialCampaignState();
      await tx
        .insert(campaignsTable)
        .values({
          id: initial.id,
          status: initial.status,
          brief: initial.brief,
          recommendations: initial.recommendations,
          planApprovedAt: initial.planApprovedAt,
          planApprovedBy: initial.planApprovedBy,
          launch: initial.launch,
          generatorProvider: initial.generatorProvider,
          updatedAt: initial.updatedAt,
          version: 1,
        })
        .onConflictDoNothing({ target: campaignsTable.id });

      await tx.execute(
        sql`SELECT id FROM campaigns WHERE id = ${DEFAULT_CAMPAIGN_ID} FOR UPDATE`
      );

      const store = await readStoreFromDb(tx);
      const result = await mutator(store);
      await writeStoreToTx(tx, store);
      return result;
    });
  }

  const filePath = customPath ?? resolveStorePath();
  return enqueueFileLock(filePath, async () => {
    const store = readFileStoreSync(filePath);
    const result = await mutator(store);
    writeFileStoreSync(store, filePath);
    return result;
  });
}

export function appendAuditLog(
  store: StoreData,
  user: SessionUser,
  action: AuditAction,
  target: string,
  details: string
): AuditLogEntry {
  const entry: AuditLogEntry = {
    id: `aud_${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    role: user.role,
    action,
    target,
    details,
  };
  store.auditLog.unshift(entry);
  if (store.auditLog.length > AUDIT_LOG_CAP) {
    store.auditLog = store.auditLog.slice(0, AUDIT_LOG_CAP);
  }
  return entry;
}

export function syncWorkflowStatus(campaign: CampaignState): void {
  if (campaign.launch) {
    campaign.status = 'launched';
    return;
  }
  if (campaign.assets.length > 0) {
    const allApproved = campaign.assets.every((a) => a.status === 'approved' && a.checks.passed);
    campaign.status = allApproved ? 'ready_to_launch' : 'draft_review';
    return;
  }
  if (campaign.recommendations.length > 0) {
    campaign.status = 'plan_review';
    return;
  }
  campaign.status = 'brief';
}
