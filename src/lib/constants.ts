import { ChannelId, ChannelSpec, EventBrief, EventType, SessionUser, UserRole } from './types';

export const INSTITUTION = {
  name: 'Connected University',
  domain: 'connected.example.edu',
  admissionsEmail: 'admissions@connected.example.edu',
  eventsEmail: 'events@connected.example.edu',
  marketingEmail: 'marketing@connected.example.edu',
  baseUrl: 'https://events.connected.example.edu',
} as const;

export const DEMO_USERS: Record<UserRole, SessionUser> = {
  marketing: {
    id: 'usr_maya_chen',
    name: 'Maya Chen',
    email: 'maya.chen@connected.example.edu',
    role: 'marketing',
    title: 'Senior Enrollment Marketing Manager',
  },
  admissions: {
    id: 'usr_david_ortiz',
    name: 'David Ortiz',
    email: 'david.ortiz@connected.example.edu',
    role: 'admissions',
    title: 'Admissions Advisor',
  },
};

export const SESSION_COOKIE_NAME = 'edmo_session_role';

export const EVENT_TYPES: EventType[] = [
  'Webinar',
  'Info Session',
  'Virtual Open House',
  'Campus Visit',
  'Workshop',
];

export const PROGRAM_SUGGESTIONS: string[] = [
  'Online MBA',
  'MS in Data Science',
  'MS in Cybersecurity',
  'Master of Public Health',
  'BS in Computer Science',
  'Executive Leadership Certificate',
];

export const CHANNEL_SPECS: Record<ChannelId, ChannelSpec> = {
  google_search: {
    id: 'google_search',
    name: 'Google Search',
    category: 'paid',
    costPerRegistration: 55,
    headlineLimit: 30,
    descriptionLimit: 90,
    defaultShare: 0.3,
    tagline: 'High-intent search capture for prospective students actively researching programs.',
  },
  meta: {
    id: 'meta',
    name: 'Meta (Instagram & Facebook)',
    category: 'paid',
    costPerRegistration: 38,
    headlineLimit: 40,
    descriptionLimit: 125,
    defaultShare: 0.25,
    tagline: 'Visual awareness and lead generation among career-focused prospects.',
  },
  linkedin: {
    id: 'linkedin',
    name: 'LinkedIn Sponsored Content',
    category: 'paid',
    costPerRegistration: 68,
    headlineLimit: 70,
    descriptionLimit: 150,
    defaultShare: 0.3,
    tagline: 'Precision targeting by job title, industry, and years of experience.',
  },
  retargeting: {
    id: 'retargeting',
    name: 'Display & Social Retargeting',
    category: 'paid',
    costPerRegistration: 28,
    headlineLimit: 35,
    descriptionLimit: 90,
    defaultShare: 0.15,
    tagline: 'Re-engage recent program page visitors who have not yet registered.',
  },
  email: {
    id: 'email',
    name: 'Email Nurture Blast',
    category: 'owned',
    costPerRegistration: 8,
    headlineLimit: 60,
    descriptionLimit: 140,
    defaultShare: 0,
    tagline: 'Convert opted-in CRM inquiries using personalized event reminders.',
  },
  organic: {
    id: 'organic',
    name: 'Organic Social & Alumni',
    category: 'owned',
    costPerRegistration: 10,
    headlineLimit: 80,
    descriptionLimit: 160,
    defaultShare: 0,
    tagline: 'Low-cost amplification through university channels and alumni groups.',
  },
};

export const DEFAULT_BRIEF: EventBrief = {
  eventType: 'Webinar',
  program: 'Online MBA',
  title: 'Inside the Online MBA: Curriculum, Career Support & Live Q&A',
  dateTime: '2027-01-14T18:00',
  audience: 'Working professionals with 3–8 years of experience exploring flexible graduate business degrees',
  registrationGoal: 120,
  paidBudget: 4000,
};

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatEventDate(dateTime: string): string {
  if (!dateTime) return 'TBD';
  const parsed = new Date(dateTime);
  if (Number.isNaN(parsed.getTime())) return dateTime;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);
}

export function formatShortDate(dateTime: string): string {
  if (!dateTime) return 'TBD';
  const parsed = new Date(dateTime);
  if (Number.isNaN(parsed.getTime())) return dateTime;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
  }).format(parsed);
}
