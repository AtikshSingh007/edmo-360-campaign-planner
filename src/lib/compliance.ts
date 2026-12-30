import {
  AdCopyContent,
  AssetCheckResult,
  CampaignAsset,
  ComplianceIssue,
  LandingPageContent,
  RegistrationFormContent,
} from './types';

/**
 * Patterns that promise admission, scholarships, visas, jobs, or guaranteed outcomes.
 * Enforced on both server (approval gate) and client (live feedback).
 */
const PROHIBITED_PROMISE_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\bguarantee[sd]?\s+(?:(?:you|your)\s+)?(?:an?\s+)?(admissions?|acceptance|spot|seat|entry|enrollment)\b/i, label: 'guaranteed admission' },
  { pattern: /\b(admissions?|acceptance)\s+(?:is\s+)?guaranteed\b/i, label: 'guaranteed admission' },
  { pattern: /\bwill\s+(?:get|be)\s+(accepted|admitted)\b/i, label: 'promised acceptance' },
  { pattern: /\bautomatic\s+(admissions?|acceptance)\b/i, label: 'automatic admission' },
  { pattern: /\b100%\s+(job|placement|admissions?|acceptance|career|employment)\b/i, label: '100% job/admission claim' },
  { pattern: /\bguarantee[sd]?\s+(?:(?:you|your)\s+)?(?:an?\s+)?(job|employment|placement|salary|promotion|raise|visa|scholarship|roi)\b/i, label: 'guaranteed career/financial outcome' },
  { pattern: /\bpromised?\s+(job|placement|salary|admissions?|acceptance|outcome|scholarship)\b/i, label: 'promised outcome' },
  { pattern: /\bassured?\s+(admissions?|acceptance|job|placement|salary)\b/i, label: 'assured outcome' },
  { pattern: /\bno[\s-]?risk\s+admissions?\b/i, label: 'no-risk admission claim' },
  { pattern: /\beveryone\s+(is|gets|will\s+be)\s+(admitted|accepted)\b/i, label: 'blanket admission promise' },
  { pattern: /\bdouble\s+your\s+salary\b/i, label: 'guaranteed salary claim' },
  { pattern: /\binstant\s+(admissions?|acceptance)\b/i, label: 'instant admission claim' },
];

export function findProhibitedPromises(text: string): string[] {
  const normalized = text.replace(/[-_]+/g, ' ');
  const matches: string[] = [];
  for (const rule of PROHIBITED_PROMISE_PATTERNS) {
    if ((rule.pattern.test(text) || rule.pattern.test(normalized)) && !matches.includes(rule.label)) {
      matches.push(rule.label);
    }
  }
  return matches;
}

export function checkAdCopy(
  content: AdCopyContent,
  headlineLimit: number,
  descriptionLimit: number
): AssetCheckResult {
  const issues: ComplianceIssue[] = [];

  if (content.headline.trim().length === 0) {
    issues.push({
      code: 'HEADLINE_TOO_LONG',
      severity: 'error',
      field: 'headline',
      message: 'Headline cannot be empty.',
    });
  } else if (content.headline.length > headlineLimit) {
    issues.push({
      code: 'HEADLINE_TOO_LONG',
      severity: 'error',
      field: 'headline',
      message: `Headline is ${content.headline.length} characters, exceeding the ${headlineLimit}-character channel limit.`,
    });
  }

  if (content.description.trim().length === 0) {
    issues.push({
      code: 'DESCRIPTION_TOO_LONG',
      severity: 'error',
      field: 'description',
      message: 'Description cannot be empty.',
    });
  } else if (content.description.length > descriptionLimit) {
    issues.push({
      code: 'DESCRIPTION_TOO_LONG',
      severity: 'error',
      field: 'description',
      message: `Description is ${content.description.length} characters, exceeding the ${descriptionLimit}-character channel limit.`,
    });
  }

  const fieldsToScan: Array<{ field: string; text: string }> = [
    { field: 'headline', text: content.headline },
    { field: 'description', text: content.description },
    { field: 'cta', text: content.cta },
    { field: 'displayUrl', text: content.displayUrl },
  ];

  for (const item of fieldsToScan) {
    const violations = findProhibitedPromises(item.text);
    for (const violation of violations) {
      issues.push({
        code: 'PROMISES_ADMISSION_OR_OUTCOME',
        severity: 'error',
        field: item.field,
        message: `Text in "${item.field}" appears to promise admission or outcomes (${violation}). Remove guarantees and use factual language.`,
      });
    }
  }

  return {
    passed: issues.length === 0,
    issues,
  };
}

export function checkLandingPage(content: LandingPageContent): AssetCheckResult {
  const issues: ComplianceIssue[] = [];

  const fieldsToScan: Array<{ field: string; text: string }> = [
    { field: 'headline', text: content.headline },
    { field: 'subheadline', text: content.subheadline },
    { field: 'body', text: content.body },
    { field: 'ctaText', text: content.ctaText },
    { field: 'contactEmail', text: content.contactEmail },
    ...content.highlights.map((h, i) => ({ field: `highlights[${i}]`, text: h })),
  ];

  for (const item of fieldsToScan) {
    const violations = findProhibitedPromises(item.text);
    for (const violation of violations) {
      issues.push({
        code: 'PROMISES_ADMISSION_OR_OUTCOME',
        severity: 'error',
        field: item.field,
        message: `Text in "${item.field}" appears to promise admission or outcomes (${violation}). Use compliant admissions wording.`,
      });
    }
  }

  return {
    passed: issues.length === 0,
    issues,
  };
}

export function checkRegistrationForm(content: RegistrationFormContent): AssetCheckResult {
  const issues: ComplianceIssue[] = [];

  const hasEmailConsent = content.fields.some(
    (field) =>
      field.type === 'checkbox' &&
      (field.purpose === 'email_consent' ||
        /consent|opt[\s-]?in|permission|agree.*email|email.*updates/i.test(field.label))
  );

  if (!hasEmailConsent) {
    issues.push({
      code: 'MISSING_EMAIL_CONSENT',
      severity: 'error',
      field: 'fields',
      message:
        'Registration form must include an email-consent checkbox field before approval.',
    });
  }

  const textToScan = [
    { field: 'title', text: content.title },
    { field: 'description', text: content.description },
    { field: 'submitLabel', text: content.submitLabel },
    ...content.fields.map((f, i) => ({ field: `fields[${i}].label`, text: f.label })),
  ];

  for (const item of textToScan) {
    const violations = findProhibitedPromises(item.text);
    for (const violation of violations) {
      issues.push({
        code: 'PROMISES_ADMISSION_OR_OUTCOME',
        severity: 'error',
        field: item.field,
        message: `Text in "${item.field}" appears to promise admission or outcomes (${violation}).`,
      });
    }
  }

  return {
    passed: issues.length === 0,
    issues,
  };
}

export function runAssetChecks(asset: CampaignAsset): AssetCheckResult {
  if (asset.kind === 'ad_copy') {
    return checkAdCopy(asset.content, asset.headlineLimit, asset.descriptionLimit);
  }
  if (asset.kind === 'landing_page') {
    return checkLandingPage(asset.content);
  }
  return checkRegistrationForm(asset.content);
}
