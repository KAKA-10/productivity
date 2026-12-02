import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { canReviewAudits, isSuperAdmin } from '@/lib/roles';
import { resolveWorkspaceBranch } from '@/lib/workspace-access';

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!canReviewAudits(session)) return NextResponse.json({ error: 'Administrator access required' }, { status: 403 });

  const requestedBranchId = request.headers.get('x-todomu-branch');
  const branch = isSuperAdmin(session) && requestedBranchId
    ? await resolveWorkspaceBranch(session, requestedBranchId)
    : null;
  if (isSuperAdmin(session) && requestedBranchId && !branch) {
    return NextResponse.json({ error: 'Choose an active client branch' }, { status: 400 });
  }

  const submissions = await prisma.clientOshAuditSubmission.findMany({
    where: {
      status: { not: 'draft' },
      ...(branch ? { branchId: branch.id } : {}),
    },
    orderBy: [{ submittedAt: 'desc' }, { updatedAt: 'desc' }],
    select: {
      id: true,
      reference: true,
      status: true,
      cycleYear: true,
      submittedAt: true,
      updatedAt: true,
      version: true,
      clientSignerName: true,
      signatureName: true,
      user: { select: { fullName: true, username: true } },
      organisation: { select: { name: true } },
      branch: { select: { name: true } },
    },
  });
  return NextResponse.json(submissions, { headers: { 'Cache-Control': 'private, no-store' } });
}
