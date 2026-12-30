import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { calculatePlanTotals } from '@/lib/recommendations';
import { appendAuditLog, createInitialCampaignState, withStoreTransaction } from '@/lib/store';

export async function POST(request: NextRequest) {
  const { user, deniedResponse } = await requireMarketingAccess(
    request,
    'POST /api/campaign/reset'
  );
  if (deniedResponse || !user) return deniedResponse!;

  const store = await withStoreTransaction((s) => {
    s.campaign = createInitialCampaignState();
    appendAuditLog(
      s,
      user,
      'campaign_reset',
      'Campaign Workspace',
      'Reset campaign workspace to start a new event brief (audit history preserved).'
    );
    return s;
  });

  return NextResponse.json({
    campaign: store.campaign,
    totals: calculatePlanTotals(store.campaign.recommendations, store.campaign.brief),
    auditLog: store.auditLog,
  });
}
