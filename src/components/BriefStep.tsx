'use client';

import { useState } from 'react';
import { DEFAULT_BRIEF, EVENT_TYPES, PROGRAM_SUGGESTIONS } from '@/lib/constants';
import { EventBrief, EventType } from '@/lib/types';
import { ArrowRight, Sparkles } from 'lucide-react';

interface BriefStepProps {
  initialBrief: EventBrief | null;
  saving: boolean;
  onSubmit: (brief: EventBrief) => Promise<void>;
}

export function BriefStep({ initialBrief, saving, onSubmit }: BriefStepProps) {
  const [form, setForm] = useState<EventBrief>(initialBrief ?? DEFAULT_BRIEF);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit(form);
  };

  return (
    <section>
      <div className="page-header">
        <div>
          <h1 className="page-title">Event Campaign Brief</h1>
          <p className="page-subtitle">
            Define the Connected University event, audience, registration goal, and paid media
            budget. EDMO 360 will propose 6 tailored channel options with projected registrations.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setForm(DEFAULT_BRIEF)}
        >
          <Sparkles size={14} />
          Load Sample Brief
        </button>
      </div>

      <form onSubmit={handleSubmit} className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Brief Details</h2>
            <p className="card-subtitle">All campaigns target fictional Connected University data only.</p>
          </div>
          <span className="badge badge-navy">Step 1 of 4</span>
        </div>

        <div className="card-body">
          <div className="form-grid">
            <div className="field">
              <label className="field-label" htmlFor="brief-event-type">
                Event Type
              </label>
              <select
                id="brief-event-type"
                className="select"
                value={form.eventType}
                onChange={(e) => setForm({ ...form, eventType: e.target.value as EventType })}
                required
              >
                {EVENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="brief-program">
                Academic Program
              </label>
              <input
                id="brief-program"
                className="input"
                list="program-suggestions"
                value={form.program}
                onChange={(e) => setForm({ ...form, program: e.target.value })}
                placeholder="e.g., Online MBA"
                required
              />
              <datalist id="program-suggestions">
                {PROGRAM_SUGGESTIONS.map((prog) => (
                  <option key={prog} value={prog} />
                ))}
              </datalist>
            </div>

            <div className="field full">
              <label className="field-label" htmlFor="brief-title">
                Event Title
              </label>
              <input
                id="brief-title"
                className="input"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Inside the Online MBA: Curriculum, Career Support & Live Q&A"
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="brief-datetime">
                Event Date &amp; Time
              </label>
              <input
                id="brief-datetime"
                type="datetime-local"
                className="input"
                value={form.dateTime}
                onChange={(e) => setForm({ ...form, dateTime: e.target.value })}
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="brief-goal">
                Registration Goal
                <span className="field-hint">Target attendees registered</span>
              </label>
              <input
                id="brief-goal"
                type="number"
                min={5}
                max={50000}
                className="input"
                value={form.registrationGoal}
                onChange={(e) =>
                  setForm({ ...form, registrationGoal: Number(e.target.value) })
                }
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="brief-budget">
                Paid Media Budget (USD)
                <span className="field-hint">Split across paid channels</span>
              </label>
              <input
                id="brief-budget"
                type="number"
                min={0}
                step={50}
                max={1000000}
                className="input"
                value={form.paidBudget}
                onChange={(e) => setForm({ ...form, paidBudget: Number(e.target.value) })}
                required
              />
            </div>

            <div className="field full">
              <label className="field-label" htmlFor="brief-audience">
                Target Audience
              </label>
              <textarea
                id="brief-audience"
                className="textarea"
                value={form.audience}
                onChange={(e) => setForm({ ...form, audience: e.target.value })}
                placeholder="Who should attend this event? Include experience level, geography, or motivations."
                required
              />
            </div>
          </div>

          <div className="action-bar">
            <span className="card-subtitle">
              Saving this brief generates 6 channel recommendations (paid + owned) using benchmark CPRs.
            </span>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Generating Recommendations…' : 'Generate Recommendations'}
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
