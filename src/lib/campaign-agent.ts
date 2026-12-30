import crypto from 'node:crypto';
import { parseAgentCommand } from './agent-parser';
import { runAssetChecks } from './compliance';
import { DEFAULT_BRIEF, INSTITUTION, slugify } from './constants';
import {
  calculatePlanTotals,
  computeEstimatedRegistrations,
  generateRecommendations,
} from './recommendations';
import { appendAuditLog, syncWorkflowStatus } from './store';
import { generateAllDraftAssets, getTextGenerator } from './text-generator';
import {
  CampaignOption,
  EventBrief,
  PlanTotals,
  SessionUser,
  StoreData,
} from './types';

export type AgentRunMode = 'plan_and_draft' | 'launch';
export type AgentStepStatus = 'done' | 'paused' | 'blocked' | 'skipped';

export interface AgentRunStep {
  id: string;
  tool: string;
  title: string;
  status: AgentStepStatus;
  detail: string;
  timestamp: string;
}

export interface AgentRunOptions {
  prompt?: string;
  mode?: AgentRunMode;
  autoRebalance?: boolean;
  autoApproveCompliant?: boolean;
  confirmLaunch?: boolean;
}

export interface AgentRunResult {
  runId: string;
  mode: AgentRunMode;
  status: 'awaiting_review' | 'awaiting_launch_confirmation' | 'launched' | 'blocked';
  summary: string;
  steps: AgentRunStep[];
  providerUsed: 'template' | 'llm';
  totals: PlanTotals;
  blockers?: string[];
}

