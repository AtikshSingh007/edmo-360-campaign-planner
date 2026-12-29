import { checkAdCopy, checkLandingPage, checkRegistrationForm } from './compliance';
import { CHANNEL_SPECS, INSTITUTION, formatShortDate } from './constants';
import {
  AdCopyAsset,
  AdCopyContent,
  CampaignAsset,
  CampaignOption,
  ChannelId,
  EventBrief,
  LandingPageAsset,
  LandingPageContent,
  RegistrationFormAsset,
  RegistrationFormContent,
} from './types';

export interface TextGenerator {
  readonly providerName: 'template' | 'llm';
  readonly lastProviderUsed: 'template' | 'llm';
  generateAdCopy(
    brief: EventBrief,
    channel: CampaignOption,
    variant?: number
  ): Promise<AdCopyContent>;
  generateLandingPage(brief: EventBrief, variant?: number): Promise<LandingPageContent>;
  generateRegistrationForm(
    brief: EventBrief,
    variant?: number
  ): Promise<RegistrationFormContent>;
}

function truncateToLimit(text: string, limit: number): string {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (cleaned.length <= limit) return cleaned;
  const slice = cleaned.slice(0, Math.max(0, limit - 1));
  const lastSpace = slice.lastIndexOf(' ');
  const base = lastSpace > limit * 0.6 ? slice.slice(0, lastSpace) : slice;
  return base.replace(/[,;:\-–—]+$/, '').trim();
}

/**
 * Default offline implementation. Always deterministic, fast, and compliant.
 */
export class TemplateTextGenerator implements TextGenerator {
  readonly providerName = 'template' as const;
  readonly lastProviderUsed = 'template' as const;

