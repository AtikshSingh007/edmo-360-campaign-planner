'use client';

import { useState } from 'react';
import { formatEventDate } from '@/lib/constants';
import { parseAgentCommand, ParsedAgentIntent } from '@/lib/agent-parser';
import { AuditLogEntry, EventBrief } from '@/lib/types';
import { Bot, CheckCircle2, Download, Send, ShieldAlert, X } from 'lucide-react';

type AuditFilter = 'all' | 'approvals' | 'edits' | 'launches' | 'denied';

function matchesAuditFilter(entry: AuditLogEntry, filter: AuditFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'approvals') {
    return entry.action === 'plan_approved' || entry.action === 'asset_approved';
  }
  if (filter === 'edits') {
    return entry.action === 'asset_edited' || entry.action === 'asset_regenerated' || entry.action === 'plan_updated';
  }
  if (filter === 'launches') {
    return entry.action === 'campaign_launched';
  }
  return entry.action === 'access_denied';
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

export function AuditDrawer({
  entries,
  onClose,
}: {
  entries: AuditLogEntry[];
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<AuditFilter>('all');
  const filteredEntries = entries.filter((entry) => matchesAuditFilter(entry, filter));

  const handleExportCsv = () => {
    const header = ['timestamp', 'action', 'target', 'userName', 'userEmail', 'role', 'details'];
    const rows = filteredEntries.map((e) =>
      [e.timestamp, e.action, e.target, e.userName, e.userEmail, e.role, e.details]
        .map(escapeCsvCell)
        .join(',')
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `edmo-360-audit-log-${filter}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const filterTabs: Array<{ id: AuditFilter; label: string }> = [
    { id: 'all', label: `All (${entries.length})` },
    { id: 'approvals', label: 'Approvals' },
    { id: 'edits', label: 'Edits' },
    { id: 'launches', label: 'Launches' },
    { id: 'denied', label: 'Denied' },
  ];

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <h2 className="card-title">Audit Log</h2>
            <p className="card-subtitle">
              Every brief save, edit, approval, launch, and blocked access attempt.
            </p>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleExportCsv}
              disabled={filteredEntries.length === 0}
              title="Download visible audit entries as CSV"
            >
              <Download size={13} />
              CSV
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close audit log">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="drawer-body">
          <div className="filter-pills" role="tablist" aria-label="Filter audit events">
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                className={`filter-pill ${filter === tab.id ? 'active' : ''}`}
                onClick={() => setFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {filteredEntries.length === 0 ? (
            <p className="card-subtitle" style={{ padding: '20px 0' }}>
              {entries.length === 0
                ? 'No audit events recorded yet. Actions you take in the planner will appear here.'
                : 'No audit events match this filter.'}
            </p>
          ) : (
            filteredEntries.map((entry) => (
              <div key={entry.id} className="audit-entry">
                <div className="audit-entry-top">
                  <span
                    className={`badge ${
                      entry.action === 'access_denied'
                        ? 'badge-error'
                        : entry.action === 'campaign_launched' || entry.action === 'asset_approved' || entry.action === 'plan_approved'
                        ? 'badge-success'
                        : 'badge-navy'
                    }`}
                  >
                    {entry.action.replace(/_/g, ' ')}
                  </span>
                  <span className="audit-entry-meta" style={{ marginTop: 0 }}>
                    {formatEventDate(entry.timestamp)}
                  </span>
                </div>
                <div className="audit-entry-detail">{entry.details}</div>
                <div className="audit-entry-meta">
                  {entry.userName} ({entry.role}) · {entry.userEmail}
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}

interface AgentStepView {
  id: string;
  tool: string;
  title: string;
  status: 'done' | 'paused' | 'blocked' | 'skipped';
  detail: string;
}

interface AgentRunView {
  runId: string;
  status: 'awaiting_review' | 'awaiting_launch_confirmation' | 'launched' | 'blocked';
  summary: string;
  steps: AgentStepView[];
  providerUsed: 'template' | 'llm';
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  pendingIntent?: ParsedAgentIntent;
  agentRun?: AgentRunView;
  confirmed?: boolean;
  errorText?: string;
  source?: 'llm' | 'local';
}

export function AgentChatDrawer({
  statusSummary,
  onClose,
  onConfirmBrief,
  onConfirmApprovePlan,
  onConfirmLaunch,
  onRunAgent,
}: {
  statusSummary: string;
  onClose: () => void;
  onConfirmBrief: (brief: Partial<EventBrief>) => Promise<string | null>;
  onConfirmApprovePlan: () => Promise<string | null>;
  onConfirmLaunch: () => Promise<string | null>;
  onRunAgent: (options: {
    prompt?: string;
    mode?: 'plan_and_draft' | 'launch';
    confirmLaunch?: boolean;
  }) => Promise<{ run?: AgentRunView; error?: string }>;
}) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: 'Tell me what event to plan — for example: "Plan a webinar for the Online MBA on Jan 14 with $4,000". Use Send for single-step chat, or Run Agent to autonomously build, optimize, draft, and compliance-check the entire campaign (always pausing before launch).',
    },
  ]);

  const handleRunFullCampaign = async (promptOverride?: string) => {
    const promptText = (promptOverride ?? input).trim();
    if (thinking || busy) return;
    if (!promptOverride && input.trim()) {
      setInput('');
    }
    const label = promptText || 'Run full campaign agent on current/default brief';
    setMessages((prev) => [...prev, { id: `u_${Date.now()}`, sender: 'user', text: `▶ Run Agent: ${label}` }]);
    setBusy(true);
    try {
      const { run, error } = await onRunAgent({
        prompt: promptText || undefined,
        mode: 'plan_and_draft',
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now() + 1}`,
          sender: 'assistant',
          text: run?.summary ?? error ?? 'Agent run finished.',
          agentRun: run,
          source: run?.providerUsed === 'llm' ? 'llm' : 'local',
          errorText: error,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmAgentLaunch = async (msgId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const { run, error } = await onRunAgent({
        mode: 'launch',
        confirmLaunch: true,
      });
      if (error) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, errorText: error } : m))
        );
      } else {
        setMessages((prev) => [
          ...prev.map((m) => (m.id === msgId ? { ...m, confirmed: true, errorText: undefined } : m)),
          {
            id: `a_${Date.now() + 2}`,
            sender: 'assistant',
            text: run?.summary ?? 'Campaign launched.',
            agentRun: run,
            source: 'local',
          },
        ]);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || thinking) return;
    const text = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { id: `u_${Date.now()}`, sender: 'user', text }]);
    setThinking(true);

    let intent: ParsedAgentIntent;
    let source: 'llm' | 'local' = 'local';

    try {
      const res = await fetch('/api/agent/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          intent: ParsedAgentIntent;
          source?: 'llm' | 'local';
        };
        intent = data.intent;
        source = data.source === 'llm' ? 'llm' : 'local';
      } else {
        intent = parseAgentCommand(text);
      }
    } catch {
      intent = parseAgentCommand(text);
    } finally {
      setThinking(false);
    }

    setMessages((prev) => [
      ...prev,
      {
        id: `a_${Date.now() + 1}`,
        sender: 'assistant',
        text: intent.type === 'status' ? statusSummary : intent.summary,
        pendingIntent: intent.type === 'unknown' || intent.type === 'status' ? undefined : intent,
        source,
      },
    ]);
  };

  const handleConfirm = async (msgId: string, intent: ParsedAgentIntent) => {
    setBusy(true);
    try {
      let err: string | null = null;
      if (intent.type === 'plan_brief' && intent.brief) {
        err = await onConfirmBrief(intent.brief);
      } else if (intent.type === 'approve_plan') {
        err = await onConfirmApprovePlan();
      } else if (intent.type === 'launch') {
        err = await onConfirmLaunch();
      }
      if (err) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, errorText: err } : m))
        );
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, confirmed: true, errorText: undefined } : m))
        );
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Action failed unexpectedly.';
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, errorText: message } : m))
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Bot size={18} color="var(--navy)" />
            <div>
              <h2 className="card-title">Agent Assistant</h2>
              <p className="card-subtitle">Autonomous runner + human launch gate</p>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close agent chat">
            <X size={16} />
          </button>
        </div>

        <div className="drawer-body">
          <div className="chat-stack">
            {messages.map((msg) => (
              <div key={msg.id} className={`chat-bubble ${msg.sender}`}>
                <div style={{ whiteSpace: 'pre-line' }}>{msg.text}</div>

                {msg.agentRun && msg.agentRun.steps.length > 0 && (
                  <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {msg.agentRun.steps.map((step) => {
                      const badgeClass =
                        step.status === 'done'
                          ? 'badge-success'
                          : step.status === 'paused'
                          ? 'badge-warning'
                          : step.status === 'blocked'
                          ? 'badge-error'
                          : 'badge-neutral';
                      return (
                        <div
                          key={step.id}
                          style={{
                            border: '1px solid var(--border)',
                            borderRadius: 6,
                            padding: '6px 8px',
                            background: 'var(--surface)',
                            fontSize: 11.5,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <strong style={{ color: 'var(--ink)' }}>{step.title}</strong>
                            <span className={`badge ${badgeClass}`} style={{ fontSize: 10, padding: '1px 6px' }}>
                              {step.status}
                            </span>
                          </div>
                          <div style={{ color: 'var(--ink-secondary)', marginTop: 2 }}>{step.detail}</div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {msg.source && (
                  <div style={{ marginTop: 6, fontSize: 10.5, color: 'var(--ink-muted)' }}>
                    {msg.agentRun ? `Run ${msg.agentRun.runId} · ` : ''}
                    {msg.source === 'llm' ? 'LLM (online)' : 'offline engine (zero keys)'}
                  </div>
                )}

                {msg.agentRun?.status === 'awaiting_launch_confirmation' && !msg.confirmed && (
                  <div style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-success btn-sm"
                      disabled={busy}
                      onClick={() => handleConfirmAgentLaunch(msg.id)}
                    >
                      <CheckCircle2 size={13} />
                      Confirm &amp; Launch Campaigns
                    </button>
                  </div>
                )}

                {msg.pendingIntent && !msg.confirmed && (
                  <div style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => handleConfirm(msg.id, msg.pendingIntent!)}
                    >
                      <CheckCircle2 size={13} />
                      Confirm &amp; Execute
                    </button>
                  </div>
                )}
                {msg.errorText && (
                  <div style={{ marginTop: 8, fontSize: 12, color: 'var(--crimson)', fontWeight: 600 }}>
                    Blocked: {msg.errorText}
                  </div>
                )}
                {msg.confirmed && (
                  <div style={{ marginTop: 8, fontSize: 12, color: 'var(--emerald)', fontWeight: 600 }}>
                    Confirmed and executed.
                  </div>
                )}
              </div>
            ))}
            {(thinking || busy) && (
              <div className="chat-bubble assistant" style={{ color: 'var(--ink-muted)' }}>
                {busy ? 'Running campaign agent workflow…' : 'Parsing your request…'}
              </div>
            )}
          </div>
        </div>

        <form onSubmit={handleSend} className="drawer-footer">
          <div className="chip-row" aria-label="Quick prompts">
            {[
              { label: 'Plan MBA webinar', value: 'Plan a webinar for the Online MBA on Jan 14 with $4,000' },
              { label: 'Data Science $5k', value: 'Plan a webinar for MS in Data Science on Feb 10 with $5,000' },
              { label: 'Status', value: 'Status' },
              { label: 'Launch', value: 'Launch' },
            ].map((chip) => (
              <button
                key={chip.label}
                type="button"
                className="prompt-chip"
                onClick={() => setInput(chip.value)}
                disabled={thinking || busy}
              >
                {chip.label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Plan a webinar for Online MBA on Jan 14 with $4,000'
              disabled={thinking || busy}
            />
            <button type="submit" className="btn btn-secondary btn-sm" disabled={thinking || busy} title="Parse single command">
              <Send size={14} />
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={thinking || busy}
              onClick={() => handleRunFullCampaign()}
              title="Autonomously run Brief → Optimize → Drafts → Checks"
            >
              Run Agent
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}

export function ForbiddenView({
  email,
  onSwitchToMarketing,
}: {
  email: string;
  onSwitchToMarketing: () => void;
}) {
  const [apiCheckResult, setApiCheckResult] = useState<string | null>(null);

  const testApiBlock = async () => {
    const res = await fetch('/api/campaign');
    const data = await res.json();
    setApiCheckResult(`HTTP ${res.status} — ${data.error}`);
  };

  return (
    <div className="card forbidden-shell">
      <div className="forbidden-icon">
        <ShieldAlert size={26} />
      </div>
      <h1 className="page-title" style={{ fontSize: 24 }}>
        Access Restricted (403)
      </h1>
      <p className="page-subtitle" style={{ margin: '10px auto 22px' }}>
        Signed in as <strong>{email}</strong> (Admissions Advisor). Per Connected University
        governance policy, Admissions advisors cannot access the EDMO 360 Campaign Planner through
        the UI or API.
      </p>

      <div className="row" style={{ justifyContent: 'center' }}>
        <button type="button" className="btn btn-primary" onClick={onSwitchToMarketing}>
          Switch to Marketing User
        </button>
        <button type="button" className="btn btn-secondary" onClick={testApiBlock}>
          Verify API returns 403
        </button>
      </div>

      {apiCheckResult && (
        <div className="alert alert-error" style={{ marginTop: 18, textAlign: 'left' }}>
          <div className="mono">{apiCheckResult}</div>
        </div>
      )}
    </div>
  );
}
