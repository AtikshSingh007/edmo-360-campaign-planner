import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { calculatePlanTotals } from '@/lib/recommendations';
import { appendAuditLog, readStore, syncWorkflowStatus, writeStore } from '@/lib/store';
import { generateAllDraftAssets, getTextGenerator } from '@/lib/text-generator';

export async function POST(request: NextRequest) {
  const { user, deniedResponse } = requireMarketingAccess(
    request,
    'POST /api/campaign/plan/approve'
  );
  if (deniedResponse) return deniedResponse;

  const store = readStore();
  if (!store.campaign.brief || store.campaign.recommendations.length === 0) {
    return NextResponse.json(
      { error: 'Submit an event brief and generate recommendations first.' },
      { status: 400 }
    );
  }

  const selectedOptions = store.campaign.recommendations.filter((o) => o.selected);
  if (selectedOptions.length === 0) {
    return NextResponse.json(
      { error: 'Select at least one campaign option before approving the plan.' },
      { status: 400 }
    );
  }

  const generator = getTextGenerator();
  const assets = await generateAllDraftAssets(
    store.campaign.brief,
    selectedOptions,
    generator
  );

  const usedLlm = assets.some((a) => a.providerUsed === 'llm');
  const activeProvider = usedLlm ? 'llm' : 'template';

  const now = new Date().toISOString();
  store.campaign.planApprovedAt = now;
  store.campaign.planApprovedBy = user.name;
  store.campaign.assets = assets;
  store.campaign.launch = null;
  store.campaign.generatorProvider = activeProvider;
  syncWorkflowStatus(store.campaign);

  const totals = calculatePlanTotals(store.campaign.recommendations, store.campaign.brief);
  appendAuditLog(
    store,
    user,
    'plan_approved',
    store.campaign.brief.program,
    `Approved plan with ${selectedOptions.length} channels ($${totals.totalPaidBudget.toLocaleString()} paid, ~${totals.totalEstimatedRegistrations} est. registrations).`
  );
  const fallbackNote =
    generator.providerName === 'llm' && !usedLlm ? ' (fell back to template)' : '';
  appendAuditLog(
    store,
    user,
    'drafts_generated',
    `${assets.length} draft assets`,
    `Generated ${assets.length} assets (ad copy, landing page, registration form) via ${activeProvider} provider${fallbackNote}.`
  );

  writeStore(store);

  return NextResponse.json({
    campaign: store.campaign,
    totals,
    auditLog: store.auditLog,
  });
}
