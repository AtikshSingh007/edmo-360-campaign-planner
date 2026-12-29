import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  AuditAction,
  AuditLogEntry,
  CampaignState,
  SessionUser,
  StoreData,
} from './types';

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
    id: 'cmp_connected_001',
    status: 'brief',
    brief: null,
    recommendations: [],
    planApprovedAt: null,
    planApprovedBy: null,
    assets: [],
    launch: null,
    generatorProvider: process.env.TEXT_GENERATOR_PROVIDER === 'llm' && process.env.LLM_API_KEY ? 'llm' : 'template',
    updatedAt: new Date().toISOString(),
  };
}

export function createInitialStore(): StoreData {
  return {
    campaign: createInitialCampaignState(),
    auditLog: [],
  };
}

export function readStore(customPath?: string): StoreData {
  const filePath = customPath ?? resolveStorePath();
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

export function writeStore(data: StoreData, customPath?: string): void {
  const filePath = customPath ?? resolveStorePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  data.campaign.updatedAt = new Date().toISOString();
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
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
  // Keep latest 250 entries so local JSON stays compact
  if (store.auditLog.length > 250) {
    store.auditLog = store.auditLog.slice(0, 250);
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