  async generateAdCopy(
    brief: EventBrief,
    channel: CampaignOption,
    variant = 0
  ): Promise<AdCopyContent> {
    const spec = CHANNEL_SPECS[channel.channelId];
    const shortDate = formatShortDate(brief.dateTime);
    const shortProgram = brief.program.replace(/^Master of\s+/i, 'M.').replace(/^Bachelor of\s+/i, 'B.');

    const byChannel: Record<ChannelId, AdCopyContent[]> = {
      google_search: [
        {
          headline: truncateToLimit(`${shortProgram} ${brief.eventType}`, spec.headlineLimit),
          description: truncateToLimit(
            `Join Connected University on ${shortDate}. Meet faculty, explore curriculum, and ask questions.`,
            spec.descriptionLimit
          ),
          cta: 'Reserve Seat',
          displayUrl: `${INSTITUTION.domain}/events`,
        },
        {
          headline: truncateToLimit(`Connected U: ${shortProgram}`, spec.headlineLimit),
          description: truncateToLimit(
            `Live ${brief.eventType.toLowerCase()} on ${shortDate}. Learn admissions steps and flexible study options.`,
            spec.descriptionLimit
          ),
          cta: 'Register Now',
          displayUrl: `${INSTITUTION.domain}/${brief.eventType.toLowerCase().replace(/\s+/g, '-')}`,
        },
      ],
      meta: [
        {
          headline: truncateToLimit(`Explore ${brief.program}`, spec.headlineLimit),
          description: truncateToLimit(
            `Thinking about the ${brief.program}? Join our live ${brief.eventType.toLowerCase()} on ${shortDate} to meet faculty and learn how Connected University fits your schedule.`,
            spec.descriptionLimit
          ),
          cta: 'Save Your Spot',
          displayUrl: `${INSTITUTION.domain}/events`,
        },
        {
          headline: truncateToLimit(`${brief.program}: Live Q&A`, spec.headlineLimit),
          description: truncateToLimit(
            `Hear from Connected University faculty and admissions on ${shortDate}. Get honest answers about courses, tuition, and next steps.`,
            spec.descriptionLimit
          ),
          cta: 'Register Free',
          displayUrl: `${INSTITUTION.domain}/events`,
        },
      ],
      linkedin: [
        {
          headline: truncateToLimit(
            `${brief.program} ${brief.eventType} | Connected University`,
            spec.headlineLimit
          ),
          description: truncateToLimit(
            `Advance your leadership perspective with a closer look at our ${brief.program}. Join faculty and current students live on ${shortDate} for curriculum details and Q&A.`,
            spec.descriptionLimit
          ),
          cta: 'Register',
          displayUrl: `${INSTITUTION.domain}/events`,
        },
        {
          headline: truncateToLimit(
            `Inside Connected University's ${brief.program}`,
            spec.headlineLimit
          ),
          description: truncateToLimit(
            `Built for busy professionals. Attend our ${shortDate} ${brief.eventType.toLowerCase()} to review course formats, career services, and application timelines.`,
            spec.descriptionLimit
          ),
          cta: 'Reserve Seat',
          displayUrl: `${INSTITUTION.domain}/events`,
        },
      ],
      retargeting: [
        {
          headline: truncateToLimit(`Still considering ${shortProgram}?`, spec.headlineLimit),
          description: truncateToLimit(
            `Join our ${shortDate} ${brief.eventType.toLowerCase()} to ask faculty your questions live.`,
            spec.descriptionLimit
          ),
          cta: 'Complete Registration',
          displayUrl: `${INSTITUTION.domain}/events`,
        },
        {
          headline: truncateToLimit(`Don't miss ${shortDate} Q&A`, spec.headlineLimit),
          description: truncateToLimit(
            `Take 45 minutes to see if Connected University's ${brief.program} fits your goals.`,
            spec.descriptionLimit
          ),
          cta: 'Join Event',
          displayUrl: `${INSTITUTION.domain}/events`,
        },
      ],
      email: [
        {
          headline: truncateToLimit(
            `You're invited: ${brief.program} ${brief.eventType} (${shortDate})`,
            spec.headlineLimit
          ),
          description: truncateToLimit(
            `Hi there—join Connected University faculty on ${shortDate} to walk through curriculum, student support, and application requirements.`,
            spec.descriptionLimit
          ),
          cta: 'Save My Seat',
          displayUrl: `${INSTITUTION.domain}/events`,
        },
        {
          headline: truncateToLimit(
            `Questions about ${brief.program}? Join us ${shortDate}`,
            spec.headlineLimit
          ),
          description: truncateToLimit(
            `Reserve your spot for "${brief.title}." Bring your questions for a candid live Q&A with our admissions team.`,
            spec.descriptionLimit
          ),
          cta: 'RSVP Today',
          displayUrl: `${INSTITUTION.domain}/events`,
        },
      ],
      organic: [
        {
          headline: truncateToLimit(
            `Join our ${brief.program} ${brief.eventType} on ${shortDate}`,
            spec.headlineLimit
          ),
          description: truncateToLimit(
            `Share with a colleague exploring graduate study. Connected University faculty and alumni will discuss curriculum, flexibility, and admissions guidance live.`,
            spec.descriptionLimit
          ),
          cta: 'Register via Link',
          displayUrl: `${INSTITUTION.domain}/events`,
        },
        {
          headline: truncateToLimit(
            `Live from Connected University: ${brief.program}`,
            spec.headlineLimit
          ),
          description: truncateToLimit(
            `Curious what it's really like to study in our ${brief.program}? Tune in on ${shortDate} for stories from current students and a live Q&A.`,
            spec.descriptionLimit
          ),
          cta: 'Learn More',
          displayUrl: `${INSTITUTION.domain}/events`,
        },
      ],
    };

    const options = byChannel[channel.channelId];
    return options[Math.abs(variant) % options.length];
  }

  async generateLandingPage(brief: EventBrief, variant = 0): Promise<LandingPageContent> {
    const shortDate = formatShortDate(brief.dateTime);
    const headlines = [
      brief.title || `${brief.program} ${brief.eventType}`,
      `Discover the ${brief.program} at Connected University`,
    ];
    return {
      headline: headlines[Math.abs(variant) % headlines.length],
      subheadline: `A live ${brief.eventType.toLowerCase()} from ${INSTITUTION.name} · ${shortDate}`,
      body: `Join faculty directors, current students, and the ${INSTITUTION.name} admissions team to explore the ${brief.program}. We'll cover core coursework, flexible pacing options, tuition and financial aid overview, and application milestones—followed by an open Q&A.`,
      highlights: [
        `Curriculum walkthrough tailored for ${brief.audience.toLowerCase()}`,
        'Overview of career advising and alumni networking resources',
        'Step-by-step admissions timeline and application checklist',
        'Live Q&A with program faculty and an admissions advisor',
      ],
      ctaText: 'Reserve Your Seat',
      contactEmail: INSTITUTION.eventsEmail,
    };
  }

