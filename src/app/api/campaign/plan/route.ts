import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { calculatePlanTotals, computeEstimatedRegistrations } from '@/lib/recommendations';
import { appendAuditLog, readStore, syncWorkflowStatus, writeStore } from '@/lib/store';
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

  const previousSelectedIds = store.campaign.recommendations
    .filter((o) => o.selected)
    .map((o) => o.channelId)
    .sort()
    .join(',');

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

  const nextSelectedIds = store.campaign.recommendations
    .filter((o) => o.selected)
    .map((o) => o.channelId)
    .sort()
    .join(',');
  const selectionChanged = previousSelectedIds !== nextSelectedIds;

  // Changing plan selections or budgets invalidates prior approval before launch.
  // If the selected channel set changed, drop stale draft assets so old channels cannot be launched.
  if (!store.campaign.launch) {
    store.campaign.planApprovedAt = null;
    store.campaign.planApprovedBy = null;
    if (selectionChanged) {
      store.campaign.assets = [];
    }
    syncWorkflowStatus(store.campaign);
  }

  const totals = calculatePlanTotals(store.campaign.recommendations, store.campaign.brief);
  const invalidatedNote =
    selectionChanged && !store.campaign.launch
      ? ' Channel selection changed; previous drafts cleared for re-approval.'
      : '';
  appendAuditLog(
    store,
    user,
    'plan_updated',
    'Campaign Plan',
    `Updated channel selections/budgets: ${totals.selectedCount} selected, $${totals.totalPaidBudget.toLocaleString()} paid, ~${totals.totalEstimatedRegistrations} est. registrations.${invalidatedNote}`
  );

  writeStore(store);

  return NextResponse.json({
    campaign: store.campaign,
    totals,
    auditLog: store.auditLog,
  });
}
