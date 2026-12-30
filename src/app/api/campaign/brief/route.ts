import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { calculatePlanTotals, generateRecommendations } from '@/lib/recommendations';
import { appendAuditLog, syncWorkflowStatus, withStoreTransaction } from '@/lib/store';
import { EventBrief } from '@/lib/types';
import { briefSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  const { user, deniedResponse } = await requireMarketingAccess(
    request,
    'POST /api/campaign/brief'
  );
  if (deniedResponse || !user) return deniedResponse!;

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
  const recommendations = generateRecommendations(brief);

  const store = await withStoreTransaction((s) => {
    s.campaign.brief = brief;
    s.campaign.recommendations = recommendations;
    s.campaign.planApprovedAt = null;
    s.campaign.planApprovedBy = null;
    s.campaign.assets = [];
    s.campaign.launch = null;
    syncWorkflowStatus(s.campaign);

    appendAuditLog(
      s,
      user,
      'brief_saved',
      brief.program,
      `Saved brief "${brief.title}" (${brief.eventType}, goal ${brief.registrationGoal}, paid budget $${brief.paidBudget.toLocaleString()}).`
    );
    appendAuditLog(
      s,
      user,
      'recommendations_generated',
      `${recommendations.length} channel options`,
      `Generated ${recommendations.length} campaign channel recommendations from brief.`
    );
    return s;
  });

  return NextResponse.json({
    campaign: store.campaign,
    totals: calculatePlanTotals(store.campaign.recommendations, store.campaign.brief),
    auditLog: store.auditLog,
  });
}