  async generateRegistrationForm(
    brief: EventBrief,
    variant = 0
  ): Promise<RegistrationFormContent> {
    const titles = [
      `Register for ${brief.program} ${brief.eventType}`,
      `Save Your Spot — ${brief.program}`,
    ];
    return {
      title: titles[Math.abs(variant) % titles.length],
      description: `Complete this short form to receive your calendar invite and event link from ${INSTITUTION.name}.`,
      submitLabel: 'Confirm Registration',
      fields: [
        {
          id: 'fld_first_name',
          label: 'First Name',
          type: 'text',
          required: true,
          purpose: 'standard',
        },
        {
          id: 'fld_last_name',
          label: 'Last Name',
          type: 'text',
          required: true,
          purpose: 'standard',
        },
        {
          id: 'fld_email',
          label: 'Email Address',
          type: 'email',
          required: true,
          purpose: 'standard',
        },
        {
          id: 'fld_start_term',
          label: 'Intended Start Term',
          type: 'select',
          required: false,
          purpose: 'standard',
          options: ['Summer 2027', 'Fall 2027', 'Spring 2028', 'Just Exploring'],
        },
        {
          id: 'fld_email_consent',
          label: `I consent to receive event reminders and admissions emails from ${INSTITUTION.name}. I can unsubscribe at any time.`,
          type: 'checkbox',
          required: true,
          purpose: 'email_consent',
        },
      ],
    };
  }
}

/**
 * Optional LLM-backed implementation using any OpenAI-compatible chat completions endpoint.
 * Reads LLM_API_KEY, optional LLM_BASE_URL, and optional LLM_MODEL from environment variables.
 * Never commits keys.
 */
export class LLMTextGenerator implements TextGenerator {
  readonly providerName = 'llm' as const;
  private _lastProviderUsed: 'template' | 'llm' = 'llm';
  get lastProviderUsed(): 'template' | 'llm' {
    return this._lastProviderUsed;
  }
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly fallback = new TemplateTextGenerator();

  constructor(config?: { apiKey?: string; baseUrl?: string; model?: string }) {
    this.apiKey = config?.apiKey ?? process.env.LLM_API_KEY ?? '';
    this.baseUrl = (config?.baseUrl ?? process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
    this.model = config?.model ?? process.env.LLM_MODEL ?? 'gpt-4o-mini';
  }

  private async requestJson<T>(systemPrompt: string, userPrompt: string): Promise<T> {
    if (!this.apiKey) {
      throw new Error('LLM_API_KEY is not configured in environment variables.');
    }

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.5,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`LLM request failed with HTTP ${response.status}.`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('LLM returned an empty response.');
    }
    return JSON.parse(content) as T;
  }

  async generateAdCopy(
    brief: EventBrief,
    channel: CampaignOption,
    variant = 0
  ): Promise<AdCopyContent> {
    const spec = CHANNEL_SPECS[channel.channelId];
    const systemPrompt =
      'You write compliant university admissions marketing copy. Never promise admission, scholarships, visas, jobs, or guaranteed outcomes. Respond strictly in JSON with keys: headline, description, cta, displayUrl.';
    const userPrompt = `Institution: ${INSTITUTION.name} (${INSTITUTION.domain}).
Event: ${brief.eventType} — ${brief.title} for ${brief.program} on ${brief.dateTime}.
Audience: ${brief.audience}.
Channel: ${channel.channelName}.
STRICT LIMITS: headline <= ${spec.headlineLimit} chars, description <= ${spec.descriptionLimit} chars.
Variant seed: ${variant}.`;

    try {
      const result = await this.requestJson<AdCopyContent>(systemPrompt, userPrompt);
      this._lastProviderUsed = 'llm';
      return {
        headline: String(result.headline ?? ''),
        description: String(result.description ?? ''),
        cta: String(result.cta ?? 'Register Now'),
        displayUrl: String(result.displayUrl ?? `${INSTITUTION.domain}/events`),
      };
    } catch {
      this._lastProviderUsed = 'template';
      return this.fallback.generateAdCopy(brief, channel, variant);
    }
  }

