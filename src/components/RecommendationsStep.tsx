'use client';

import { useEffect, useState } from 'react';
import { formatCurrency, formatEventDate } from '@/lib/constants';
import { calculatePlanTotals, computeEstimatedRegistrations } from '@/lib/recommendations';
import { CampaignOption, EventBrief } from '@/lib/types';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Save } from 'lucide-react';

interface RecommendationsStepProps {
  brief: EventBrief;
  options: CampaignOption[];
  planApprovedAt: string | null;
  busy: boolean;
  onSavePlan: (options: Array<{ id: string; selected: boolean; budget: number }>) => Promise<void>;
  onApprovePlan: () => Promise<void>;
  onBack: () => void;
}

export function RecommendationsStep({
  brief,
  options,
  planApprovedAt,
  busy,
  onSavePlan,
  onApprovePlan,
  onBack,
}: RecommendationsStepProps) {
  const [draftOptions, setDraftOptions] = useState<CampaignOption[]>(options);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDraftOptions(options);
    setDirty(false);
  }, [options]);

  const totals = calculatePlanTotals(draftOptions, brief);

  const updateOption = (id: string, patch: Partial<Pick<CampaignOption, 'selected' | 'budget'>>) => {
    setDirty(true);
    setDraftOptions((prev) =>
      prev.map((opt) => {
        if (opt.id !== id) return opt;
        const nextBudget = patch.budget !== undefined ? Math.max(0, patch.budget) : opt.budget;
        const nextSelected = patch.selected !== undefined ? patch.selected : opt.selected;
        return {
          ...opt,
          selected: nextSelected,
          budget: nextBudget,
          estimatedRegistrations: computeEstimatedRegistrations(nextBudget, opt.costPerRegistration),
        };
      })
    );
  };

  const handleSave = async () => {
    await onSavePlan(
      draftOptions.map((o) => ({ id: o.id, selected: o.selected, budget: o.budget }))
    );
    setDirty(false);
  };

  const handleApprove = async () => {
    if (dirty) {
      await onSavePlan(
        draftOptions.map((o) => ({ id: o.id, selected: o.selected, budget: o.budget }))
      );
      setDirty(false);
    }
    await onApprovePlan();
  };

  return (
    <section>
      <div className="page-header">
        <div>
          <h1 className="page-title">Channel Recommendations</h1>
          <p className="page-subtitle">
            {brief.program} {brief.eventType} · {formatEventDate(brief.dateTime)}. Toggle channels
            and adjust budgets to hit your target of{' '}
            <strong>{brief.registrationGoal} registrations</strong>.
          </p>
        </div>
        {planApprovedAt && !dirty && (
          <span className="badge badge-success">
            <CheckCircle2 size={13} />
            Plan Approved
          </span>
        )}
      </div>

      {/* Totals Strip */}
      <div className="summary-strip">
        <div className="stat-tile">
          <div className="stat-label">Estimated Registrations</div>
          <div className="stat-value">
            {totals.totalEstimatedRegistrations}
            <span style={{ fontSize: 15, color: 'var(--ink-muted)', fontWeight: 500 }}>
              {' '}
              / {totals.registrationGoal}
            </span>
          </div>
          <div className="progress-track">
            <div
              className={`progress-fill ${totals.meetsGoal ? 'success' : ''}`}
              style={{ width: `${Math.min(100, totals.goalCoveragePct)}%` }}
            />
          </div>
          <div className="stat-note">
            {totals.goalCoveragePct}% of registration goal
          </div>
        </div>

        <div className="stat-tile">
          <div className="stat-label">Selected Paid Budget</div>
          <div className="stat-value">{formatCurrency(totals.totalPaidBudget)}</div>
          <div className="progress-track">
            <div
              className={`progress-fill ${totals.overBudget ? 'over' : ''}`}
              style={{
                width: `${
                  totals.paidBudgetCap > 0
                    ? Math.min(100, (totals.totalPaidBudget / totals.paidBudgetCap) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
          <div className="stat-note">
            {totals.overBudget
              ? `${formatCurrency(Math.abs(totals.budgetRemaining))} over brief cap`
              : `${formatCurrency(totals.budgetRemaining)} left of ${formatCurrency(totals.paidBudgetCap)} cap`}
          </div>
        </div>

        <div className="stat-tile">
          <div className="stat-label">Total Plan Budget</div>
          <div className="stat-value">{formatCurrency(totals.totalBudget)}</div>
          <div className="stat-note">Paid media + owned channel ops</div>
        </div>

        <div className="stat-tile">
          <div className="stat-label">Selected Channels</div>
          <div className="stat-value">
            {totals.selectedCount}
            <span style={{ fontSize: 15, color: 'var(--ink-muted)', fontWeight: 500 }}>
              {' '}
              / {draftOptions.length}
            </span>
          </div>
          <div className="stat-note">
            {totals.totalEstimatedRegistrations > 0
              ? `Blended CPR: ${formatCurrency(Math.round(totals.totalBudget / totals.totalEstimatedRegistrations))}`
              : 'Select at least 1 channel'}
          </div>
        </div>
      </div>

      {totals.overBudget && (
        <div className="alert alert-warning" style={{ marginBottom: 16 }}>
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            Selected paid budget ({formatCurrency(totals.totalPaidBudget)}) exceeds the brief&apos;s{' '}
            {formatCurrency(totals.paidBudgetCap)} cap. You can lower channel allocations below or
            proceed if leadership approved the extra spend.
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Recommended Channel Mix</h2>
            <p className="card-subtitle">
              Formula: <span className="mono">estimated registrations = round(budget ÷ cost per registration)</span>
            </p>
          </div>
          {dirty && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleSave}
              disabled={busy}
            >
              <Save size={14} />
              Save Changes
            </button>
          )}
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 46 }}>Use</th>
                <th>Channel</th>
                <th>Audience &amp; Rationale</th>
                <th>Budget ($)</th>
                <th>CPR</th>
                <th>Est. Regs</th>
              </tr>
            </thead>
            <tbody>
              {draftOptions.map((opt) => (
                <tr key={opt.id} className={opt.selected ? '' : 'unselected'}>
                  <td>
                    <input
                      type="checkbox"
                      checked={opt.selected}
                      onChange={(e) => updateOption(opt.id, { selected: e.target.checked })}
                      aria-label={`Select ${opt.channelName}`}
                      style={{ width: 16, height: 16, accentColor: 'var(--navy)' }}
                    />
                  </td>
                  <td style={{ minWidth: 185 }}>
                    <div className="channel-name">
                      <span>{opt.channelName}</span>
                    </div>
                    <div style={{ marginTop: 5 }}>
                      <span
                        className={`badge ${opt.category === 'paid' ? 'badge-navy' : 'badge-neutral'}`}
                      >
                        {opt.category === 'paid' ? 'Paid Media' : 'Owned'}
                      </span>
                    </div>
                  </td>
                  <td style={{ maxWidth: 380 }}>
                    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink)' }}>
                      {opt.audience}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 4 }}>
                      {opt.reason}
                    </div>
                  </td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      step={25}
                      className="budget-input"
                      value={opt.budget}
                      onChange={(e) => updateOption(opt.id, { budget: Number(e.target.value) })}
                      aria-label={`Budget for ${opt.channelName}`}
                    />
                  </td>
                  <td style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--ink-secondary)' }}>
                    {formatCurrency(opt.costPerRegistration)}
                  </td>
                  <td style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', fontSize: 15 }}>
                    {opt.estimatedRegistrations}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="action-bar">
        <button type="button" className="btn btn-secondary" onClick={onBack} disabled={busy}>
          <ArrowLeft size={15} />
          Edit Brief
        </button>

        <div className="row">
          {dirty && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleSave}
              disabled={busy}
            >
              <Save size={15} />
              Save Plan
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleApprove}
            disabled={busy || totals.selectedCount === 0}
          >
            {busy ? 'Generating Draft Assets…' : 'Approve Plan & Generate Drafts'}
            <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </section>
  );
}