function makeStep(
  tool: string,
  title: string,
  status: AgentStepStatus,
  detail: string
): AgentRunStep {
  return {
    id: `step_${crypto.randomBytes(3).toString('hex')}`,
    tool,
    title,
    status,
    detail,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Redistributes paid media budget across selected paid channels inversely
 * proportional to cost per registration (CPR) to maximize projected signups
 * within brief.paidBudget.
 */
function rebalancePaidOptions(options: CampaignOption[], paidBudgetCap: number): CampaignOption[] {
  const selectedPaid = options.filter((o) => o.selected && o.category === 'paid');
  if (selectedPaid.length === 0 || paidBudgetCap <= 0) return options;

  const weights = selectedPaid.map((o) => 1 / Math.max(1, o.costPerRegistration));
  const weightSum = weights.reduce((sum, w) => sum + w, 0);
  let allocated = 0;
  const nextBudgets = new Map<string, number>();

  selectedPaid.forEach((opt, idx) => {
    const isLast = idx === selectedPaid.length - 1;
    const share = isLast
      ? Math.max(0, Math.round(paidBudgetCap) - allocated)
      : Math.round(((paidBudgetCap * weights[idx]) / weightSum) / 25) * 25;
    allocated += share;
    nextBudgets.set(opt.id, share);
  });

  return options.map((opt) => {
    const nextBudget = nextBudgets.get(opt.id);
    if (nextBudget === undefined) return opt;
    return {
      ...opt,
      budget: nextBudget,
      estimatedRegistrations: computeEstimatedRegistrations(nextBudget, opt.costPerRegistration),
    };
  });
}

async function generateOptionalExecutiveNote(
  brief: EventBrief,
  totals: PlanTotals,
  assetCount: number,
  approvedCount: number,
  fallbackNote: string
): Promise<{ text: string; provider: 'template' | 'llm' }> {
  const apiKey = process.env.LLM_API_KEY;
  if (process.env.TEXT_GENERATOR_PROVIDER !== 'llm' || !apiKey) {
    return { text: fallbackNote, provider: 'template' };
  }

  const baseUrl = (process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.LLM_MODEL ?? 'gpt-4o-mini';

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 140,
        messages: [
          {
            role: 'system',
            content:
              'You are the EDMO 360 Campaign Agent for Connected University. Write a concise 2-sentence executive summary of the campaign run. Never promise admission or guaranteed outcomes.',
          },
          {
            role: 'user',
            content: `Event: ${brief.program} ${brief.eventType} on ${brief.dateTime}. Paid budget: $${totals.totalPaidBudget} (cap $${totals.paidBudgetCap}). Projected registrations: ${totals.totalEstimatedRegistrations} / ${totals.registrationGoal} (${totals.goalCoveragePct}%). Assets generated: ${assetCount}, approved: ${approvedCount}. Still awaiting human confirmation before launch.`,
          },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { text: fallbackNote, provider: 'template' };
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) return { text: fallbackNote, provider: 'template' };
    return { text, provider: 'llm' };
  } catch {
    return { text: fallbackNote, provider: 'template' };
  }
}

/**
 * Multi-step autonomous Campaign Runner Agent.
 * Executes brief parsing, channel planning, budget optimization, draft generation,
 * and server-side compliance verification while preserving EDMO 360's core rule:
 * humans always confirm before launching.
 */
export async function runCampaignAgent(
  store: StoreData,
  user: SessionUser,
  options: AgentRunOptions
): Promise<AgentRunResult> {
  const runId = `run_${crypto.randomBytes(3).toString('hex')}`;
  const mode: AgentRunMode = options.mode ?? 'plan_and_draft';
  const steps: AgentRunStep[] = [];
  const generator = getTextGenerator();
  let providerUsed: 'template' | 'llm' = generator.providerName === 'llm' ? 'llm' : 'template';

  // MODE: GATED LAUNCH
  if (mode === 'launch') {
    if (!options.confirmLaunch) {
      const totals = calculatePlanTotals(store.campaign.recommendations, store.campaign.brief);
      steps.push(
        makeStep(
          'launch_gate',
          'Human Launch Confirmation Required',
          'blocked',
          'Set confirmLaunch=true after reviewing all approved assets to execute launch.'
        )
      );
      return {
        runId,
        mode,
        status: 'blocked',
        summary: 'Launch blocked: explicit human confirmation is required.',
        steps,
        providerUsed,
        totals,
        blockers: ['Explicit launch confirmation is required.'],
      };
    }

    const blockers: string[] = [];
    if (!store.campaign.brief || !store.campaign.planApprovedAt) {
      blockers.push('Campaign plan has not been approved yet.');
    }
    const launchTotals = calculatePlanTotals(store.campaign.recommendations, store.campaign.brief);
    if (launchTotals.overBudget) {
      blockers.push(
        `Selected paid budget ($${launchTotals.totalPaidBudget.toLocaleString()}) exceeds brief paid budget ($${launchTotals.paidBudgetCap.toLocaleString()}).`
      );
    }
    if (store.campaign.assets.length === 0) {
      blockers.push('No campaign assets have been generated yet.');
    }
    for (const asset of store.campaign.assets) {
      asset.checks = runAssetChecks(asset);
      if (asset.status !== 'approved') {
        blockers.push(`${asset.label} is not approved yet.`);
      } else if (!asset.checks.passed) {
        blockers.push(`${asset.label} has ${asset.checks.issues.length} failing compliance check(s).`);
      }
    }

    if (blockers.length > 0) {
      const totals = calculatePlanTotals(store.campaign.recommendations, store.campaign.brief);
      steps.push(
        makeStep(
          'launch_gate',
          'Server Launch Gate Blocked',
          'blocked',
          `Blocked by ${blockers.length} issue(s): ${blockers.join(' ')}`
        )
      );
      return {
        runId,
        mode,
        status: 'blocked',
        summary: 'Agent could not launch because one or more server gates failed.',
        steps,
        providerUsed,
        totals,
        blockers,
      };
    }

    const selectedChannels = store.campaign.recommendations.filter((r) => r.selected);
    const totals = calculatePlanTotals(store.campaign.recommendations, store.campaign.brief);
    const brief = store.campaign.brief!;
    const eventSlug = slugify(`${brief.program}-${brief.eventType}`);
    const referenceId = `EDMO-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    store.campaign.launch = {
      launchedAt: new Date().toISOString(),
      launchedBy: `${user.name} (via Agent)`,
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
      `[Agent ${runId}] Launched simulated campaign (${selectedChannels.length} channels, $${totals.totalBudget.toLocaleString()} budget, ~${totals.totalEstimatedRegistrations} est. regs).`
    );

    steps.push(
      makeStep(
        'launch_campaign',
        'Simulated Campaign Launched',
        'done',
        `${referenceId} is live across ${selectedChannels.length} channel(s) with UTM tracking URLs.`
      )
    );

    return {
      runId,
      mode,
      status: 'launched',
      summary: `Campaign ${referenceId} launched across ${selectedChannels.length} channels (~${totals.totalEstimatedRegistrations} projected registrations).`,
      steps,
      providerUsed: 'template',
      totals,
    };
  }

  // MODE: PLAN & DRAFT (Autonomous multi-step execution up to human launch gate)
  const autoRebalance = options.autoRebalance ?? true;
  const autoApproveCompliant = options.autoApproveCompliant ?? false;
  let brief: EventBrief;

  if (options.prompt && options.prompt.trim()) {
    const parsed = parseAgentCommand(options.prompt);
    if (parsed.type === 'plan_brief' && parsed.brief) {
      brief = { ...DEFAULT_BRIEF, ...parsed.brief };
      steps.push(
        makeStep(
          'parse_prompt',
          'Parsed Campaign Goal',
          'done',
          `Extracted ${brief.program} ${brief.eventType} on ${brief.dateTime.slice(0, 10)} · Paid budget $${brief.paidBudget.toLocaleString()} · Goal ${brief.registrationGoal} regs.`
        )
      );
    } else if (store.campaign.brief) {
      brief = store.campaign.brief;
      steps.push(
        makeStep(
          'load_brief',
          'Using Existing Event Brief',
          'done',
          `Continuing with saved brief: "${brief.title}" (${brief.program}).`
        )
      );
    } else {
      brief = DEFAULT_BRIEF;
      steps.push(
        makeStep(
          'default_brief',
          'Loaded Default Sample Brief',
          'done',
          `No brief details detected; initialized ${brief.program} ${brief.eventType} ($${brief.paidBudget.toLocaleString()}).`
        )
      );
    }
  } else if (store.campaign.brief) {
    brief = store.campaign.brief;
    steps.push(
      makeStep(
        'load_brief',
        'Loaded Existing Event Brief',
        'done',
        `Loaded "${brief.title}" for ${brief.program}.`
      )
    );
  } else {
    brief = DEFAULT_BRIEF;
    steps.push(
      makeStep(
        'default_brief',
        'Loaded Default Sample Brief',
        'done',
        `Initialized Connected University sample brief for ${brief.program}.`
      )
    );
  }

  // Step 2: Generate 6 channel recommendations
  let recommendations = generateRecommendations(brief);
  const initialTotals = calculatePlanTotals(recommendations, brief);
  steps.push(
    makeStep(
      'generate_recommendations',
      'Generated 6 Channel Options',
      'done',
      `Created 4 paid + 2 owned channel options (${initialTotals.selectedCount} selected, ~${initialTotals.totalEstimatedRegistrations} est. regs).`
    )
  );

  // Step 3: Optimize paid spend allocation inversely by CPR
  if (autoRebalance && brief.paidBudget > 0) {
    recommendations = rebalancePaidOptions(recommendations, brief.paidBudget);
    const rebalancedTotals = calculatePlanTotals(recommendations, brief);
    // If still below goal, enable low-cost organic channel automatically
    if (!rebalancedTotals.meetsGoal) {
      recommendations = recommendations.map((opt) =>
        opt.channelId === 'organic' ? { ...opt, selected: true } : opt
      );
    }
    const finalTotals = calculatePlanTotals(recommendations, brief);
    steps.push(
      makeStep(
        'optimize_budget',
        'Auto-Rebalanced Paid Spend',
        'done',
        `Weighted paid spend inversely by CPR: $${finalTotals.totalPaidBudget.toLocaleString()} paid / $${finalTotals.paidBudgetCap.toLocaleString()} cap · ~${finalTotals.totalEstimatedRegistrations} est. regs (${finalTotals.goalCoveragePct}% of goal).`
      )
    );
  } else {
    steps.push(
      makeStep(
        'optimize_budget',
        'Auto-Rebalance Skipped',
        'skipped',
        'Kept default benchmark channel budget split.'
      )
    );
  }

  // Save brief & recommendations
  store.campaign.brief = brief;
  store.campaign.recommendations = recommendations;
  store.campaign.launch = null;

  appendAuditLog(
    store,
    user,
    'brief_saved',
    brief.program,
    `[Agent ${runId}] Saved brief "${brief.title}" (${brief.eventType}, goal ${brief.registrationGoal}, paid budget $${brief.paidBudget.toLocaleString()}).`
  );
  appendAuditLog(
    store,
    user,
    'recommendations_generated',
    `${recommendations.length} channel options`,
    `[Agent ${runId}] Generated & optimized ${recommendations.length} channel options.`
  );

  // Step 4: Approve plan & generate drafts
  const selectedOptions = recommendations.filter((o) => o.selected);
  const assets = await generateAllDraftAssets(brief, selectedOptions, generator);
  const usedLlm = assets.some((a) => a.providerUsed === 'llm');
  providerUsed = usedLlm ? 'llm' : 'template';

  const now = new Date().toISOString();
  store.campaign.planApprovedAt = now;
  store.campaign.planApprovedBy = `${user.name} (via Agent)`;
  store.campaign.assets = assets;
  store.campaign.generatorProvider = providerUsed;

  const totals = calculatePlanTotals(recommendations, brief);
  appendAuditLog(
    store,
    user,
    'plan_approved',
    brief.program,
    `[Agent ${runId}] Approved plan with ${selectedOptions.length} channels (~${totals.totalEstimatedRegistrations} est. regs).`
  );
  appendAuditLog(
    store,
    user,
    'drafts_generated',
    `${assets.length} draft assets`,
    `[Agent ${runId}] Generated ${assets.length} draft assets via ${providerUsed} provider.`
  );

  steps.push(
    makeStep(
      'generate_drafts',
      'Generated Campaign Draft Assets',
      'done',
      `Created ${assets.length} assets (${selectedOptions.length} channel ads + landing page + registration form) via ${providerUsed}.`
    )
  );

  // Step 5: Run server compliance checks on every asset
  let passingCount = 0;
  let approvedCount = 0;
  const failingLabels: string[] = [];

  for (const asset of assets) {
    asset.checks = runAssetChecks(asset);
    if (asset.checks.passed) {
      passingCount += 1;
      if (autoApproveCompliant) {
        asset.status = 'approved';
        asset.approvedAt = new Date().toISOString();
        asset.approvedBy = `${user.name} (Agent Verified)`;
        approvedCount += 1;
        appendAuditLog(
          store,
          user,
          'asset_approved',
          asset.label,
          `[Agent ${runId}] Auto-approved ${asset.label} (v${asset.version}) after passing all server compliance checks.`
        );
      }
    } else {
      failingLabels.push(asset.label);
    }
  }

  steps.push(
    makeStep(
      'compliance_audit',
      'Ran Step 4 Compliance Checks',
      failingLabels.length === 0 ? 'done' : 'blocked',
      failingLabels.length === 0
        ? `All ${passingCount}/${assets.length} assets passed length limits, promise scan, and email-consent verification.`
        : `${failingLabels.length} asset(s) blocked by compliance: ${failingLabels.join(', ')}.`
    )
  );

  syncWorkflowStatus(store.campaign);

  // Step 6: Pause at human-in-the-loop gate before launching
  const readyForLaunch = store.campaign.status === 'ready_to_launch';
  steps.push(
    makeStep(
      'human_gate',
      readyForLaunch ? 'Paused for Launch Confirmation' : 'Paused for Human Asset Review',
      'paused',
      readyForLaunch
        ? `All ${approvedCount}/${assets.length} assets are approved and compliant. Waiting for your explicit confirmation to launch.`
        : `${approvedCount}/${assets.length} assets approved. Review and approve remaining drafts before launching.`
    )
  );

  const fallbackSummary = readyForLaunch
    ? `Agent built and verified the ${brief.program} ${brief.eventType} campaign across ${selectedOptions.length} channels (~${totals.totalEstimatedRegistrations}/${totals.registrationGoal} est. regs). All ${assets.length} assets passed compliance checks and are ready for your final launch confirmation.`
    : `Agent generated ${assets.length} draft assets for ${brief.program} ${brief.eventType} (~${totals.totalEstimatedRegistrations} est. regs). Please review and approve pending assets before launching.`;

  const execNote = await generateOptionalExecutiveNote(
    brief,
    totals,
    assets.length,
    approvedCount,
    fallbackSummary
  );

  return {
    runId,
    mode,
    status: readyForLaunch ? 'awaiting_launch_confirmation' : 'awaiting_review',
    summary: execNote.text,
    steps,
    providerUsed: execNote.provider === 'llm' || usedLlm ? 'llm' : 'template',
    totals,
    blockers: failingLabels.length > 0 ? failingLabels : undefined,
  };
}
