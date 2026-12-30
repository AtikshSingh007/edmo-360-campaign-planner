import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireMarketingAccess } from '@/lib/auth';
import { runCampaignAgent } from '@/lib/campaign-agent';
import { readStore, writeStore } from '@/lib/store';

const runAgentSchema = z.object({
  prompt: z.string().trim().max(600).optional(),
  mode: z.enum(['plan_and_draft', 'launch']).optional().default('plan_and_draft'),
  autoRebalance: z.boolean().optional().default(true),
  autoApproveCompliant: z.boolean().optional().default(true),
  confirmLaunch: z.boolean().optional().default(false),
});

export async function POST(request: NextRequest) {
  const { user, deniedResponse } = requireMarketingAccess(
    request,
    'POST /api/agent/run'
  );
  if (deniedResponse) return deniedResponse;

  let body: unknown = {};
  try {
    const raw = await request.text();
    if (raw.trim()) {
      body = JSON.parse(raw);
    }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = runAgentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid agent run request.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  if (parsed.data.mode === 'launch' && !parsed.data.confirmLaunch) {
    return NextResponse.json(
      {
        error: 'Explicit human confirmation (confirmLaunch: true) is required before the agent can launch.',
        code: 'CONFIRMATION_REQUIRED',
      },
      { status: 400 }
    );
  }

  const store = readStore();
  const result = await runCampaignAgent(store, user, parsed.data);

  if (result.status === 'blocked' && parsed.data.mode === 'launch') {
    writeStore(store);
    return NextResponse.json(
      {
        error: result.summary,
        code: 'LAUNCH_GATE_BLOCKED',
        blockers: result.blockers ?? [],
        run: result,
        campaign: store.campaign,
        totals: result.totals,
        auditLog: store.auditLog,
      },
      { status: 409 }
    );
  }

  writeStore(store);

  return NextResponse.json({
    run: result,
    campaign: store.campaign,
    totals: result.totals,
    auditLog: store.auditLog,
  });
}
