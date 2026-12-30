import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST as runAgentRoute } from '@/app/api/agent/run/route';
import { GET as getAudit } from '@/app/api/audit/route';
import { POST as loginRoute } from '@/app/api/auth/login/route';
import { POST as logoutRoute } from '@/app/api/auth/logout/route';
import { POST as approveAsset } from '@/app/api/campaign/assets/[id]/approve/route';
import { PATCH as editAsset } from '@/app/api/campaign/assets/[id]/route';
import { POST as submitBrief } from '@/app/api/campaign/brief/route';
import { POST as launchCampaign } from '@/app/api/campaign/launch/route';
import { POST as approvePlan } from '@/app/api/campaign/plan/approve/route';
import { PATCH as updatePlan } from '@/app/api/campaign/plan/route';
import { POST as resetCampaign } from '@/app/api/campaign/reset/route';
import { GET as getCampaign } from '@/app/api/campaign/route';
import { resetLoginRateLimits, signSessionToken } from '@/lib/auth';
import { checkAdCopy, checkLandingPage, checkRegistrationForm } from '@/lib/compliance';
import { DEFAULT_BRIEF, DEMO_USERS, SESSION_COOKIE_NAME } from '@/lib/constants';
import {
  appendAuditLog,
  createInitialStore,
  readStore,
  withStoreTransaction,
  writeStore,
} from '@/lib/store';

