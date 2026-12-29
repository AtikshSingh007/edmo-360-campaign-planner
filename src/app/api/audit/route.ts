import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingAccess } from '@/lib/auth';
import { readStore } from '@/lib/store';

export async function GET(request: NextRequest) {
  const { deniedResponse } = requireMarketingAccess(request, 'GET /api/audit');
  if (deniedResponse) return deniedResponse;

  const store = readStore();
  return NextResponse.json({ auditLog: store.auditLog });
}
