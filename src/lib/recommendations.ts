import { CHANNEL_SPECS } from './constants';
import { CampaignOption, ChannelId, EventBrief, PlanTotals } from './types';

export function computeEstimatedRegistrations(
  budget: number,
  costPerRegistration: number
): number {
  if (budget <= 0 || costPerRegistration <= 0) return 0;
  return Math.round(budget / costPerRegistration);
}

/**
 * Generates 6 tailored campaign options from the brief:
 * 4 paid channels funded from brief.paidBudget + 2 owned channels (Email, Organic)
 * with modest operational cost-per-registration allocations so every channel can be compared transparently.
 */
export function generateRecommendations(brief: EventBrief): CampaignOption[] {
  const paidBudget = Math.max(0, Math.round(brief.paidBudget));

  const googleBudget = Math.round((paidBudget * CHANNEL_SPECS.google_search.defaultShare) / 50) * 50;
  const metaBudget = Math.round((paidBudget * CHANNEL_SPECS.meta.defaultShare) / 50) * 50;
  const linkedinBudget = Math.round((paidBudget * CHANNEL_SPECS.linkedin.defaultShare) / 50) * 50;
  const retargetingBudget = Math.max(0, paidBudget - googleBudget - metaBudget - linkedinBudget);

  const audienceShort = brief.audience.trim() || `${brief.program} prospects`;

  const configs: Array<{
    channelId: ChannelId;
    audience: string;
    reason: string;
    budget: number;
    selected: boolean;
  }> = [
    {
      channelId: 'google_search',
      audience: `Active searchers for "${brief.program}" and related ${brief.eventType.toLowerCase()} queries in the US`,
      reason: `Captures high-intent prospective students who are already comparing programs like ${brief.program}.`,
      budget: googleBudget,
      selected: true,
    },
    {
      channelId: 'linkedin',
      audience: `${audienceShort} (filtered by job function, seniority, and bachelor's degree)`,
      reason: `Strongest B2C fit for graduate/career-focused events where professional context drives attendance.`,
      budget: linkedinBudget,
      selected: true,
    },
    {
      channelId: 'meta',
      audience: `Lookalike prospects and interest groups aligned with ${brief.program}`,
      reason: `Delivers broad top-of-funnel reach at a lower cost per registration than LinkedIn.`,
      budget: metaBudget,
      selected: true,
    },
    {
      channelId: 'retargeting',
      audience: `Website visitors who viewed the ${brief.program} page or started an inquiry in the last 30 days`,
      reason: `Lowest paid cost per registration; converts warm prospects who just need a timely ${brief.eventType.toLowerCase()} invite.`,
      budget: retargetingBudget,
      selected: true,
    },
    {
      channelId: 'email',
      audience: `Opted-in CRM inquiries interested in ${brief.program} from the past 12 months`,
      reason: `Owned channel with the highest conversion efficiency; covers registration volume without eating paid media budget.`,
      budget: 240,
      selected: true,
    },
    {
      channelId: 'organic',
      audience: `Connected University LinkedIn, Instagram, and alumni chapter followers`,
      reason: `Builds credibility through faculty and alumni shares while keeping marginal acquisition cost low.`,
      budget: 150,
      selected: false,
    },
  ];

  return configs.map((cfg) => {
    const spec = CHANNEL_SPECS[cfg.channelId];
    return {
      id: `opt_${cfg.channelId}`,
      channelId: cfg.channelId,
      channelName: spec.name,
      category: spec.category,
      audience: cfg.audience,
      reason: cfg.reason,
      budget: cfg.budget,
      costPerRegistration: spec.costPerRegistration,
      estimatedRegistrations: computeEstimatedRegistrations(cfg.budget, spec.costPerRegistration),
      selected: cfg.selected,
    };
  });
}

export function calculatePlanTotals(
  options: CampaignOption[],
  brief: EventBrief | null
): PlanTotals {
  const selected = options.filter((o) => o.selected);
  const totalPaidBudget = selected
    .filter((o) => o.category === 'paid')
    .reduce((sum, o) => sum + Math.max(0, o.budget), 0);
  const totalBudget = selected.reduce((sum, o) => sum + Math.max(0, o.budget), 0);
  const totalEstimatedRegistrations = selected.reduce(
    (sum, o) => sum + computeEstimatedRegistrations(o.budget, o.costPerRegistration),
    0
  );

  const paidBudgetCap = brief?.paidBudget ?? 0;
  const registrationGoal = brief?.registrationGoal ?? 0;
  const goalCoveragePct =
    registrationGoal > 0 ? Math.round((totalEstimatedRegistrations / registrationGoal) * 100) : 0;

  return {
    selectedCount: selected.length,
    totalPaidBudget,
    totalBudget,
    paidBudgetCap,
    budgetRemaining: paidBudgetCap - totalPaidBudget,
    overBudget: paidBudgetCap > 0 && totalPaidBudget > paidBudgetCap,
    totalEstimatedRegistrations,
    registrationGoal,
    goalCoveragePct,
    meetsGoal: registrationGoal > 0 && totalEstimatedRegistrations >= registrationGoal,
  };
}
