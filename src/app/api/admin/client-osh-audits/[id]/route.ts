import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { canReviewAudits } from '@/lib/roles';
import { CLIENT_OSH_SECTIONS, getClientOshProgress, type ClientOshResponses } from '@/lib/client-osh-audit';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!canReviewAudits(session)) return NextResponse.json({ error: 'Administrator access required' }, { status: 403 });

  const { id } = await context.params;
  const submission = await prisma.clientOshAuditSubmission.findUnique({
    where: { id },
    select: {
      id: true,
      reference: true,
      status: true,
      cycleYear: true,
      submittedAt: true,
      reviewedAt: true,
      version: true,
      responses: true,
      findings: true,
      clientSignerName: true,
      clientSignerRole: true,
      clientAttestedAt: true,
      signatureName: true,
      user: { select: { fullName: true, username: true } },
      organisation: { select: { name: true } },
      branch: { select: { name: true } },
    },
  });
  if (!submission || submission.status === 'draft') {
    return NextResponse.json({ error: 'Submitted client audit not found' }, { status: 404 });
  }
  const responses = JSON.parse(submission.responses) as ClientOshResponses;
  const findings = JSON.parse(submission.findings) as Record<string, string>;
  return NextResponse.json({
    id: submission.id,
    reference: submission.reference,
    status: submission.status,
    cycleYear: submission.cycleYear,
    submittedAt: submission.submittedAt,
    reviewedAt: submission.reviewedAt,
    version: submission.version,
    responses,
    findings,
    progress: getClientOshProgress(responses),
    clientSignerName: submission.clientSignerName,
    clientSignerRole: submission.clientSignerRole,
    clientAttestedAt: submission.clientAttestedAt,
    signatureName: submission.signatureName,
    user: submission.user,
    organisation: submission.organisation,
    branch: submission.branch,
    sections: CLIENT_OSH_SECTIONS,
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!canReviewAudits(session)) return NextResponse.json({ error: 'Administrator access required' }, { status: 403 });

  const { id } = await context.params;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid review action' }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const action = input.action;
  const allowedActions = ['start-review', 'save-findings', 'return', 'approve'];
  if (typeof action !== 'string' || !allowedActions.includes(action)) {
    return NextResponse.json({ error: 'Unsupported review action' }, { status: 400 });
  }
  const submission = await prisma.clientOshAuditSubmission.findUnique({
    where: { id },
    select: { id: true, status: true, findings: true, responses: true },
  });
  if (!submission || submission.status === 'draft') {
    return NextResponse.json({ error: 'Submitted client audit not found' }, { status: 404 });
  }
  if (action === 'start-review' && !['submitted', 'in_review'].includes(submission.status)) {
    return NextResponse.json({ error: 'Only submitted audits can enter review' }, { status: 409 });
  }
  if (action === 'save-findings' && submission.status !== 'in_review') {
    return NextResponse.json({ error: 'Start the review before saving findings' }, { status: 409 });
  }
  if (action === 'return' && !['submitted', 'in_review'].includes(submission.status)) {
    return NextResponse.json({ error: 'Only submitted audits can be returned' }, { status: 409 });
  }
  if (action === 'approve' && submission.status !== 'in_review') {
    return NextResponse.json({ error: 'Start the review before approving an audit' }, { status: 409 });
  }

  const nextFindings = { ...JSON.parse(submission.findings) as Record<string, string> };
  if (input.findings && typeof input.findings === 'object' && !Array.isArray(input.findings)) {
    for (const [sectionId, finding] of Object.entries(input.findings)) {
      if (!CLIENT_OSH_SECTIONS.some((section) => section.id === sectionId)) {
        return NextResponse.json({ error: 'Unknown audit section in review findings' }, { status: 400 });
      }
      if (typeof finding !== 'string' || finding.length > 4000) {
        return NextResponse.json({ error: 'Review findings must be under 4,000 characters' }, { status: 400 });
      }
      nextFindings[sectionId] = finding.trim();
    }
  }
  if (action === 'return') {
    const returnNote = typeof input.returnNote === 'string' ? input.returnNote.trim() : '';
    if (returnNote.length < 8 || returnNote.length > 2000) {
      return NextResponse.json({ error: 'Provide a return note of at least 8 characters' }, { status: 400 });
    }
    nextFindings.__returnNote = returnNote;
  }
  if (action === 'approve') {
    const incomplete = CLIENT_OSH_SECTIONS.filter((section) => !nextFindings[section.id]);
    if (incomplete.length) {
      return NextResponse.json({ error: `Record a finding or “No finding” for each section (${incomplete.length} remaining)` }, { status: 400 });
    }
  }

  const status = action === 'start-review' || action === 'save-findings'
    ? 'in_review'
    : action === 'return'
      ? 'returned'
      : 'approved';
  const responses = JSON.parse(submission.responses) as ClientOshResponses;
  const updated = await prisma.$transaction(async (transaction) => {
    const result = await transaction.clientOshAuditSubmission.update({
      where: { id },
      data: {
        status,
        findings: JSON.stringify(nextFindings),
        reviewedAt: action === 'return' || action === 'approve' ? new Date() : null,
        version: { increment: 1 },
      },
      select: { id: true, status: true, version: true },
    });
    await transaction.clientOshAuditVersion.create({
      data: {
        submissionId: id,
        version: result.version,
        actorId: session.id,
        action: action === 'save-findings' ? 'findings-saved' : status,
        snapshot: JSON.stringify({ responses, findings: nextFindings, status }),
      },
    });
    return result;
  });
  return NextResponse.json({ id: updated.id, status: updated.status, version: updated.version, findings: nextFindings });
}
