import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { canReviewAudits } from '@/lib/roles';
import { CLIENT_OSH_SECTIONS, getClientOshProgress, type ClientOshResponses } from '@/lib/client-osh-audit';
import { buildPdfDocument } from '@/lib/pdf';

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
      reference: true,
      status: true,
      cycleYear: true,
      responses: true,
      findings: true,
      submittedAt: true,
      clientSignerName: true,
      clientSignerRole: true,
      clientDeclaration: true,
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
  const progress = getClientOshProgress(responses);
  const lines = [
    `Reference: ${submission.reference}`,
    `Status: ${submission.status}`,
    `Cycle year: ${submission.cycleYear}`,
    `Organisation: ${submission.organisation.name}`,
    `Branch: ${submission.branch.name}`,
    `Prepared by: ${submission.user.fullName} (@${submission.user.username})`,
    `Progress: ${progress.completed}/${progress.total} sections (${progress.percent}%)`,
    `Submitted: ${submission.submittedAt?.toLocaleString() ?? 'Not recorded'}`,
    `Client signer: ${submission.clientSignerName ?? 'Not recorded'}`,
    `Signer role: ${submission.clientSignerRole ?? 'Not recorded'}`,
    `Declaration confirmed: ${submission.clientDeclaration ? 'Yes' : 'No'}`,
    `Signed at: ${submission.clientAttestedAt?.toLocaleString() ?? 'Not recorded'}`,
    `Signature file: ${submission.signatureName ?? 'Not attached'}`,
    '',
  ];
  for (const section of CLIENT_OSH_SECTIONS) {
    lines.push(section.title.toUpperCase(), section.description);
    for (const field of section.fields) {
      const value = responses[section.id]?.fields[field.key];
      const option = field.options?.find((item) => item.value === value);
      lines.push(`${field.label}: ${option?.label ?? (value || 'Not provided')}`);
    }
    if (responses[section.id]?.notes) lines.push(`Notes: ${responses[section.id].notes}`);
    if (findings[section.id]) lines.push(`Reviewer finding: ${findings[section.id]}`);
    lines.push('');
  }

  const pdf = buildPdfDocument(`Client OSH Audit - ${submission.branch.name}`, lines, 'Confidential client workplace audit');
  return new Response(Buffer.from(pdf, 'ascii'), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${submission.reference}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
