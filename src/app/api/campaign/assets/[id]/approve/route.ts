import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { runAssetChecks } from '@/lib/compliance';
import { calculatePlanTotals } from '@/lib/recommendations';
import { appendAuditLog, readStore, syncWorkflowStatus, writeStore } from '@/lib/store';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { user, deniedResponse } = requireMarketingAccess(
    request,
    `POST /api/campaign/assets/${id}/approve`
  );
  if (deniedResponse) return deniedResponse;

  const store = readStore();
  const asset = store.campaign.assets.find((a) => a.id === id);
  if (!asset) {
    return NextResponse.json({ error: `Asset "${id}" not found.` }, { status: 404 });
  }

  // Always re-run Step 4 compliance checks on the server before allowing approval.
  const checks = runAssetChecks(asset);
  asset.checks = checks;

  if (!checks.passed) {
    writeStore(store);
    return NextResponse.json(
      {
        error: 'Approval blocked by server compliance checks.',
        code: 'COMPLIANCE_FAILED',
        issues: checks.issues,
        asset,
      },
      { status: 422 }
    );
  }

  asset.status = 'approved';
  asset.approvedAt = new Date().toISOString();
  asset.approvedBy = user.name;
  asset.updatedAt = asset.approvedAt;

  syncWorkflowStatus(store.campaign);

  appendAuditLog(
    store,
    user,
    'asset_approved',
    asset.label,
    `Approved ${asset.label} (v${asset.version}) after passing all compliance checks.`
  );

  writeStore(store);

  return NextResponse.json({
    asset,
    campaign: store.campaign,
    totals: calculatePlanTotals(store.campaign.recommendations, store.campaign.brief),
    auditLog: store.auditLog,
  });
}
