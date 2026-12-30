import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET as getCampaign } from '@/app/api/campaign/route';
import { POST as submitBrief } from '@/app/api/campaign/brief/route';
import { PATCH as updatePlan } from '@/app/api/campaign/plan/route';
import { POST as approvePlan } from '@/app/api/campaign/plan/approve/route';
import { PATCH as editAsset } from '@/app/api/campaign/assets/[id]/route';
import { POST as regenerateAsset } from '@/app/api/campaign/assets/[id]/regenerate/route';
import { POST as approveAsset } from '@/app/api/campaign/assets/[id]/approve/route';
import { POST as launchCampaign } from '@/app/api/campaign/launch/route';
import { GET as getAudit } from '@/app/api/audit/route';
import { POST as parseAgentRoute } from '@/app/api/agent/parse/route';
import { POST as runAgentRoute } from '@/app/api/agent/run/route';
import { parseAgentCommand } from '@/lib/agent-parser';
import { checkAdCopy, checkLandingPage, checkRegistrationForm } from '@/lib/compliance';
import { signSessionToken } from '@/lib/auth';
import { DEFAULT_BRIEF, DEMO_USERS, SESSION_COOKIE_NAME } from '@/lib/constants';
import { calculatePlanTotals, generateRecommendations } from '@/lib/recommendations';
import { readStore } from '@/lib/store';
import {
  generateAllDraftAssets,
  LLMTextGenerator,
  TemplateTextGenerator,
} from '@/lib/text-generator';
import { AdCopyAsset, RegistrationFormAsset } from '@/lib/types';