async function makeAuthedRequest(
  url: string,
  options: {
    method?: string;
    role?: 'marketing' | 'admissions';
    cookieOverride?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
): Promise<NextRequest> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.cookieOverride !== undefined) {
    headers['cookie'] = `${SESSION_COOKIE_NAME}=${options.cookieOverride}`;
  } else if (options.role) {
    const token = await signSessionToken(DEMO_USERS[options.role]);
    headers['cookie'] = `${SESSION_COOKIE_NAME}=${token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  return new NextRequest(url, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

describe('Store Persistence, Concurrency & Audit Cap', () => {
  let tmpDir: string;
  let storeFile: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edmo-store-test-'));
    storeFile = path.join(tmpDir, 'store.json');
    process.env.EDMO_STORE_PATH = storeFile;
    process.env.SESSION_SECRET = 'test-session-secret-for-vitest-only';
  });

  afterEach(() => {
    delete process.env.EDMO_STORE_PATH;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('saves and loads a campaign cleanly', async () => {
    const initial = createInitialStore();
    initial.campaign.brief = DEFAULT_BRIEF;
    initial.campaign.status = 'plan_review';
    await writeStore(initial, storeFile);

    const loaded = await readStore(storeFile);
    expect(loaded.campaign.brief?.title).toBe(DEFAULT_BRIEF.title);
    expect(loaded.campaign.status).toBe('plan_review');
  });

  it('caps the audit log at the latest 250 entries', async () => {
    const store = createInitialStore();
    for (let i = 0; i < 275; i++) {
      appendAuditLog(store, DEMO_USERS.marketing, 'plan_updated', `Target ${i}`, `Detail ${i}`);
    }
    await writeStore(store, storeFile);

    const loaded = await readStore(storeFile);
    expect(loaded.auditLog).toHaveLength(250);
    expect(loaded.auditLog[0].target).toBe('Target 274');
  });

  it('resets the campaign while keeping audit log history', async () => {
    await submitBrief(
      await makeAuthedRequest('http://localhost/api/campaign/brief', {
        method: 'POST',
        role: 'marketing',
        body: DEFAULT_BRIEF,
      })
    );
    const beforeReset = await readStore(storeFile);
    const priorAuditCount = beforeReset.auditLog.length;
    expect(beforeReset.campaign.brief).not.toBeNull();

    const resetRes = await resetCampaign(
      await makeAuthedRequest('http://localhost/api/campaign/reset', {
        method: 'POST',
        role: 'marketing',
      })
    );
    expect(resetRes.status).toBe(200);
    const afterReset = await readStore(storeFile);
    expect(afterReset.campaign.brief).toBeNull();
    expect(afterReset.campaign.assets).toHaveLength(0);
    expect(afterReset.auditLog.length).toBe(priorAuditCount + 1);
    expect(afterReset.auditLog[0].action).toBe('campaign_reset');
  });

  it('does not lose data when two writes happen at the same time', async () => {
    await Promise.all([
      withStoreTransaction((s) => {
        appendAuditLog(s, DEMO_USERS.marketing, 'brief_saved', 'Write-A', 'First concurrent write');
      }, storeFile),
      withStoreTransaction((s) => {
        appendAuditLog(s, DEMO_USERS.marketing, 'plan_updated', 'Write-B', 'Second concurrent write');
      }, storeFile),
    ]);

    const loaded = await readStore(storeFile);
    const targets = loaded.auditLog.map((e) => e.target);
    expect(targets).toContain('Write-A');
    expect(targets).toContain('Write-B');
    expect(loaded.auditLog).toHaveLength(2);
  });

  it('resets asset approval when an approved asset is edited', async () => {
    await submitBrief(
      await makeAuthedRequest('http://localhost/api/campaign/brief', {
        method: 'POST',
        role: 'marketing',
        body: DEFAULT_BRIEF,
      })
    );
    await approvePlan(
      await makeAuthedRequest('http://localhost/api/campaign/plan/approve', {
        method: 'POST',
        role: 'marketing',
      })
    );
    const approveRes = await approveAsset(
      await makeAuthedRequest('http://localhost/api/campaign/assets/asset_ad_google_search/approve', {
        method: 'POST',
        role: 'marketing',
      }),
      { params: Promise.resolve({ id: 'asset_ad_google_search' }) }
    );
    expect(approveRes.status).toBe(200);

    const editRes = await editAsset(
      await makeAuthedRequest('http://localhost/api/campaign/assets/asset_ad_google_search', {
        method: 'PATCH',
        role: 'marketing',
        body: {
          content: {
            headline: 'Online MBA Webinar Jan 14',
            description: 'Join Connected University faculty for a live Q&A on the Online MBA.',
            cta: 'Register',
            displayUrl: 'connected.example.edu/mba',
          },
        },
      }),
      { params: Promise.resolve({ id: 'asset_ad_google_search' }) }
    );
    expect(editRes.status).toBe(200);
    const editData = await editRes.json();
    expect(editData.asset.status).toBe('draft');
    expect(editData.asset.approvedAt).toBeUndefined();
  });
});

describe('Signed Session Auth, Rate Limiting & Over-Budget Gate', () => {
  let tmpDir: string;
  let storeFile: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edmo-auth-test-'));
    storeFile = path.join(tmpDir, 'store.json');
    process.env.EDMO_STORE_PATH = storeFile;
    process.env.SESSION_SECRET = 'test-session-secret-for-vitest-only';
    process.env.ALLOW_DEMO_LOGIN = 'true';
    resetLoginRateLimits();
  });

  afterEach(() => {
    delete process.env.EDMO_STORE_PATH;
    delete process.env.ALLOW_DEMO_LOGIN;
    delete process.env.DEMO_MARKETING_PASSWORD_HASH;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns 401 when no session is present on planner and agent routes', async () => {
    const campaignRes = await getCampaign(await makeAuthedRequest('http://localhost/api/campaign'));
    expect(campaignRes.status).toBe(401);

    const auditRes = await getAudit(await makeAuthedRequest('http://localhost/api/audit'));
    expect(auditRes.status).toBe(401);

    const agentRes = await runAgentRoute(
      await makeAuthedRequest('http://localhost/api/agent/run', {
        method: 'POST',
        body: { prompt: 'Plan a webinar' },
      })
    );
    expect(agentRes.status).toBe(401);
  });

  it('ignores forged x-user-role header and rejects tampered session cookies', async () => {
    const forgedRes = await getCampaign(
      await makeAuthedRequest('http://localhost/api/campaign', {
        headers: { 'x-user-role': 'marketing' },
      })
    );
    expect(forgedRes.status).toBe(401);

    const admissionsWithForgedHeader = await getCampaign(
      await makeAuthedRequest('http://localhost/api/campaign', {
        role: 'admissions',
        headers: { 'x-user-role': 'marketing' },
      })
    );
    expect(admissionsWithForgedHeader.status).toBe(403);

    const validToken = await signSessionToken(DEMO_USERS.marketing);
    const tamperedToken = `${validToken.slice(0, -4)}xxxx`;
    const tamperedRes = await getCampaign(
      await makeAuthedRequest('http://localhost/api/campaign', {
        cookieOverride: tamperedToken,
      })
    );
    expect(tamperedRes.status).toBe(401);
  });

  it('authenticates with bcrypt demo credentials, rate limits after 5 failures, and clears cookie on logout', async () => {
    const secretPass = 'TestPass!2026';
    process.env.DEMO_MARKETING_PASSWORD_HASH = await bcrypt.hash(secretPass, 4);

    for (let i = 0; i < 5; i++) {
      const failRes = await loginRoute(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: DEMO_USERS.marketing.email,
            password: 'wrong-password',
          }),
        })
      );
      expect(failRes.status).toBe(401);
    }

    const rateLimitedRes = await loginRoute(
      new NextRequest('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: DEMO_USERS.marketing.email,
          password: secretPass,
        }),
      })
    );
    expect(rateLimitedRes.status).toBe(429);

    resetLoginRateLimits();

    const okRes = await loginRoute(
      new NextRequest('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: DEMO_USERS.marketing.email,
          password: secretPass,
        }),
      })
    );
    expect(okRes.status).toBe(200);
    const setCookie = okRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie.toLowerCase()).toContain('httponly');
    expect(setCookie.toLowerCase()).toContain('samesite=lax');

    const logoutRes = await logoutRoute();
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get('set-cookie') ?? '').toContain('Max-Age=0');
  });

  it('blocks over-budget plan approval and over-budget launch on the server', async () => {
    const briefRes = await submitBrief(
      await makeAuthedRequest('http://localhost/api/campaign/brief', {
        method: 'POST',
        role: 'marketing',
        body: DEFAULT_BRIEF,
      })
    );
    const briefData = await briefRes.json();
    const initialOptions = briefData.campaign.recommendations;

    await approvePlan(
      await makeAuthedRequest('http://localhost/api/campaign/plan/approve', {
        method: 'POST',
        role: 'marketing',
      })
    );

    const storeAfterApprove = await readStore(storeFile);
    for (const asset of storeAfterApprove.campaign.assets) {
      await approveAsset(
        await makeAuthedRequest(`http://localhost/api/campaign/assets/${asset.id}/approve`, {
          method: 'POST',
          role: 'marketing',
        }),
        { params: Promise.resolve({ id: asset.id }) }
      );
    }

    await updatePlan(
      await makeAuthedRequest('http://localhost/api/campaign/plan', {
        method: 'PATCH',
        role: 'marketing',
        body: {
          options: initialOptions.map((o: { id: string; selected: boolean; budget: number }, idx: number) => ({
            id: o.id,
            selected: o.selected,
            budget: idx === 0 ? o.budget + 5000 : o.budget,
          })),
        },
      })
    );

    const overBudgetPlanApprove = await approvePlan(
      await makeAuthedRequest('http://localhost/api/campaign/plan/approve', {
        method: 'POST',
        role: 'marketing',
      })
    );
    expect(overBudgetPlanApprove.status).toBe(409);

    const overBudgetLaunch = await launchCampaign(
      await makeAuthedRequest('http://localhost/api/campaign/launch', {
        method: 'POST',
        role: 'marketing',
        body: { confirmed: true },
      })
    );
    expect(overBudgetLaunch.status).toBe(409);
  });

  it('defaults autoApproveCompliant to false in /api/agent/run', async () => {
    const res = await runAgentRoute(
      await makeAuthedRequest('http://localhost/api/agent/run', {
        method: 'POST',
        role: 'marketing',
        body: { prompt: 'Plan a webinar for the Online MBA on Jan 14 with $4,000' },
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.run.status).toBe('awaiting_review');
    expect(data.campaign.assets.every((a: { status: string }) => a.status === 'draft')).toBe(true);
  });
});

