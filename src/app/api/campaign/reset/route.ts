import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { calculatePlanTotals } from '@/lib/recommendations';
import { appendAuditLog, createInitialCampaignState, readStore, writeStore } from '@/lib/store';

export async function POST(request: NextRequest) {
  const { user, deniedResponse } = requireMarketingAccess(
    request,
    'POST /api/campaign/reset'
  );
  if (deniedResponse) return deniedResponse;

  const store = readStore();
  store.campaign = createInitialCampaignState();
  appendAuditLog(
    store,
    user,
    'campaign_reset',
    'Campaign Workspace',
    'Reset campaign workspace to start a new event brief (audit history preserved).'
  );
  writeStore(store);

  return NextResponse.json({
    campaign: store.campaign,
    totals: calculatePlanTotals(store.campaign.recommendations, store.campaign.brief),
    auditLog: store.auditLog,
  });
}
