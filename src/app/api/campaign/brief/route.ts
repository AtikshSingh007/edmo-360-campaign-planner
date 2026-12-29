import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { calculatePlanTotals, generateRecommendations } from '@/lib/recommendations';
import { appendAuditLog, readStore, syncWorkflowStatus, writeStore } from '@/lib/store';
import { EventBrief } from '@/lib/types';
import { briefSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  const { user, deniedResponse } = requireMarketingAccess(request, 'POST /api/campaign/brief');
  if (deniedResponse) return deniedResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = briefSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Validation failed for event brief.',
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  const brief = parsed.data as EventBrief;
  const store = readStore();
  const recommendations = generateRecommendations(brief);

  store.campaign.brief = brief;
  store.campaign.recommendations = recommendations;
  store.campaign.planApprovedAt = null;
  store.campaign.planApprovedBy = null;
  store.campaign.assets = [];
  store.campaign.launch = null;
  syncWorkflowStatus(store.campaign);

  appendAuditLog(
    store,
    user,
    'brief_saved',
    brief.program,
    `Saved brief "${brief.title}" (${brief.eventType}, goal ${brief.registrationGoal}, paid budget $${brief.paidBudget.toLocaleString()}).`
  );
  appendAuditLog(
    store,
    user,
    'recommendations_generated',
    `${recommendations.length} channel options`,
    `Generated ${recommendations.length} campaign channel recommendations from brief.`
  );

  writeStore(store);

  return NextResponse.json({
    campaign: store.campaign,
    totals: calculatePlanTotals(store.campaign.recommendations, store.campaign.brief),
    auditLog: store.auditLog,
  });
}
