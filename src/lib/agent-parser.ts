import { DEFAULT_BRIEF, EVENT_TYPES, PROGRAM_SUGGESTIONS } from './constants';
import { EventBrief, EventType } from './types';

export interface ParsedAgentIntent {
  type: 'plan_brief' | 'approve_plan' | 'launch' | 'status' | 'unknown';
  brief?: Partial<EventBrief>;
  summary: string;
}

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

/**
 * Parses plain-language agent prompts like:
 * "Plan a webinar for the Online MBA on Jan 14 with $4,000"
 */
export function parseAgentCommand(input: string): ParsedAgentIntent {
  const text = input.trim();
  const lower = text.toLowerCase();

  if (/\bapprove\s+(the\s+)?plan\b/.test(lower)) {
    return {
      type: 'approve_plan',
      summary: 'Approve the current selected campaign plan and generate draft assets.',
    };
  }

  if (/\blaunch\b/.test(lower)) {
    return {
      type: 'launch',
      summary: 'Launch all approved campaigns (requires confirmation and every asset approved).',
    };
  }

  if (/\bstatus\b|\bwhere are we\b|\bsummary\b/.test(lower)) {
    return {
      type: 'status',
      summary: 'Show current workflow progress and pending compliance checks.',
    };
  }

  const looksLikePlan = /\b(plan|create|draft|build|run|schedule)\b/.test(lower) || /\$\d/.test(text);
  if (!looksLikePlan) {
    return {
      type: 'unknown',
      summary:
        'Try something like: "Plan a webinar for the Online MBA on Jan 14 with $4,000", "Approve plan", or "Launch".',
    };
  }

  // Event type
  let eventType: EventType = DEFAULT_BRIEF.eventType;
  for (const candidate of EVENT_TYPES) {
    if (lower.includes(candidate.toLowerCase())) {
      eventType = candidate;
      break;
    }
  }

  // Program
  let program = DEFAULT_BRIEF.program;
  for (const p of PROGRAM_SUGGESTIONS) {
    if (lower.includes(p.toLowerCase())) {
      program = p;
      break;
    }
  }
  const forMatch = text.match(/\bfor\s+(?:the\s+)?([A-Za-z][A-Za-z\s&]{2,35}?)(?=\s+(?:on|with|targeting|for|at|goal)\b|[.,]|$)/i);
  if (forMatch && !PROGRAM_SUGGESTIONS.some((p) => p.toLowerCase() === program.toLowerCase() && lower.includes(p.toLowerCase()))) {
    program = forMatch[1].trim();
  }

  // Budget
  let paidBudget = DEFAULT_BRIEF.paidBudget;
  const budgetMatch = text.match(/\$\s*([\d,]+(?:\.\d+)?)/);
  if (budgetMatch) {
    const num = Number(budgetMatch[1].replace(/,/g, ''));
    if (!Number.isNaN(num) && num >= 0) {
      paidBudget = Math.round(num);
    }
  }

  // Registration goal
  let registrationGoal = Math.max(40, Math.round(paidBudget / 35));
  const goalMatch = text.match(/\b(?:goal|target)\s*(?:of\s*)?([\d,]+)\s*(?:registrations|regs|signups|attendees)?/i);
  if (goalMatch) {
    const num = Number(goalMatch[1].replace(/,/g, ''));
    if (!Number.isNaN(num) && num >= 5) {
      registrationGoal = Math.round(num);
    }
  }

  // Date
  let dateTime = DEFAULT_BRIEF.dateTime;
  const dateMatch = text.match(/\bon\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?/i);
  if (dateMatch) {
    const month = MONTH_MAP[dateMatch[1].toLowerCase()];
    const day = dateMatch[2].padStart(2, '0');
    const year = dateMatch[3] ?? '2027';
    if (month) {
      dateTime = `${year}-${month}-${day}T18:00`;
    }
  }

  const title = `Inside the ${program}: Live ${eventType} & Q&A`;
  const audience =
    program.toLowerCase().includes('mba') || program.toLowerCase().includes('executive')
      ? 'Working professionals exploring flexible graduate business education'
      : `Prospective ${program} students seeking career-aligned degree options`;

  return {
    type: 'plan_brief',
    brief: {
      eventType,
      program,
      title,
      dateTime,
      audience,
      registrationGoal,
      paidBudget,
    },
    summary: `Draft brief for ${program} ${eventType} on ${dateTime.slice(0, 10)} with $${paidBudget.toLocaleString()} paid budget (goal: ${registrationGoal} registrations).`,
  };
}
