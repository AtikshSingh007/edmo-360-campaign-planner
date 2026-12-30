import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { runAssetChecks } from '@/lib/compliance';
import { calculatePlanTotals } from '@/lib/recommendations';
import { appendAuditLog, syncWorkflowStatus, withStoreTransaction } from '@/lib/store';
import { getTextGenerator } from '@/lib/text-generator';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { user, deniedResponse } = await requireMarketingAccess(
    request,
    `POST /api/campaign/assets/${id}/regenerate`
  );
  if (deniedResponse || !user) return deniedResponse!;

  const result = await withStoreTransaction(async (store) => {
    if (!store.campaign.brief) {
      return { error: 'Event brief not found.', status: 400 as const };
    }

    const assetIndex = store.campaign.assets.findIndex((a) => a.id === id);
    if (assetIndex === -1) {
      return { error: `Asset "${id}" not found.`, status: 404 as const };
    }

    const asset = store.campaign.assets[assetIndex];
    const generator = getTextGenerator();
    const nextVariant = asset.version;

    if (asset.kind === 'ad_copy') {
      const channel = store.campaign.recommendations.find(
        (r) => r.channelId === asset.channelId
      );
      if (!channel) {
        return { error: 'Associated channel not found.', status: 404 as const };
      }
      asset.content = await generator.generateAdCopy(
        store.campaign.brief,
        channel,
        nextVariant
      );
    } else if (asset.kind === 'landing_page') {
      asset.content = await generator.generateLandingPage(
        store.campaign.brief,
        nextVariant
      );
    } else {
      asset.content = await generator.generateRegistrationForm(
        store.campaign.brief,
        nextVariant
      );
    }

    asset.status = 'draft';
    asset.approvedAt = undefined;
    asset.approvedBy = undefined;
    asset.version += 1;
    asset.updatedAt = new Date().toISOString();
    asset.providerUsed = generator.lastProviderUsed;
    asset.checks = runAssetChecks(asset);

    store.campaign.launch = null;
    syncWorkflowStatus(store.campaign);

    const fallbackNote =
      generator.providerName === 'llm' && generator.lastProviderUsed === 'template'
        ? ' (fell back to template)'
        : '';
    appendAuditLog(
      store,
      user,
      'asset_regenerated',
      asset.label,
      `Regenerated ${asset.label} (v${asset.version}) via ${generator.lastProviderUsed} provider${fallbackNote}.`
    );

    return { asset, store };
  });

  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    asset: result.asset,
    campaign: result.store.campaign,
    totals: calculatePlanTotals(result.store.campaign.recommendations, result.store.campaign.brief),
    auditLog: result.store.auditLog,
  });
}
