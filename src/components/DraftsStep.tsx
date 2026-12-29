'use client';

import { useEffect, useState } from 'react';
import { checkAdCopy, checkLandingPage, checkRegistrationForm } from '@/lib/compliance';
import {
  AdCopyAsset,
  CampaignAsset,
  FormField,
  LandingPageAsset,
  RegistrationFormAsset,
} from '@/lib/types';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Globe,
  Megaphone,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

interface DraftsStepProps {
  assets: CampaignAsset[];
  generatorProvider: 'template' | 'llm';
  busy: boolean;
  onEditAsset: (assetId: string, content: unknown) => Promise<void>;
  onRegenerateAsset: (assetId: string) => Promise<void>;
  onApproveAsset: (assetId: string) => Promise<void>;
  onBack: () => void;
  onProceedToLaunch: () => void;
}

export function DraftsStep({
  assets,
  generatorProvider,
  busy,
  onEditAsset,
  onRegenerateAsset,
  onApproveAsset,
  onBack,
  onProceedToLaunch,
}: DraftsStepProps) {
  const [selectedId, setSelectedId] = useState<string>(assets[0]?.id ?? '');
  const selectedAsset = assets.find((a) => a.id === selectedId) ?? assets[0];

  useEffect(() => {
    if (!assets.some((a) => a.id === selectedId) && assets[0]) {
      setSelectedId(assets[0].id);
    }
  }, [assets, selectedId]);

  const approvedCount = assets.filter((a) => a.status === 'approved').length;
  const allApproved = assets.length > 0 && approvedCount === assets.length;

  return (
    <section>
      <div className="page-header">
        <div>
          <h1 className="page-title">Review Draft Assets</h1>
          <p className="page-subtitle">
            Edit, regenerate, or approve each channel&apos;s ad copy, landing page, and registration
            form. Compliance checks are enforced on both the client and server before approval.
          </p>
        </div>
        <div className="row">
          <span className="badge badge-neutral">
            Provider: {generatorProvider === 'llm' ? 'LLM (env)' : 'Template (offline)'}
          </span>
          <span className={`badge ${allApproved ? 'badge-success' : 'badge-navy'}`}>
            {approvedCount} / {assets.length} Approved
          </span>
        </div>
      </div>

      <div className="drafts-grid">
        <aside className="card">
          <div className="card-header">
            <h2 className="card-title">Assets ({assets.length})</h2>
          </div>
          <div className="asset-list">
            {assets.map((asset) => {
              const Icon =
                asset.kind === 'ad_copy'
                  ? Megaphone
                  : asset.kind === 'landing_page'
                  ? Globe
                  : FileText;
              const isActive = selectedAsset?.id === asset.id;
              return (
                <button
                  key={asset.id}
                  type="button"
                  className={`asset-item ${isActive ? 'active' : ''}`}
                  onClick={() => setSelectedId(asset.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <Icon size={15} color={isActive ? 'var(--navy)' : 'var(--ink-secondary)'} />
                    <div style={{ minWidth: 0 }}>
                      <div className="asset-item-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {asset.label}
                      </div>
                      <div className="asset-item-sub">v{asset.version}</div>
                    </div>
                  </div>
                  {!asset.checks.passed ? (
                    <span className="badge badge-error">Blocked</span>
                  ) : asset.status === 'approved' ? (
                    <span className="badge badge-success">Approved</span>
                  ) : (
                    <span className="badge badge-warning">Draft</span>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {selectedAsset && (
          <AssetEditorPanel
            key={`${selectedAsset.id}-${selectedAsset.version}-${selectedAsset.updatedAt}`}
            asset={selectedAsset}
            busy={busy}
            onEdit={onEditAsset}
            onRegenerate={onRegenerateAsset}
            onApprove={onApproveAsset}
          />
        )}
      </div>

      <div className="action-bar">
        <button type="button" className="btn btn-secondary" onClick={onBack} disabled={busy}>
          <ArrowLeft size={15} />
          Back to Plan
        </button>

        <button
          type="button"
          className="btn btn-primary"
          onClick={onProceedToLaunch}
          disabled={!allApproved || busy}
          title={!allApproved ? 'Approve every asset before launching' : undefined}
        >
          {allApproved
            ? 'Continue to Launch Confirmation'
            : `Approve All Assets (${approvedCount}/${assets.length})`}
          <ArrowRight size={15} />
        </button>
      </div>
    </section>
  );
}

function AssetEditorPanel({
  asset,
  busy,
  onEdit,
  onRegenerate,
  onApprove,
}: {
  asset: CampaignAsset;
  busy: boolean;
  onEdit: (assetId: string, content: unknown) => Promise<void>;
  onRegenerate: (assetId: string) => Promise<void>;
  onApprove: (assetId: string) => Promise<void>;
}) {
  const [content, setContent] = useState<unknown>(asset.content);
  const [dirty, setDirty] = useState(false);

  const liveChecks =
    asset.kind === 'ad_copy'
      ? checkAdCopy(
          content as AdCopyAsset['content'],
          asset.headlineLimit,
          asset.descriptionLimit
        )
      : asset.kind === 'landing_page'
      ? checkLandingPage(content as LandingPageAsset['content'])
      : checkRegistrationForm(content as RegistrationFormAsset['content']);

  const handleSave = async () => {
    await onEdit(asset.id, content);
    setDirty(false);
  };

  const handleApprove = async () => {
    if (dirty) {
      await onEdit(asset.id, content);
      setDirty(false);
    }
    await onApprove(asset.id);
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">{asset.label}</h2>
          <p className="card-subtitle">
            Version {asset.version} · Generated via {asset.providerUsed}
            {asset.approvedBy ? ` · Approved by ${asset.approvedBy}` : ''}
          </p>
        </div>
        <div className="row">
          {asset.status === 'approved' && !dirty ? (
            <span className="badge badge-success">
              <CheckCircle2 size={13} />
              Approved
            </span>
          ) : (
            <span className="badge badge-neutral">Draft</span>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onRegenerate(asset.id)}
            disabled={busy}
          >
            <RefreshCw size={13} />
            Regenerate
          </button>
        </div>
      </div>

      <div className="card-body stack-md">
        {/* Compliance Status */}
        {liveChecks.passed ? (
          <div className="alert alert-success">
            <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>Compliance checks passed.</strong> Ready for approval.
            </div>
          </div>
        ) : (
          <div className="alert alert-error">
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div className="stack-sm" style={{ gap: 4 }}>
              <strong>Approval blocked — fix {liveChecks.issues.length} issue(s):</strong>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {liveChecks.issues.map((issue, idx) => (
                  <li key={`${issue.code}-${idx}`}>{issue.message}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Editors by asset kind */}
        {asset.kind === 'ad_copy' && (
          <AdCopyEditor
            asset={asset}
            value={content as AdCopyAsset['content']}
            onChange={(next) => {
              setContent(next);
              setDirty(true);
            }}
          />
        )}

        {asset.kind === 'landing_page' && (
          <LandingPageEditor
            value={content as LandingPageAsset['content']}
            onChange={(next) => {
              setContent(next);
              setDirty(true);
            }}
          />
        )}

        {asset.kind === 'registration_form' && (
          <RegistrationFormEditor
            value={content as RegistrationFormAsset['content']}
            onChange={(next) => {
              setContent(next);
              setDirty(true);
            }}
          />
        )}

        <div
          className="action-bar"
          style={{ paddingTop: 14, borderTop: '1px solid var(--border)', marginTop: 6 }}
        >
          <span className="card-subtitle">
            {dirty
              ? 'Unsaved edits — saving resets approval status.'
              : 'All changes persist immediately to the server store.'}
          </span>
          <div className="row">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleSave}
              disabled={busy || !dirty}
            >
              <Save size={14} />
              Save Edit
            </button>
            <button
              type="button"
              className="btn btn-success"
              onClick={handleApprove}
              disabled={busy || (asset.status === 'approved' && !dirty)}
              title={
                !liveChecks.passed
                  ? 'Server will block approval until compliance issues are resolved.'
                  : undefined
              }
            >
              <CheckCircle2 size={14} />
              {asset.status === 'approved' && !dirty ? 'Approved' : 'Approve Asset'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AdCopyEditor({
  asset,
  value,
  onChange,
}: {
  asset: AdCopyAsset;
  value: AdCopyAsset['content'];
  onChange: (next: AdCopyAsset['content']) => void;
}) {
  const headlineOver = value.headline.length > asset.headlineLimit;
  const descOver = value.description.length > asset.descriptionLimit;

  return (
    <div className="stack-md">
      <div className="field">
        <label className="field-label" htmlFor="ad-headline">
          Headline
          <span className={`char-counter ${headlineOver ? 'over' : ''}`}>
            {value.headline.length} / {asset.headlineLimit} chars
          </span>
        </label>
        <input
          id="ad-headline"
          className={`input ${headlineOver ? 'invalid' : ''}`}
          value={value.headline}
          onChange={(e) => onChange({ ...value, headline: e.target.value })}
        />
      </div>

      <div className="field">
        <label className="field-label" htmlFor="ad-description">
          Description
          <span className={`char-counter ${descOver ? 'over' : ''}`}>
            {value.description.length} / {asset.descriptionLimit} chars
          </span>
        </label>
        <textarea
          id="ad-description"
          className={`textarea ${descOver ? 'invalid' : ''}`}
          value={value.description}
          onChange={(e) => onChange({ ...value, description: e.target.value })}
        />
      </div>

      <div className="form-grid">
        <div className="field">
          <label className="field-label" htmlFor="ad-cta">
            Call to Action
          </label>
          <input
            id="ad-cta"
            className="input"
            value={value.cta}
            onChange={(e) => onChange({ ...value, cta: e.target.value })}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="ad-url">
            Display URL
          </label>
          <input
            id="ad-url"
            className="input"
            value={value.displayUrl}
            onChange={(e) => onChange({ ...value, displayUrl: e.target.value })}
          />
        </div>
      </div>

      <div className="preview-shell">
        <div className="preview-label">
          <span>Live {asset.channelName} Preview</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ fontSize: 11.5, padding: '2px 8px' }}
            onClick={() =>
              onChange({
                ...value,
                headline:
                  asset.channelId === 'google_search'
                    ? 'Guaranteed Admission to Our Online MBA Program Today'
                    : `Guaranteed Admission — ${value.headline}`,
              })
            }
            title="Insert sample non-compliant text to test the server 422 gate"
          >
            Test Violation
          </button>
        </div>

        {asset.channelId === 'google_search' ? (
          <div className="serp-card">
            <div className="serp-meta">
              <span className="serp-sponsored">Sponsored</span>
              <span>·</span>
              <span>https://{value.displayUrl || 'connected.example.edu/events'}</span>
            </div>
            <div className="serp-headline">{value.headline || 'Headline preview'}</div>
            <div className="serp-desc">{value.description || 'Description preview'}</div>
          </div>
        ) : asset.channelId === 'email' ? (
          <div className="email-card">
            <div className="email-header">
              <div>
                <strong>From:</strong> Connected University &lt;events@connected.example.edu&gt;
              </div>
              <div>
                <strong>Subject:</strong> {value.headline || 'Subject line preview'}
              </div>
            </div>
            <div className="email-body">
              <p style={{ marginBottom: 12 }}>{value.description || 'Email preview text'}</p>
              <span className="badge badge-navy">{value.cta || 'RSVP Today'}</span>
            </div>
          </div>
        ) : (
          <div className="social-card">
            <div className="social-header">
              <div className="social-avatar">CU</div>
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink)' }}>
                  Connected University
                </div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                  {asset.channelId === 'organic' ? 'Organic post' : 'Sponsored'} ·{' '}
                  {value.displayUrl || 'connected.example.edu/events'}
                </div>
              </div>
            </div>
            <div className="social-body">{value.description || 'Post copy preview'}</div>
            <div className="social-footer">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>
                  {value.headline || 'Headline preview'}
                </div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                  {value.displayUrl || 'connected.example.edu/events'}
                </div>
              </div>
              <span className="badge badge-navy" style={{ flexShrink: 0 }}>
                {value.cta || 'Register'}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function LandingPageEditor({
  value,
  onChange,
}: {
  value: LandingPageAsset['content'];
  onChange: (next: LandingPageAsset['content']) => void;
}) {
  return (
    <div className="stack-md">
      <div className="field">
        <label className="field-label" htmlFor="lp-headline">
          Page Headline
        </label>
        <input
          id="lp-headline"
          className="input"
          value={value.headline}
          onChange={(e) => onChange({ ...value, headline: e.target.value })}
        />
      </div>

      <div className="field">
        <label className="field-label" htmlFor="lp-subheadline">
          Subheadline
        </label>
        <input
          id="lp-subheadline"
          className="input"
          value={value.subheadline}
          onChange={(e) => onChange({ ...value, subheadline: e.target.value })}
        />
      </div>

      <div className="field">
        <label className="field-label" htmlFor="lp-body">
          Body Copy
        </label>
        <textarea
          id="lp-body"
          className="textarea"
          style={{ minHeight: 110 }}
          value={value.body}
          onChange={(e) => onChange({ ...value, body: e.target.value })}
        />
      </div>

      <div className="field">
        <label className="field-label">Key Highlights</label>
        <div className="stack-sm">
          {value.highlights.map((item, idx) => (
            <div key={idx} style={{ display: 'flex', gap: 8 }}>
              <input
                className="input"
                value={item}
                onChange={(e) => {
                  const next = [...value.highlights];
                  next[idx] = e.target.value;
                  onChange({ ...value, highlights: next });
                }}
              />
              {value.highlights.length > 1 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() =>
                    onChange({
                      ...value,
                      highlights: value.highlights.filter((_, i) => i !== idx),
                    })
                  }
                  aria-label="Remove highlight"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="form-grid">
        <div className="field">
          <label className="field-label" htmlFor="lp-cta">
            Primary CTA Button
          </label>
          <input
            id="lp-cta"
            className="input"
            value={value.ctaText}
            onChange={(e) => onChange({ ...value, ctaText: e.target.value })}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="lp-email">
            Contact Email
          </label>
          <input
            id="lp-email"
            type="email"
            className="input"
            value={value.contactEmail}
            onChange={(e) => onChange({ ...value, contactEmail: e.target.value })}
          />
        </div>
      </div>
    </div>
  );
}

function RegistrationFormEditor({
  value,
  onChange,
}: {
  value: RegistrationFormAsset['content'];
  onChange: (next: RegistrationFormAsset['content']) => void;
}) {
  const hasConsent = value.fields.some(
    (f) => f.type === 'checkbox' && f.purpose === 'email_consent'
  );

  const addConsentField = () => {
    const consentField: FormField = {
      id: 'fld_email_consent',
      label:
        'I consent to receive event reminders and admissions emails from Connected University. I can unsubscribe at any time.',
      type: 'checkbox',
      required: true,
      purpose: 'email_consent',
    };
    onChange({ ...value, fields: [...value.fields, consentField] });
  };

  return (
    <div className="stack-md">
      <div className="form-grid">
        <div className="field">
          <label className="field-label" htmlFor="form-title">
            Form Title
          </label>
          <input
            id="form-title"
            className="input"
            value={value.title}
            onChange={(e) => onChange({ ...value, title: e.target.value })}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="form-submit">
            Submit Button Label
          </label>
          <input
            id="form-submit"
            className="input"
            value={value.submitLabel}
            onChange={(e) => onChange({ ...value, submitLabel: e.target.value })}
          />
        </div>
      </div>

      <div className="field">
        <label className="field-label" htmlFor="form-desc">
          Description
        </label>
        <input
          id="form-desc"
          className="input"
          value={value.description}
          onChange={(e) => onChange({ ...value, description: e.target.value })}
        />
      </div>

      <div className="field">
        <div className="field-label">
          <span>Form Fields ({value.fields.length})</span>
          {!hasConsent && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={addConsentField}
            >
              <Plus size={13} />
              Restore Email-Consent Field
            </button>
          )}
        </div>
        <div className="stack-sm">
          {value.fields.map((field) => (
            <div
              key={field.id}
              className={`form-field-row ${field.purpose === 'email_consent' ? 'consent' : ''}`}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>
                  {field.label}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)', marginTop: 2 }}>
                  Type: <span className="mono">{field.type}</span> ·{' '}
                  {field.required ? 'Required' : 'Optional'}
                  {field.purpose === 'email_consent' ? ' · Email consent (required for launch)' : ''}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-danger-ghost btn-sm"
                onClick={() =>
                  onChange({
                    ...value,
                    fields: value.fields.filter((f) => f.id !== field.id),
                  })
                }
                aria-label={`Remove field ${field.label}`}
              >
                <Trash2 size={13} />
                Remove
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
