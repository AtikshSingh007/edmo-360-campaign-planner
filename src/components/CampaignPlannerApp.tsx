'use client';

import { useCallback, useEffect, useState } from 'react';
import { BriefStep } from './BriefStep';
import { AgentChatDrawer, AuditDrawer, ForbiddenView } from './DrawersAndAuth';
import { DraftsStep } from './DraftsStep';
import { LaunchStep } from './LaunchStep';
import { RecommendationsStep } from './RecommendationsStep';
import { DEFAULT_BRIEF } from '@/lib/constants';
import {
  AuditLogEntry,
  CampaignState,
  EventBrief,
  PlanTotals,
  SessionUser,
  UserRole,
} from '@/lib/types';
import { AlertCircle, Bot, Check, History } from 'lucide-react';

type ActiveTab = 'brief' | 'plan' | 'drafts' | 'launch';

interface ApiState {
  user: SessionUser;
  campaign: CampaignState;
  totals: PlanTotals;
  auditLog: AuditLogEntry[];
}

export function CampaignPlannerApp() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [campaign, setCampaign] = useState<CampaignState | null>(null);
  const [totals, setTotals] = useState<PlanTotals | null>(null);
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>('brief');
  const [forbidden, setForbidden] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAudit, setShowAudit] = useState(false);
  const [showChat, setShowChat] = useState(false);

  const loadState = useCallback(async (jumpToStatus = false) => {
    setError(null);
    const sessionRes = await fetch('/api/session', { cache: 'no-store' });
    const sessionData = (await sessionRes.json()) as { user: SessionUser };
    setUser(sessionData.user);

    const res = await fetch('/api/campaign', { cache: 'no-store' });
    if (res.status === 403) {
      setForbidden(true);
      setLoading(false);
      return;
    }
    setForbidden(false);
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      setError(errData.error ?? 'Failed to load campaign state.');
      setLoading(false);
      return;
    }

    const data = (await res.json()) as ApiState;
    setUser(data.user);
    setCampaign(data.campaign);
    setTotals(data.totals);
    setAuditLog(data.auditLog);

    if (jumpToStatus) {
      if (data.campaign.launch || data.campaign.status === 'ready_to_launch') {
        setActiveTab('launch');
      } else if (data.campaign.assets.length > 0) {
        setActiveTab('drafts');
      } else if (data.campaign.recommendations.length > 0) {
        setActiveTab('plan');
      } else {
        setActiveTab('brief');
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadState(true);
  }, [loadState]);

  const applyResponse = (data: {
    campaign: CampaignState;
    totals: PlanTotals;
    auditLog: AuditLogEntry[];
  }) => {
    setCampaign(data.campaign);
    setTotals(data.totals);
    setAuditLog(data.auditLog);
  };

  const handleRoleSwitch = async (role: UserRole) => {
    setError(null);
    setBusy(true);
    try {
      await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      await loadState(true);
    } finally {
      setBusy(false);
    }
  };

  const handleBriefSubmit = async (brief: EventBrief): Promise<string | null> => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/campaign/brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(brief),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error ?? 'Could not save brief.';
        setError(msg);
        return msg;
      }
      applyResponse(data);
      setActiveTab('plan');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleSavePlan = async (
    options: Array<{ id: string; selected: boolean; budget: number }>
  ) => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/campaign/plan', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ options }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Could not update plan.');
        return;
      }
      applyResponse(data);
    } finally {
      setBusy(false);
    }
  };

  const handleApprovePlan = async (): Promise<string | null> => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/campaign/plan/approve', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error ?? 'Could not approve plan.';
        setError(msg);
        return msg;
      }
      applyResponse(data);
      setActiveTab('drafts');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleEditAsset = async (assetId: string, content: unknown) => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/campaign/assets/${assetId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Could not save asset edit.');
        return;
      }
      applyResponse(data);
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateAsset = async (assetId: string) => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/campaign/assets/${assetId}/regenerate`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Could not regenerate asset.');
        return;
      }
      applyResponse(data);
    } finally {
      setBusy(false);
    }
  };

  const handleApproveAsset = async (assetId: string) => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/campaign/assets/${assetId}/approve`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Asset approval blocked by server compliance checks.');
        return;
      }
      applyResponse(data);
    } finally {
      setBusy(false);
    }
  };

  const handleLaunch = async (): Promise<string | null> => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/campaign/launch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error ?? 'Launch blocked by server.';
        setError(msg);
        return msg;
      }
      applyResponse(data);
      setActiveTab('launch');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleRunAgent = async (options: {
    prompt?: string;
    mode?: 'plan_and_draft' | 'launch';
    confirmLaunch?: boolean;
  }): Promise<{
    run?: {
      runId: string;
      status: 'awaiting_review' | 'awaiting_launch_confirmation' | 'launched' | 'blocked';
      summary: string;
      steps: Array<{
        id: string;
        tool: string;
        title: string;
        status: 'done' | 'paused' | 'blocked' | 'skipped';
        detail: string;
      }>;
      providerUsed: 'template' | 'llm';
    };
    error?: string;
  }> => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/agent/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: options.prompt,
          mode: options.mode ?? 'plan_and_draft',
          autoRebalance: true,
          autoApproveCompliant: true,
          confirmLaunch: options.confirmLaunch ?? false,
        }),
      });
      const data = await res.json();
      if (data.campaign && data.totals && data.auditLog) {
        applyResponse(data);
        if (data.campaign.launch || data.campaign.status === 'ready_to_launch') {
          setActiveTab('launch');
        } else if (data.campaign.assets.length > 0) {
          setActiveTab('drafts');
        } else if (data.campaign.recommendations.length > 0) {
          setActiveTab('plan');
        }
      }
      if (!res.ok) {
        const msg = data.error ?? 'Agent run was blocked by the server.';
        setError(msg);
        return { run: data.run, error: msg };
      }
      return { run: data.run };
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/campaign/reset', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Could not reset campaign.');
        return;
      }
      applyResponse(data);
      setActiveTab('brief');
    } finally {
      setBusy(false);
    }
  };

  const hasPlan = Boolean(campaign && campaign.recommendations.length > 0);
  const hasDrafts = Boolean(campaign && campaign.assets.length > 0);
  const allApproved =
    Boolean(campaign && campaign.assets.length > 0) &&
    campaign!.assets.every((a) => a.status === 'approved' && a.checks.passed);

  const buildStatusSummary = (): string => {
    if (!campaign || !campaign.brief) {
      return 'Stage: Brief\nNo event brief saved yet. Tell me what event to plan (for example: "Plan a webinar for the Online MBA on Jan 14 with $4,000").';
    }
    const approvedCount = campaign.assets.filter((a) => a.status === 'approved').length;
    const failingAssets = campaign.assets.filter((a) => !a.checks.passed);
    const lines = [
      `Stage: ${campaign.status.replace(/_/g, ' ')}`,
      `Event: ${campaign.brief.program} ${campaign.brief.eventType}`,
    ];
    if (totals) {
      lines.push(
        `Plan: ${totals.selectedCount} channel(s) selected · $${totals.totalPaidBudget.toLocaleString()} paid / $${totals.paidBudgetCap.toLocaleString()} cap · ~${totals.totalEstimatedRegistrations} est. regs (goal: ${totals.registrationGoal})`
      );
    }
    if (campaign.assets.length > 0) {
      lines.push(`Drafts: ${approvedCount}/${campaign.assets.length} approved`);
      if (failingAssets.length > 0) {
        lines.push(
          `Compliance issues: ${failingAssets.map((a) => `${a.label} (${a.checks.issues.length})`).join(', ')}`
        );
      } else {
        lines.push('Compliance: All assets passing checks.');
      }
    }
    if (campaign.launch) {
      lines.push(`Launched: ${campaign.launch.referenceId} (${campaign.launch.channels.length} channels live).`);
    }
    return lines.join('\n');
  };

  return (
    <div>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark">CU</div>
            <div>
              <div className="brand-title">EDMO 360 Campaign Planner</div>
              <div className="brand-subtitle">Connected University · Agentic Admissions</div>
            </div>
          </div>

          <div className="topbar-actions">
            <div className="role-switcher" role="group" aria-label="Switch user role">
              <button
                type="button"
                className={`role-btn ${user?.role === 'marketing' ? 'active' : ''}`}
                onClick={() => handleRoleSwitch('marketing')}
                disabled={busy}
              >
                Marketing
              </button>
              <button
                type="button"
                className={`role-btn ${user?.role === 'admissions' ? 'active' : ''}`}
                onClick={() => handleRoleSwitch('admissions')}
                disabled={busy}
              >
                Admissions
              </button>
            </div>

            {!forbidden && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowChat(true)}
                >
                  <Bot size={14} />
                  Agent Chat
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowAudit(true)}
                >
                  <History size={14} />
                  Audit ({auditLog.length})
                </button>
              </>
            )}
          </div>
        </div>

        {!forbidden && (
          <nav className="stepper-bar" aria-label="Campaign workflow steps">
            <div className="stepper-inner">
              <StepTab
                label="Brief"
                num={1}
                active={activeTab === 'brief'}
                completed={hasPlan}
                onClick={() => setActiveTab('brief')}
              />
              <StepTab
                label="Recommendations"
                num={2}
                active={activeTab === 'plan'}
                completed={Boolean(campaign?.planApprovedAt)}
                disabled={!hasPlan}
                onClick={() => setActiveTab('plan')}
              />
              <StepTab
                label="Drafts & Checks"
                num={3}
                active={activeTab === 'drafts'}
                completed={allApproved}
                disabled={!hasDrafts}
                onClick={() => setActiveTab('drafts')}
              />
              <StepTab
                label="Launch"
                num={4}
                active={activeTab === 'launch'}
                completed={Boolean(campaign?.launch)}
                disabled={!hasDrafts}
                onClick={() => setActiveTab('launch')}
              />

              {user && (
                <div className="step-meta">
                  <span>{user.email}</span>
                </div>
              )}
            </div>
          </nav>
        )}
      </header>

      <main className="main-shell">
        {loading ? (
          <div className="card card-body" style={{ textAlign: 'center', color: 'var(--ink-secondary)' }}>
            Loading EDMO 360 Campaign Planner…
          </div>
        ) : forbidden ? (
          <ForbiddenView
            email={user?.email ?? 'david.ortiz@connected.example.edu'}
            onSwitchToMarketing={() => handleRoleSwitch('marketing')}
          />
        ) : (
          <>
            {error && (
              <div className="alert alert-error" style={{ marginBottom: 18 }}>
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ flex: 1 }}>{error}</div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setError(null)}
                >
                  Dismiss
                </button>
              </div>
            )}

            {activeTab === 'brief' && campaign && (
              <BriefStep
                initialBrief={campaign.brief}
                saving={busy}
                onSubmit={async (brief) => {
                  await handleBriefSubmit(brief);
                }}
              />
            )}

            {activeTab === 'plan' && campaign && campaign.brief && (
              <RecommendationsStep
                brief={campaign.brief}
                options={campaign.recommendations}
                planApprovedAt={campaign.planApprovedAt}
                busy={busy}
                onSavePlan={handleSavePlan}
                onApprovePlan={async () => {
                  await handleApprovePlan();
                }}
                onBack={() => setActiveTab('brief')}
              />
            )}

            {activeTab === 'drafts' && campaign && (
              <DraftsStep
                assets={campaign.assets}
                generatorProvider={campaign.generatorProvider}
                busy={busy}
                onEditAsset={handleEditAsset}
                onRegenerateAsset={handleRegenerateAsset}
                onApproveAsset={handleApproveAsset}
                onBack={() => setActiveTab('plan')}
                onProceedToLaunch={() => setActiveTab('launch')}
              />
            )}

            {activeTab === 'launch' && campaign && campaign.brief && totals && (
              <LaunchStep
                brief={campaign.brief}
                assets={campaign.assets}
                totals={totals}
                launch={campaign.launch}
                busy={busy}
                onLaunch={async () => {
                  await handleLaunch();
                }}
                onReset={handleReset}
                onBack={() => setActiveTab('drafts')}
              />
            )}
          </>
        )}
      </main>

      {showAudit && (
        <AuditDrawer entries={auditLog} onClose={() => setShowAudit(false)} />
      )}

      {showChat && (
        <AgentChatDrawer
          statusSummary={buildStatusSummary()}
          onClose={() => setShowChat(false)}
          onConfirmBrief={async (partial) => {
            return handleBriefSubmit({ ...DEFAULT_BRIEF, ...partial });
          }}
          onConfirmApprovePlan={handleApprovePlan}
          onConfirmLaunch={handleLaunch}
          onRunAgent={handleRunAgent}
        />
      )}
    </div>
  );
}

function StepTab({
  label,
  num,
  active,
  completed,
  disabled,
  onClick,
}: {
  label: string;
  num: number;
  active: boolean;
  completed: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`step-tab ${active ? 'active' : ''} ${completed && !active ? 'completed' : ''}`}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="step-num">
        {completed && !active ? <Check size={12} strokeWidth={3} /> : num}
      </span>
      <span>{label}</span>
    </button>
  );
}
