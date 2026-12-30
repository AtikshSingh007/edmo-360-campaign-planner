import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { runAssetChecks } from '@/lib/compliance';
import { calculatePlanTotals } from '@/lib/recommendations';
import { appendAuditLog, syncWorkflowStatus, withStoreTransaction } from '@/lib/store';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { user, deniedResponse } = await requireMarketingAccess(
    request,
    `POST /api/campaign/assets/${id}/approve`
  );
  if (deniedResponse || !user) return deniedResponse!;

  const result = await withStoreTransaction((store) => {
    const asset = store.campaign.assets.find((a) => a.id === id);
    if (!asset) {
      return { error: `Asset "${id}" not found.`, status: 404 as const };
    }

    const checks = runAssetChecks(asset);
    asset.checks = checks;

    if (!checks.passed) {
      return {
        error: 'Approval blocked by server compliance checks.',
        code: 'COMPLIANCE_FAILED',
        issues: checks.issues,
        asset,
        status: 422 as const,
      };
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

    return { asset, store };
  });

  if ('error' in result) {
    return NextResponse.json(
      {
        error: result.error,
        ...(result.code ? { code: result.code } : {}),
        ...(result.issues ? { issues: result.issues } : {}),
        ...(result.asset ? { asset: result.asset } : {}),
      },
      { status: result.status }
    );
  }

  return NextResponse.json({
    asset: result.asset,
    campaign: result.store.campaign,
    totals: calculatePlanTotals(result.store.campaign.recommendations, result.store.campaign.brief),
    auditLog: result.store.auditLog,
  });
}
