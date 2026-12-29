import { z } from 'zod';
import { EVENT_TYPES } from './constants';

export const briefSchema = z.object({
  eventType: z.enum(EVENT_TYPES as [string, ...string[]]),
  program: z.string().trim().min(2, 'Program is required').max(120),
  title: z.string().trim().min(3, 'Event title is required').max(160),
  dateTime: z.string().trim().min(4, 'Date and time is required'),
  audience: z.string().trim().min(5, 'Describe the target audience').max(300),
  registrationGoal: z.coerce
    .number()
    .int()
    .min(5, 'Goal must be at least 5 registrations')
    .max(50000),
  paidBudget: z.coerce
    .number()
    .min(0, 'Budget cannot be negative')
    .max(1000000),
});

export const updatePlanSchema = z.object({
  options: z.array(
    z.object({
      id: z.string().min(1),
      selected: z.boolean(),
      budget: z.coerce.number().min(0).max(1000000),
    })
  ),
});

export const adCopyContentSchema = z.object({
  headline: z.string().max(400),
  description: z.string().max(1000),
  cta: z.string().max(80),
  displayUrl: z.string().max(120),
});

export const landingPageContentSchema = z.object({
  headline: z.string().min(1).max(200),
  subheadline: z.string().min(1).max(260),
  body: z.string().min(1).max(2500),
  highlights: z.array(z.string().min(1).max(240)).min(1).max(8),
  ctaText: z.string().min(1).max(80),
  contactEmail: z.string().email('Contact email must be a valid email address'),
});

export const formFieldSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(240),
  type: z.enum(['text', 'email', 'select', 'checkbox']),
  required: z.boolean(),
  purpose: z.enum(['standard', 'email_consent']),
  options: z.array(z.string()).optional(),
});

export const registrationFormContentSchema = z.object({
  title: z.string().min(1).max(160),
  description: z.string().min(1).max(500),
  submitLabel: z.string().min(1).max(80),
  fields: z.array(formFieldSchema).min(1),
});

export const launchSchema = z.object({
  confirmed: z.literal(true, {
    errorMap: () => ({ message: 'Launch confirmation checkbox is required.' }),
  }),
});
