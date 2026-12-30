import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { calculatePlanTotals } from '@/lib/recommendations';
import { appendAuditLog, syncWorkflowStatus, withStoreTransaction } from '@/lib/store';
import { generateAllDraftAssets, getTextGenerator } from '@/lib/text-generator';

export async function POST(request: NextRequest) {
  const { user, deniedResponse } = await requireMarketingAccess(
    request,
    'POST /api/campaign/plan/approve'
  );
  if (deniedResponse || !user) return deniedResponse!;

  const result = await withStoreTransaction(async (store) => {
    if (!store.campaign.brief || store.campaign.recommendations.length === 0) {
      return { error: 'Submit an event brief and generate recommendations first.', status: 400 as const };
    }

    const selectedOptions = store.campaign.recommendations.filter((o) => o.selected);
    if (selectedOptions.length === 0) {
      return { error: 'Select at least one campaign option before approving the plan.', status: 400 as const };
    }

    const totals = calculatePlanTotals(store.campaign.recommendations, store.campaign.brief);
    if (totals.overBudget) {
      return {
        error: `Plan approval blocked: selected paid budget ($${totals.totalPaidBudget.toLocaleString()}) exceeds the brief paid budget ($${totals.paidBudgetCap.toLocaleString()}).`,
        code: 'OVER_BUDGET',
        status: 409 as const,
      };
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

    return { store, totals };
  });

  if ('error' in result) {
    return NextResponse.json(
      { error: result.error, ...(result.code ? { code: result.code } : {}) },
      { status: result.status }
    );
  }

  return NextResponse.json({
    campaign: result.store.campaign,
    totals: result.totals,
    auditLog: result.store.auditLog,
  });
}
