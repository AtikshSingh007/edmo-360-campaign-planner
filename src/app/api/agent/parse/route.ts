import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { parseAgentCommand, ParsedAgentIntent } from '@/lib/agent-parser';
import { requireMarketingAccess } from '@/lib/auth';
import { DEFAULT_BRIEF, EVENT_TYPES } from '@/lib/constants';
import { EventType } from '@/lib/types';

const requestSchema = z.object({
  message: z.string().trim().min(1, 'Message is required.').max(500),
});

interface RawLlmIntent {
  type?: string;
  summary?: string;
  brief?: {
    eventType?: string;
    program?: string;
    title?: string;
    dateTime?: string;
    audience?: string;
    registrationGoal?: number;
    paidBudget?: number;
  };
}

function normalizeEventType(raw?: string): EventType {
  if (!raw) return DEFAULT_BRIEF.eventType;
  const match = EVENT_TYPES.find((t) => t.toLowerCase() === raw.trim().toLowerCase());
  return match ?? DEFAULT_BRIEF.eventType;
}

function sanitizeIntent(raw: RawLlmIntent, originalMessage: string): ParsedAgentIntent {
  const allowedTypes = new Set(['plan_brief', 'approve_plan', 'launch', 'status', 'unknown']);
  const type = raw.type && allowedTypes.has(raw.type)
    ? (raw.type as ParsedAgentIntent['type'])
    : null;

  if (!type) {
    return parseAgentCommand(originalMessage);
  }

  if (type !== 'plan_brief') {
    return {
      type,
      summary:
        typeof raw.summary === 'string' && raw.summary.trim()
          ? raw.summary.trim()
          : parseAgentCommand(originalMessage).summary,
    };
  }

  const program =
    typeof raw.brief?.program === 'string' && raw.brief.program.trim().length >= 2
      ? raw.brief.program.trim().slice(0, 120)
      : DEFAULT_BRIEF.program;
  const eventType = normalizeEventType(raw.brief?.eventType);
  const paidBudget =
    typeof raw.brief?.paidBudget === 'number' && Number.isFinite(raw.brief.paidBudget) && raw.brief.paidBudget >= 0
      ? Math.min(1000000, Math.round(raw.brief.paidBudget))
      : DEFAULT_BRIEF.paidBudget;
  const registrationGoal =
    typeof raw.brief?.registrationGoal === 'number' &&
    Number.isFinite(raw.brief.registrationGoal) &&
    raw.brief.registrationGoal >= 5
      ? Math.min(50000, Math.round(raw.brief.registrationGoal))
      : Math.max(40, Math.round(paidBudget / 35));
  const dateTime =
    typeof raw.brief?.dateTime === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw.brief.dateTime.trim())
      ? raw.brief.dateTime.trim().slice(0, 16)
      : DEFAULT_BRIEF.dateTime;
  const title =
    typeof raw.brief?.title === 'string' && raw.brief.title.trim().length >= 3
      ? raw.brief.title.trim().slice(0, 160)
      : `Inside the ${program}: Live ${eventType} & Q&A`;
  const audience =
    typeof raw.brief?.audience === 'string' && raw.brief.audience.trim().length >= 5
      ? raw.brief.audience.trim().slice(0, 300)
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
    summary:
      typeof raw.summary === 'string' && raw.summary.trim()
        ? raw.summary.trim()
        : `Draft brief for ${program} ${eventType} on ${dateTime.slice(0, 10)} with $${paidBudget.toLocaleString()} paid budget (goal: ${registrationGoal} registrations).`,
  };
}

export async function POST(request: NextRequest) {
  const { deniedResponse } = await requireMarketingAccess(request, 'POST /api/agent/parse');
  if (deniedResponse) return deniedResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Message is required.' }, { status: 400 });
  }

  const message = parsed.data.message;
  const localIntent = parseAgentCommand(message);

  // Use local parsing for simple status checks or when LLM is not configured.
  const llmEnabled =
    process.env.TEXT_GENERATOR_PROVIDER === 'llm' && Boolean(process.env.LLM_API_KEY);
  if (!llmEnabled || localIntent.type === 'status') {
    return NextResponse.json({ intent: localIntent, source: 'local' as const });
  }

  const baseUrl = (process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.LLM_MODEL ?? 'gpt-4o-mini';

  const systemPrompt = `You are the command parser for Connected University's EDMO 360 Campaign Planner.
Classify the user's message into one intent type: "plan_brief", "approve_plan", "launch", "status", or "unknown".
Allowed eventType values: ${EVENT_TYPES.join(', ')}.
Respond strictly with a JSON object matching:
{
  "type": "plan_brief" | "approve_plan" | "launch" | "status" | "unknown",
  "summary": "one short sentence describing the proposed action",
  "brief": { // only when type is "plan_brief"
    "eventType": "Webinar",
    "program": "Online MBA",
    "title": "short event title",
    "dateTime": "YYYY-MM-DDTHH:mm", // default year 2027, time 18:00 if unspecified
    "audience": "short target audience description",
    "registrationGoal": 120,
    "paidBudget": 4000
  }
}`;

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: message },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      return NextResponse.json({ intent: localIntent, source: 'local' as const });
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      return NextResponse.json({ intent: localIntent, source: 'local' as const });
    }

    const rawIntent = JSON.parse(content) as RawLlmIntent;
    const intent = sanitizeIntent(rawIntent, message);
    return NextResponse.json({ intent, source: 'llm' as const });
  } catch {
    return NextResponse.json({ intent: localIntent, source: 'local' as const });
  }
}
