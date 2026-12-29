'use client';

import { useState } from 'react';
import { formatEventDate } from '@/lib/constants';
import { parseAgentCommand, ParsedAgentIntent } from '@/lib/agent-parser';
import { AuditLogEntry, EventBrief } from '@/lib/types';
import { Bot, CheckCircle2, Send, ShieldAlert, X } from 'lucide-react';

export function AuditDrawer({
  entries,
  onClose,
}: {
  entries: AuditLogEntry[];
  onClose: () => void;
}) {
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
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close audit log">
            <X size={16} />
          </button>
        </div>

        <div className="drawer-body">
          {entries.length === 0 ? (
            <p className="card-subtitle" style={{ padding: '20px 0' }}>
              No audit events recorded yet. Actions you take in the planner will appear here.
            </p>
          ) : (
            entries.map((entry) => (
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

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  pendingIntent?: ParsedAgentIntent;
  confirmed?: boolean;
  errorText?: string;
}

export function AgentChatDrawer({
  statusSummary,
  onClose,
  onConfirmBrief,
  onConfirmApprovePlan,
  onConfirmLaunch,
}: {
  statusSummary: string;
  onClose: () => void;
  onConfirmBrief: (brief: Partial<EventBrief>) => Promise<string | null>;
  onConfirmApprovePlan: () => Promise<string | null>;
  onConfirmLaunch: () => Promise<string | null>;
}) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: 'Tell me what event to plan in plain language — for example: "Plan a webinar for the Online MBA on Jan 14 with $4,000". I will always ask for your confirmation before approving or launching.',
    },
  ]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    const text = input.trim();
    const intent = parseAgentCommand(text);

    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, sender: 'user', text },
      {
        id: `a_${Date.now() + 1}`,
        sender: 'assistant',
        text: intent.type === 'status' ? statusSummary : intent.summary,
        pendingIntent: intent.type === 'unknown' || intent.type === 'status' ? undefined : intent,
      },
    ]);
    setInput('');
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
              <p className="card-subtitle">Human-in-the-loop chat commands</p>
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
          </div>
        </div>

        <form onSubmit={handleSend} className="drawer-footer">
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Plan a webinar for Online MBA on Jan 14 with $4,000'
            />
            <button type="submit" className="btn btn-primary btn-sm">
              <Send size={14} />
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