  async generateLandingPage(brief: EventBrief, variant = 0): Promise<LandingPageContent> {
    const systemPrompt =
      'You write compliant university event landing pages. Never promise admission or career outcomes. Respond strictly in JSON with keys: headline, subheadline, body, highlights (array of 4 short strings), ctaText, contactEmail.';
    const userPrompt = `Institution: ${INSTITUTION.name}. Contact email: ${INSTITUTION.eventsEmail}.
Event: ${brief.eventType} — ${brief.title} for ${brief.program} on ${brief.dateTime}.
Audience: ${brief.audience}. Variant seed: ${variant}.`;

    try {
      const result = await this.requestJson<LandingPageContent>(systemPrompt, userPrompt);
      this._lastProviderUsed = 'llm';
      return {
        headline: String(result.headline ?? brief.title),
        subheadline: String(result.subheadline ?? `${INSTITUTION.name} ${brief.eventType}`),
        body: String(result.body ?? ''),
        highlights: Array.isArray(result.highlights) ? result.highlights.map(String) : [],
        ctaText: String(result.ctaText ?? 'Reserve Your Seat'),
        contactEmail: String(result.contactEmail ?? INSTITUTION.eventsEmail),
      };
    } catch {
      this._lastProviderUsed = 'template';
      return this.fallback.generateLandingPage(brief, variant);
    }
  }

  async generateRegistrationForm(
    brief: EventBrief,
    variant = 0
  ): Promise<RegistrationFormContent> {
    this._lastProviderUsed = 'template';
    return this.fallback.generateRegistrationForm(brief, variant);
  }
}

export function getTextGenerator(preferred?: 'template' | 'llm'): TextGenerator {
  const mode = preferred ?? (process.env.TEXT_GENERATOR_PROVIDER === 'llm' ? 'llm' : 'template');
  if (mode === 'llm' && process.env.LLM_API_KEY) {
    return new LLMTextGenerator();
  }
  return new TemplateTextGenerator();
}

export async function generateAllDraftAssets(
  brief: EventBrief,
  selectedOptions: CampaignOption[],
  generator: TextGenerator
): Promise<CampaignAsset[]> {
  const now = new Date().toISOString();
  const assets: CampaignAsset[] = [];

  for (const option of selectedOptions) {
    const spec = CHANNEL_SPECS[option.channelId];
    const content = await generator.generateAdCopy(brief, option, 0);
    const asset: AdCopyAsset = {
      id: `asset_ad_${option.channelId}`,
      kind: 'ad_copy',
      channelId: option.channelId,
      channelName: spec.name,
      label: `${spec.name} Ad Copy`,
      headlineLimit: spec.headlineLimit,
      descriptionLimit: spec.descriptionLimit,
      status: 'draft',
      version: 1,
      updatedAt: now,
      providerUsed: generator.lastProviderUsed,
      content,
      checks: checkAdCopy(content, spec.headlineLimit, spec.descriptionLimit),
    };
    assets.push(asset);
  }

  const landingContent = await generator.generateLandingPage(brief, 0);
  const landingAsset: LandingPageAsset = {
    id: 'asset_landing_page',
    kind: 'landing_page',
    label: 'Event Landing Page',
    status: 'draft',
    version: 1,
    updatedAt: now,
    providerUsed: generator.lastProviderUsed,
    content: landingContent,
    checks: checkLandingPage(landingContent),
  };
  assets.push(landingAsset);

  const formContent = await generator.generateRegistrationForm(brief, 0);
  const formAsset: RegistrationFormAsset = {
    id: 'asset_registration_form',
    kind: 'registration_form',
    label: 'Registration Form',
    status: 'draft',
    version: 1,
    updatedAt: now,
    providerUsed: generator.lastProviderUsed,
    content: formContent,
    checks: checkRegistrationForm(formContent),
  };
  assets.push(formAsset);

  return assets;
}
