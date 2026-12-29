import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { runAssetChecks } from '@/lib/compliance';
import { INSTITUTION, slugify } from '@/lib/constants';
import { calculatePlanTotals } from '@/lib/recommendations';
import { appendAuditLog, readStore, syncWorkflowStatus, writeStore } from '@/lib/store';
import { launchSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  const { user, deniedResponse } = requireMarketingAccess(
    request,
    'POST /api/campaign/launch'
  );
  if (deniedResponse) return deniedResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = launchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'You must confirm the simulated launch before proceeding.' },
      { status: 400 }
    );
  }

  const store = readStore();
  if (!store.campaign.brief || !store.campaign.planApprovedAt) {
    return NextResponse.json(
      { error: 'Cannot launch: campaign plan has not been approved yet.' },
      { status: 409 }
    );
  }

  if (store.campaign.assets.length === 0) {
    return NextResponse.json(
      { error: 'Cannot launch: no campaign assets have been generated.' },
      { status: 409 }
    );
  }

  // Re-verify every asset is approved AND still passes server compliance checks.
  const blockers: string[] = [];
  for (const asset of store.campaign.assets) {
    asset.checks = runAssetChecks(asset);
    if (asset.status !== 'approved') {
      blockers.push(`${asset.label} is not approved yet.`);
    } else if (!asset.checks.passed) {
      blockers.push(`${asset.label} has ${asset.checks.issues.length} failing compliance check(s).`);
    }
  }

  if (blockers.length > 0) {
    writeStore(store);
    return NextResponse.json(
      {
        error: 'Launch blocked: every asset must pass checks and be approved before launching.',
        code: 'LAUNCH_GATE_BLOCKED',
        blockers,
      },
      { status: 409 }
    );
  }

  const selectedChannels = store.campaign.recommendations.filter((r) => r.selected);
  const totals = calculatePlanTotals(store.campaign.recommendations, store.campaign.brief);
  const eventSlug = slugify(
    `${store.campaign.brief.program}-${store.campaign.brief.eventType}`
  );
  const referenceId = `EDMO-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  store.campaign.launch = {
    launchedAt: now,
    launchedBy: user.name,
    referenceId,
    totalBudget: totals.totalBudget,
    totalEstimatedRegistrations: totals.totalEstimatedRegistrations,
    registrationGoal: totals.registrationGoal,
    landingPageUrl: `${INSTITUTION.baseUrl}/${eventSlug}`,
    formUrl: `${INSTITUTION.baseUrl}/${eventSlug}/register`,
    channels: selectedChannels.map((ch) => ({
      channelId: ch.channelId,
      channelName: ch.channelName,
      budget: ch.budget,
      estimatedRegistrations: ch.estimatedRegistrations,
      audience: ch.audience,
      simulatedLiveUrl: `${INSTITUTION.baseUrl}/${eventSlug}?utm_source=${ch.channelId}`,
      status: 'live',
    })),
  };

  syncWorkflowStatus(store.campaign);

  appendAuditLog(
    store,
    user,
    'campaign_launched',
    referenceId,
    `Launched simulated campaign (${selectedChannels.length} channels, $${totals.totalBudget.toLocaleString()} total budget, ~${totals.totalEstimatedRegistrations} est. registrations).`
  );

  writeStore(store);

  return NextResponse.json({
    campaign: store.campaign,
    totals,
    auditLog: store.auditLog,
  });
}
