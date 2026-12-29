import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { calculatePlanTotals, computeEstimatedRegistrations } from '@/lib/recommendations';
import { appendAuditLog, readStore, writeStore } from '@/lib/store';
import { updatePlanSchema } from '@/lib/validation';

export async function PATCH(request: NextRequest) {
  const { user, deniedResponse } = requireMarketingAccess(request, 'PATCH /api/campaign/plan');
  if (deniedResponse) return deniedResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = updatePlanSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid plan update payload.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const store = readStore();
  if (store.campaign.recommendations.length === 0) {
    return NextResponse.json(
      { error: 'Create an event brief before updating recommendations.' },
      { status: 400 }
    );
  }

  const updates = new Map(parsed.data.options.map((o) => [o.id, o]));
  store.campaign.recommendations = store.campaign.recommendations.map((option) => {
    const patch = updates.get(option.id);
    if (!patch) return option;
    const budget = Math.max(0, Math.round(patch.budget));
    return {
      ...option,
      selected: patch.selected,
      budget,
      estimatedRegistrations: computeEstimatedRegistrations(budget, option.costPerRegistration),
    };
  });

  // Changing plan selection invalidates prior launch/approval state if not yet launched
  if (!store.campaign.launch) {
    store.campaign.planApprovedAt = null;
    store.campaign.planApprovedBy = null;
  }

  const totals = calculatePlanTotals(store.campaign.recommendations, store.campaign.brief);
  appendAuditLog(
    store,
    user,
    'plan_updated',
    'Campaign Plan',
    `Updated channel selections/budgets: ${totals.selectedCount} selected, $${totals.totalPaidBudget.toLocaleString()} paid, ~${totals.totalEstimatedRegistrations} est. registrations.`
  );

  writeStore(store);

  return NextResponse.json({
    campaign: store.campaign,
    totals,
    auditLog: store.auditLog,
  });
}
