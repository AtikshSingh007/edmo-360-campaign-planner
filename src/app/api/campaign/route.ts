import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { calculatePlanTotals } from '@/lib/recommendations';
import { readStore } from '@/lib/store';

export async function GET(request: NextRequest) {
  const { user, deniedResponse } = await requireMarketingAccess(request, 'GET /api/campaign');
  if (deniedResponse || !user) return deniedResponse!;

  const store = await readStore();
  const totals = calculatePlanTotals(store.campaign.recommendations, store.campaign.brief);
  const llmConfigured = Boolean(process.env.LLM_API_KEY);

  return NextResponse.json({
    user,
    campaign: store.campaign,
    totals,
    auditLog: store.auditLog,
    generatorInfo: {
      activeProvider: llmConfigured && process.env.TEXT_GENERATOR_PROVIDER === 'llm' ? 'llm' : 'template',
      llmConfigured,
      model: llmConfigured ? process.env.LLM_MODEL ?? 'gpt-4o-mini' : null,
    },
  });
}
