'use client';

import { useState } from 'react';
import { formatCurrency, formatEventDate } from '@/lib/constants';
import { CampaignAsset, EventBrief, LaunchRecord, PlanTotals } from '@/lib/types';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Rocket,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';

interface LaunchStepProps {
  brief: EventBrief;
  assets: CampaignAsset[];
  totals: PlanTotals;
  launch: LaunchRecord | null;
  busy: boolean;
  onLaunch: () => Promise<void>;
  onReset: () => Promise<void>;
  onBack: () => void;
}

export function LaunchStep({
  brief,
  assets,
  totals,
  launch,
  busy,
  onLaunch,
  onReset,
  onBack,
}: LaunchStepProps) {
  const [confirmed, setConfirmed] = useState(false);

  if (launch) {
    return (
      <section>
        <div className="page-header">
          <div>
            <span className="badge badge-success" style={{ marginBottom: 8 }}>
              <CheckCircle2 size={13} />
              Simulated Launch Live
            </span>
            <h1 className="page-title">Campaigns Are Live</h1>
            <p className="page-subtitle">
              Reference <span className="mono">{launch.referenceId}</span> · Launched by{' '}
              <strong>{launch.launchedBy}</strong> on {formatEventDate(launch.launchedAt)}.
            </p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onReset} disabled={busy}>
            <RotateCcw size={14} />
            Start New Campaign
          </button>
        </div>

        <div className="summary-strip">
          <div className="stat-tile">
            <div className="stat-label">Channels Live</div>
            <div className="stat-value">{launch.channels.length}</div>
            <div className="stat-note">Simulated publication</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Total Budget</div>
            <div className="stat-value">{formatCurrency(launch.totalBudget)}</div>
            <div className="stat-note">Approved spend plan</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Est. Registrations</div>
            <div className="stat-value">{launch.totalEstimatedRegistrations}</div>
            <div className="stat-note">Goal: {launch.registrationGoal}</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Assets Approved</div>
            <div className="stat-value">{assets.length}</div>
            <div className="stat-note">100% compliance passed</div>
          </div>
        </div>

        <div className="card" style={{ marginBottom: 20 }}>
          <div className="card-header">
            <h2 className="card-title">Published Event Destinations</h2>
          </div>
          <div className="card-body form-grid">
            <div>
              <div className="stat-label">Landing Page</div>
              <div className="mono" style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>{launch.landingPageUrl}</span>
                <ExternalLink size={13} />
              </div>
            </div>
            <div>
              <div className="stat-label">Registration Form</div>
              <div className="mono" style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>{launch.formUrl}</span>
                <ExternalLink size={13} />
              </div>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">What Went Live</h2>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Channel</th>
                  <th>Status</th>
                  <th>Budget</th>
                  <th>Est. Regs</th>
                  <th>Tracking Link (Simulated)</th>
                </tr>
              </thead>
              <tbody>
                {launch.channels.map((ch) => (
                  <tr key={ch.channelId}>
                    <td style={{ fontWeight: 600 }}>{ch.channelName}</td>
                    <td>
                      <span className="badge badge-success">Live</span>
                    </td>
                    <td style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {formatCurrency(ch.budget)}
                    </td>
                    <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                      {ch.estimatedRegistrations}
                    </td>
                    <td className="mono" style={{ color: 'var(--ink-secondary)' }}>
                      {ch.simulatedLiveUrl}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    );
  }

  const allApproved = assets.length > 0 && assets.every((a) => a.status === 'approved' && a.checks.passed);

  return (
    <section>
      <div className="page-header">
        <div>
          <h1 className="page-title">Confirm &amp; Launch Campaigns</h1>
          <p className="page-subtitle">
            Every asset has passed server-side compliance checks and human approval. Confirm below
            to execute a simulated launch for Connected University.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">{brief.title}</h2>
            <p className="card-subtitle">
              {brief.program} · {brief.eventType} · {formatEventDate(brief.dateTime)}
            </p>
          </div>
          <span className={`badge ${allApproved ? 'badge-success' : 'badge-error'}`}>
            <ShieldCheck size={13} />
            {allApproved ? 'Ready to Launch' : 'Gate Blocked'}
          </span>
        </div>

        <div className="card-body stack-md">
          <div className="summary-strip" style={{ marginBottom: 0 }}>
            <div className="stat-tile">
              <div className="stat-label">Approved Assets</div>
              <div className="stat-value">
                {assets.filter((a) => a.status === 'approved').length} / {assets.length}
              </div>
            </div>
            <div className="stat-tile">
              <div className="stat-label">Selected Channels</div>
              <div className="stat-value">{totals.selectedCount}</div>
            </div>
            <div className="stat-tile">
              <div className="stat-label">Total Budget</div>
              <div className="stat-value">{formatCurrency(totals.totalBudget)}</div>
            </div>
            <div className="stat-tile">
              <div className="stat-label">Projected Regs</div>
              <div className="stat-value">{totals.totalEstimatedRegistrations}</div>
            </div>
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              padding: '14px 16px',
              borderRadius: 10,
              background: '#faf9f6',
              border: '1px solid var(--border)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              style={{ marginTop: 2, width: 16, height: 16, accentColor: 'var(--navy)' }}
            />
            <span style={{ fontSize: 13.5, color: 'var(--ink)' }}>
              I confirm that I have reviewed the approved ad copy, landing page, and registration
              form (including email-consent collection), and I authorize this{' '}
              <strong>simulated launch</strong> for Connected University.
            </span>
          </label>

          <div className="action-bar" style={{ marginTop: 4 }}>
            <button type="button" className="btn btn-secondary" onClick={onBack} disabled={busy}>
              <ArrowLeft size={15} />
              Review Drafts
            </button>

            <button
              type="button"
              className="btn btn-success"
              onClick={onLaunch}
              disabled={!allApproved || !confirmed || busy}
            >
              <Rocket size={15} />
              {busy ? 'Launching Campaigns…' : 'Launch Campaigns (Simulated)'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
