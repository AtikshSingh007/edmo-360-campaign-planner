import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { runAssetChecks } from '@/lib/compliance';
import { calculatePlanTotals } from '@/lib/recommendations';
import { appendAuditLog, readStore, syncWorkflowStatus, writeStore } from '@/lib/store';
import {
  adCopyContentSchema,
  landingPageContentSchema,
  registrationFormContentSchema,
} from '@/lib/validation';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { user, deniedResponse } = requireMarketingAccess(
    request,
    `PATCH /api/campaign/assets/${id}`
  );
  if (deniedResponse) return deniedResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const store = readStore();
  const assetIndex = store.campaign.assets.findIndex((a) => a.id === id);
  if (assetIndex === -1) {
    return NextResponse.json({ error: `Asset "${id}" not found.` }, { status: 404 });
  }

  const rawContent =
    typeof body === 'object' && body !== null && 'content' in body
      ? (body as { content: unknown }).content
      : body;

  const asset = store.campaign.assets[assetIndex];
  const now = new Date().toISOString();

  if (asset.kind === 'ad_copy') {
    const parsed = adCopyContentSchema.safeParse(rawContent);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid ad copy content.', details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    asset.content = parsed.data;
  } else if (asset.kind === 'landing_page') {
    const parsed = landingPageContentSchema.safeParse(rawContent);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid landing page content.', details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    asset.content = parsed.data;
  } else {
    const parsed = registrationFormContentSchema.safeParse(rawContent);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid registration form content.', details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    asset.content = parsed.data;
  }

  // Editing resets approval so modified content must pass compliance checks and be re-approved.
  asset.status = 'draft';
  asset.approvedAt = undefined;
  asset.approvedBy = undefined;
  asset.version += 1;
  asset.updatedAt = now;
  asset.checks = runAssetChecks(asset);

  store.campaign.launch = null;
  syncWorkflowStatus(store.campaign);

  appendAuditLog(
    store,
    user,
    'asset_edited',
    asset.label,
    asset.checks.passed
      ? `Edited ${asset.label} (v${asset.version}); compliance checks passed.`
      : `Edited ${asset.label} (v${asset.version}); ${asset.checks.issues.length} compliance issue(s) flagged.`
  );

  writeStore(store);

  return NextResponse.json({
    asset,
    campaign: store.campaign,
    totals: calculatePlanTotals(store.campaign.recommendations, store.campaign.brief),
    auditLog: store.auditLog,
  });
}