describe('Expanded Compliance Promise Filter & Field Scanning', () => {
  const prohibitedPhrases = [
    'we guarantee you admission',
    'guaranteed admissions',
    'admission guaranteed',
    'you will be admitted',
    'we guarantee you a job',
  ];

  for (const phrase of prohibitedPhrases) {
    it(`blocks prohibited promise: "${phrase}"`, () => {
      const lpResult = checkLandingPage({
        headline: 'Online MBA Webinar',
        subheadline: 'Connected University',
        body: `Attend our session and ${phrase} this fall.`,
        highlights: ['Live Q&A'],
        ctaText: 'Register',
        contactEmail: 'events@connected.example.edu',
      });
      expect(lpResult.passed).toBe(false);
      expect(lpResult.issues.some((i) => i.code === 'PROMISES_ADMISSION_OR_OUTCOME')).toBe(true);
    });
  }

  it('scans form field labels, landing page contactEmail, and ad displayUrl for prohibited promises', () => {
    const adResult = checkAdCopy(
      {
        headline: 'Online MBA Webinar',
        description: 'Explore Connected University Online MBA.',
        cta: 'Register',
        displayUrl: 'connected.example.edu/guaranteed-admissions-now',
      },
      30,
      90
    );
    expect(adResult.passed).toBe(false);
    expect(adResult.issues.some((i) => i.field === 'displayUrl')).toBe(true);

    const lpResult = checkLandingPage({
      headline: 'Online MBA Webinar',
      subheadline: 'Connected University',
      body: 'Join faculty and admissions staff for a live Q&A.',
      highlights: ['Live Q&A'],
      ctaText: 'Register',
      contactEmail: 'admission guaranteed <admissions@connected.example.edu>',
    });
    expect(lpResult.passed).toBe(false);
    expect(lpResult.issues.some((i) => i.field === 'contactEmail')).toBe(true);

    const formResult = checkRegistrationForm({
      title: 'Event Registration',
      description: 'Sign up below.',
      submitLabel: 'Submit',
      fields: [
        {
          id: 'f1',
          label: 'Email (we guarantee you a job)',
          type: 'email',
          required: true,
          purpose: 'standard',
        },
        {
          id: 'f2',
          label: 'I consent to receive event emails.',
          type: 'checkbox',
          required: true,
          purpose: 'email_consent',
        },
      ],
    });
    expect(formResult.passed).toBe(false);
    expect(formResult.issues.some((i) => i.field === 'fields[0].label')).toBe(true);
  });
});