async function makeRequest(
  url: string,
  options: { method?: string; role?: 'marketing' | 'admissions'; body?: unknown } = {}
): Promise<NextRequest> {
  const headers: Record<string, string> = {};
  if (options.role) {
    process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-session-secret-for-vitest-only';
    const token = await signSessionToken(DEMO_USERS[options.role]);
    headers['cookie'] = `${SESSION_COOKIE_NAME}=${token}`;
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  return new NextRequest(url, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

describe('Compliance Checks (Step 4)', () => {
  it('blocks Google Search headline exceeding 30 characters', () => {
    const result = checkAdCopy(
      {
        headline: 'This Google Search Headline Is Way Too Long',
        description: 'Join Connected University on Jan 14 for our live Online MBA webinar.',
        cta: 'Register',
        displayUrl: 'connected.example.edu/events',
      },
      30,
      90
    );
    expect(result.passed).toBe(false);
    expect(result.issues.some((i) => i.code === 'HEADLINE_TOO_LONG')).toBe(true);
  });

  it('blocks Google Search description exceeding 90 characters', () => {
    const result = checkAdCopy(
      {
        headline: 'Online MBA Webinar',
        description:
          'This description is intentionally much longer than ninety characters so the compliance checker catches it right away.',
        cta: 'Register',
        displayUrl: 'connected.example.edu/events',
      },
      30,
      90
    );
    expect(result.passed).toBe(false);
    expect(result.issues.some((i) => i.code === 'DESCRIPTION_TOO_LONG')).toBe(true);
  });

  it('blocks copy promising guaranteed admission or career outcomes', () => {
    const adResult = checkAdCopy(
      {
        headline: 'Guaranteed Admission MBA',
        description: '100% job placement after graduation from Connected University.',
        cta: 'Apply Now',
        displayUrl: 'connected.example.edu/events',
      },
      30,
      90
    );
    expect(adResult.passed).toBe(false);
    expect(
      adResult.issues.filter((i) => i.code === 'PROMISES_ADMISSION_OR_OUTCOME').length
    ).toBeGreaterThanOrEqual(2);

    const lpResult = checkLandingPage({
      headline: 'Join our webinar',
      subheadline: 'Online MBA',
      body: 'Attend and you will get accepted with a guaranteed scholarship.',
      highlights: ['Live Q&A'],
      ctaText: 'Reserve Seat',
      contactEmail: 'events@connected.example.edu',
    });
    expect(lpResult.passed).toBe(false);
    expect(lpResult.issues.some((i) => i.code === 'PROMISES_ADMISSION_OR_OUTCOME')).toBe(true);
  });

  it('blocks registration form missing an email-consent checkbox field', () => {
    const result = checkRegistrationForm({
      title: 'Register',
      description: 'Sign up for the event.',
      submitLabel: 'Submit',
      fields: [
        { id: 'f1', label: 'First Name', type: 'text', required: true, purpose: 'standard' },
        { id: 'f2', label: 'Email', type: 'email', required: true, purpose: 'standard' },
      ],
    });
    expect(result.passed).toBe(false);
    expect(result.issues.some((i) => i.code === 'MISSING_EMAIL_CONSENT')).toBe(true);
  });

  it('passes registration form when email-consent checkbox is present', async () => {
    const generator = new TemplateTextGenerator();
    const form = await generator.generateRegistrationForm(DEFAULT_BRIEF);
    const result = checkRegistrationForm(form);
    expect(result.passed).toBe(true);
    expect(result.issues).toHaveLength(0);
  });
});

describe('Recommendations & Math', () => {
  it('generates 6 channel options with transparent budget / CPR math', () => {
    const options = generateRecommendations(DEFAULT_BRIEF);
    expect(options).toHaveLength(6);
    for (const opt of options) {
      expect(opt.estimatedRegistrations).toBe(
        Math.round(opt.budget / opt.costPerRegistration)
      );
    }

    const totals = calculatePlanTotals(options, DEFAULT_BRIEF);
    expect(totals.totalPaidBudget).toBe(DEFAULT_BRIEF.paidBudget);
    expect(totals.overBudget).toBe(false);
    expect(totals.goalCoveragePct).toBeGreaterThan(0);
  });

  it('flags when selected paid budget exceeds the brief cap', () => {
    const options = generateRecommendations(DEFAULT_BRIEF).map((o) =>
      o.channelId === 'google_search' ? { ...o, budget: o.budget + 2000, selected: true } : o
    );
    const totals = calculatePlanTotals(options, DEFAULT_BRIEF);
    expect(totals.overBudget).toBe(true);
    expect(totals.budgetRemaining).toBeLessThan(0);
  });
});

describe('API RBAC, Approval Gates, Launch Gate & Audit Log', () => {
  let tmpDir: string;
  let storeFile: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edmo-test-'));
    storeFile = path.join(tmpDir, 'store.json');
    process.env.EDMO_STORE_PATH = storeFile;
    process.env.SESSION_SECRET = 'test-session-secret-for-vitest-only';
  });

  afterEach(() => {
    delete process.env.EDMO_STORE_PATH;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('forbids Admissions advisors from using the API (HTTP 403) and logs access_denied', async () => {
    const getRes = await getCampaign(
      await makeRequest('http://localhost/api/campaign', { role: 'admissions' })
    );
    expect(getRes.status).toBe(403);

    const briefRes = await submitBrief(
      await makeRequest('http://localhost/api/campaign/brief', {
        method: 'POST',
        role: 'admissions',
        body: DEFAULT_BRIEF,
      })
    );
    expect(briefRes.status).toBe(403);

    const auditRes = await getAudit(
      await makeRequest('http://localhost/api/audit', { role: 'admissions' })
    );
    expect(auditRes.status).toBe(403);

    const store = await readStore(storeFile);
    expect(store.auditLog.filter((e) => e.action === 'access_denied').length).toBe(3);
  });

  it('blocks asset approval on the server (422) when Google ad copy exceeds 30 chars', async () => {
    await submitBrief(
      await makeRequest('http://localhost/api/campaign/brief', {
        method: 'POST',
        role: 'marketing',
        body: DEFAULT_BRIEF,
      })
    );
    await approvePlan(
      await makeRequest('http://localhost/api/campaign/plan/approve', {
        method: 'POST',
        role: 'marketing',
      })
    );

    const editRes = await editAsset(
      await makeRequest('http://localhost/api/campaign/assets/asset_ad_google_search', {
        method: 'PATCH',
        role: 'marketing',
        body: {
          content: {
            headline: 'Over 30 Characters Headline For Google Search Test',
            description: 'Join Connected University on Jan 14 for our live webinar.',
            cta: 'Register',
            displayUrl: 'connected.example.edu/events',
          },
        },
      }),
      { params: Promise.resolve({ id: 'asset_ad_google_search' }) }
    );
    expect(editRes.status).toBe(200);
    const editData = (await editRes.json()) as { asset: AdCopyAsset };
    expect(editData.asset.checks.passed).toBe(false);

    const approveRes = await approveAsset(
      await makeRequest('http://localhost/api/campaign/assets/asset_ad_google_search/approve', {
        method: 'POST',
        role: 'marketing',
      }),
      { params: Promise.resolve({ id: 'asset_ad_google_search' }) }
    );
    expect(approveRes.status).toBe(422);
  });

  it('blocks registration form approval on the server (422) when email-consent field is removed', async () => {
    await submitBrief(
      await makeRequest('http://localhost/api/campaign/brief', {
        method: 'POST',
        role: 'marketing',
        body: DEFAULT_BRIEF,
      })
    );
    await approvePlan(
      await makeRequest('http://localhost/api/campaign/plan/approve', {
        method: 'POST',
        role: 'marketing',
      })
    );

    const store = await readStore(storeFile);
    const formAsset = store.campaign.assets.find(
      (a) => a.id === 'asset_registration_form'
    ) as RegistrationFormAsset;
    expect(formAsset).toBeDefined();

    await editAsset(
      await makeRequest('http://localhost/api/campaign/assets/asset_registration_form', {
        method: 'PATCH',
        role: 'marketing',
        body: {
          content: {
            ...formAsset.content,
            fields: formAsset.content.fields.filter((f) => f.purpose !== 'email_consent'),
          },
        },
      }),
      { params: Promise.resolve({ id: 'asset_registration_form' }) }
    );

    const approveRes = await approveAsset(
      await makeRequest('http://localhost/api/campaign/assets/asset_registration_form/approve', {
        method: 'POST',
        role: 'marketing',
      }),
      { params: Promise.resolve({ id: 'asset_registration_form' }) }
    );
    expect(approveRes.status).toBe(422);
  });

  it('blocks launch (409) until every asset is approved, then succeeds and writes audit log', async () => {
    await submitBrief(
      await makeRequest('http://localhost/api/campaign/brief', {
        method: 'POST',
        role: 'marketing',
        body: DEFAULT_BRIEF,
      })
    );
    const planRes = await approvePlan(
      await makeRequest('http://localhost/api/campaign/plan/approve', {
        method: 'POST',
        role: 'marketing',
      })
    );
    const planData = (await planRes.json()) as { campaign: { assets: Array<{ id: string }> } };

    // Attempt launch before approving assets -> MUST be 409
    const blockedLaunch = await launchCampaign(
      await makeRequest('http://localhost/api/campaign/launch', {
        method: 'POST',
        role: 'marketing',
        body: { confirmed: true },
      })
    );
    expect(blockedLaunch.status).toBe(409);

    // Approve every generated asset
    for (const asset of planData.campaign.assets) {
      const res = await approveAsset(
        await makeRequest(`http://localhost/api/campaign/assets/${asset.id}/approve`, {
          method: 'POST',
          role: 'marketing',
        }),
        { params: Promise.resolve({ id: asset.id }) }
      );
      expect(res.status).toBe(200);
    }

    // Launch now succeeds
    const liveRes = await launchCampaign(
      await makeRequest('http://localhost/api/campaign/launch', {
        method: 'POST',
        role: 'marketing',
        body: { confirmed: true },
      })
    );
    expect(liveRes.status).toBe(200);
    const liveData = await liveRes.json();
    expect(liveData.campaign.status).toBe('launched');
    expect(liveData.campaign.launch.channels.length).toBeGreaterThan(0);

    // Verify audit log captured lifecycle events
    const actions = new Set(liveData.auditLog.map((e: { action: string }) => e.action));
    expect(actions.has('brief_saved')).toBe(true);
    expect(actions.has('plan_approved')).toBe(true);
    expect(actions.has('asset_approved')).toBe(true);
    expect(actions.has('campaign_launched')).toBe(true);
  });

  it('forbids Admissions advisors on plan approval, asset mutations, and launch routes (HTTP 403)', async () => {
    const planApproveRes = await approvePlan(
      await makeRequest('http://localhost/api/campaign/plan/approve', {
        method: 'POST',
        role: 'admissions',
      })
    );
    expect(planApproveRes.status).toBe(403);

    const editRes = await editAsset(
      await makeRequest('http://localhost/api/campaign/assets/asset_ad_google_search', {
        method: 'PATCH',
        role: 'admissions',
        body: { content: {} },
      }),
      { params: Promise.resolve({ id: 'asset_ad_google_search' }) }
    );
    expect(editRes.status).toBe(403);

    const regenRes = await regenerateAsset(
      await makeRequest('http://localhost/api/campaign/assets/asset_ad_google_search/regenerate', {
        method: 'POST',
        role: 'admissions',
      }),
      { params: Promise.resolve({ id: 'asset_ad_google_search' }) }
    );
    expect(regenRes.status).toBe(403);

    const approveRes = await approveAsset(
      await makeRequest('http://localhost/api/campaign/assets/asset_ad_google_search/approve', {
        method: 'POST',
        role: 'admissions',
      }),
      { params: Promise.resolve({ id: 'asset_ad_google_search' }) }
    );
    expect(approveRes.status).toBe(403);

    const launchRes = await launchCampaign(
      await makeRequest('http://localhost/api/campaign/launch', {
        method: 'POST',
        role: 'admissions',
        body: { confirmed: true },
      })
    );
    expect(launchRes.status).toBe(403);

    const store = await readStore(storeFile);
    expect(store.auditLog.filter((e) => e.action === 'access_denied').length).toBe(5);
  });

  it('blocks asset approval on the server (422) when copy promises guaranteed admission', async () => {
    await submitBrief(
      await makeRequest('http://localhost/api/campaign/brief', {
        method: 'POST',
        role: 'marketing',
        body: DEFAULT_BRIEF,
      })
    );
    await approvePlan(
      await makeRequest('http://localhost/api/campaign/plan/approve', {
        method: 'POST',
        role: 'marketing',
      })
    );

    const editRes = await editAsset(
      await makeRequest('http://localhost/api/campaign/assets/asset_ad_meta', {
        method: 'PATCH',
        role: 'marketing',
        body: {
          content: {
            headline: 'Guaranteed admission MBA',
            description: 'Join our webinar and you will get accepted.',
            cta: 'Register',
            displayUrl: 'connected.example.edu/events',
          },
        },
      }),
      { params: Promise.resolve({ id: 'asset_ad_meta' }) }
    );
    expect(editRes.status).toBe(200);

    const approveRes = await approveAsset(
      await makeRequest('http://localhost/api/campaign/assets/asset_ad_meta/approve', {
        method: 'POST',
        role: 'marketing',
      }),
      { params: Promise.resolve({ id: 'asset_ad_meta' }) }
    );
    expect(approveRes.status).toBe(422);
    const approveData = (await approveRes.json()) as {
      issues: Array<{ code: string }>;
    };
    expect(
      approveData.issues.some((i) => i.code === 'PROMISES_ADMISSION_OR_OUTCOME')
    ).toBe(true);
  });

  it('clears stale draft assets and reverts status when channel selection changes after drafts exist', async () => {
    await submitBrief(
      await makeRequest('http://localhost/api/campaign/brief', {
        method: 'POST',
        role: 'marketing',
        body: DEFAULT_BRIEF,
      })
    );
    const approved = await approvePlan(
      await makeRequest('http://localhost/api/campaign/plan/approve', {
        method: 'POST',
        role: 'marketing',
      })
    );
    const approvedData = await approved.json();
    expect(approvedData.campaign.assets.length).toBeGreaterThan(0);

    const nextOptions = approvedData.campaign.recommendations.map(
      (opt: { id: string; selected: boolean; budget: number; channelId: string }) => ({
        id: opt.id,
        selected: opt.channelId === 'organic' ? true : opt.selected,
        budget: opt.budget,
      })
    );

    const updateRes = await updatePlan(
      await makeRequest('http://localhost/api/campaign/plan', {
        method: 'PATCH',
        role: 'marketing',
        body: { options: nextOptions },
      })
    );
    expect(updateRes.status).toBe(200);
    const updatedData = await updateRes.json();
    expect(updatedData.campaign.planApprovedAt).toBeNull();
    expect(updatedData.campaign.assets).toHaveLength(0);
    expect(updatedData.campaign.status).toBe('plan_review');
  });
});

describe('TextGenerator Provider Tracking', () => {
  it('records template as providerUsed when LLMTextGenerator falls back without a key', async () => {
    const llm = new LLMTextGenerator({ apiKey: '' });
    const options = generateRecommendations(DEFAULT_BRIEF).slice(0, 1);
    const assets = await generateAllDraftAssets(DEFAULT_BRIEF, options, llm);

    expect(assets.length).toBe(3); // 1 ad copy + landing page + registration form
    for (const asset of assets) {
      expect(asset.providerUsed).toBe('template');
    }
    expect(llm.lastProviderUsed).toBe('template');
  });
});

describe('Agent Chat Parser (Stretch Goal)', () => {
  it('parses a plain-language webinar brief command accurately', () => {
    const intent = parseAgentCommand(
      'Plan a webinar for the Online MBA on Jan 14 with $4,000'
    );
    expect(intent.type).toBe('plan_brief');
    expect(intent.brief?.eventType).toBe('Webinar');
    expect(intent.brief?.program).toBe('Online MBA');
    expect(intent.brief?.paidBudget).toBe(4000);
    expect(intent.brief?.dateTime).toContain('-01-14');
  });

  it('forbids Admissions advisors from calling POST /api/agent/parse (HTTP 403)', async () => {
    const res = await parseAgentRoute(
      await makeRequest('http://localhost/api/agent/parse', {
        method: 'POST',
        role: 'admissions',
        body: { message: 'Plan a webinar for Online MBA with $4,000' },
      })
    );
    expect(res.status).toBe(403);
  });

  it('falls back to local parser on POST /api/agent/parse when no LLM key is configured', async () => {
    const prevProvider = process.env.TEXT_GENERATOR_PROVIDER;
    const prevKey = process.env.LLM_API_KEY;
    delete process.env.TEXT_GENERATOR_PROVIDER;
    delete process.env.LLM_API_KEY;

    try {
      const res = await parseAgentRoute(
        await makeRequest('http://localhost/api/agent/parse', {
          method: 'POST',
          role: 'marketing',
          body: { message: 'Plan a webinar for the Online MBA on Jan 14 with $4,000' },
        })
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.source).toBe('local');
      expect(data.intent.type).toBe('plan_brief');
      expect(data.intent.brief.paidBudget).toBe(4000);
    } finally {
      if (prevProvider !== undefined) process.env.TEXT_GENERATOR_PROVIDER = prevProvider;
      if (prevKey !== undefined) process.env.LLM_API_KEY = prevKey;
    }
  });
});

describe('Campaign Runner Agent (POST /api/agent/run)', () => {
  let tmpDir: string;
  let storeFile: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edmo-agent-test-'));
    storeFile = path.join(tmpDir, 'store.json');
    process.env.EDMO_STORE_PATH = storeFile;
    process.env.SESSION_SECRET = 'test-session-secret-for-vitest-only';
  });

  afterEach(() => {
    delete process.env.EDMO_STORE_PATH;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('forbids Admissions advisors from running the campaign agent (HTTP 403)', async () => {
    const res = await runAgentRoute(
      await makeRequest('http://localhost/api/agent/run', {
        method: 'POST',
        role: 'admissions',
        body: { prompt: 'Plan a webinar for the Online MBA on Jan 14 with $4,000' },
      })
    );
    expect(res.status).toBe(403);
    const store = await readStore(storeFile);
    expect(store.auditLog.some((e) => e.action === 'access_denied')).toBe(true);
  });

  it('runs brief → optimize → drafts → compliance checks and pauses before launch', async () => {
    const res = await runAgentRoute(
      await makeRequest('http://localhost/api/agent/run', {
        method: 'POST',
        role: 'marketing',
        body: {
          prompt: 'Plan a webinar for MS in Data Science on Feb 10 with $5,000',
          mode: 'plan_and_draft',
          autoRebalance: true,
          autoApproveCompliant: true,
        },
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.run.status).toBe('awaiting_launch_confirmation');
    expect(data.run.steps.length).toBeGreaterThanOrEqual(5);
    expect(data.campaign.brief.program).toBe('MS in Data Science');
    expect(data.campaign.brief.paidBudget).toBe(5000);
    expect(data.campaign.recommendations).toHaveLength(6);
    expect(data.campaign.assets.length).toBeGreaterThanOrEqual(3);
    expect(data.campaign.launch).toBeNull();
    expect(data.campaign.status).toBe('ready_to_launch');
  });

  it('requires confirmLaunch=true before agent can launch, then launches cleanly', async () => {
    // First prepare the campaign with the agent
    await runAgentRoute(
      await makeRequest('http://localhost/api/agent/run', {
        method: 'POST',
        role: 'marketing',
        body: {
          prompt: 'Plan a webinar for the Online MBA on Jan 14 with $4,000',
          autoApproveCompliant: true,
        },
      })
    );

    // Unconfirmed launch attempt must be rejected with 400
    const unconfirmedRes = await runAgentRoute(
      await makeRequest('http://localhost/api/agent/run', {
        method: 'POST',
        role: 'marketing',
        body: { mode: 'launch', confirmLaunch: false },
      })
    );
    expect(unconfirmedRes.status).toBe(400);

    // Confirmed launch succeeds
    const launchRes = await runAgentRoute(
      await makeRequest('http://localhost/api/agent/run', {
        method: 'POST',
        role: 'marketing',
        body: { mode: 'launch', confirmLaunch: true },
      })
    );
    expect(launchRes.status).toBe(200);
    const launchData = await launchRes.json();
    expect(launchData.run.status).toBe('launched');
    expect(launchData.campaign.status).toBe('launched');
    expect(launchData.campaign.launch.referenceId).toMatch(/^EDMO-/);
  });
});

