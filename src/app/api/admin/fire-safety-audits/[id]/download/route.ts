import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { canReviewAudits } from '@/lib/roles';
import {
  FIRE_EMPLOYER_FIELDS,
  FIRE_FURTHER_FIELDS,
  FIRE_PRIORITY_FIELDS,
  FIRE_SAFETY_SECTIONS,
  FIRE_WORKER_FIELDS,
  getFireSafetyAuditProgress,
  type FireAnswer,
} from '@/lib/fire-safety-audit';
import { buildPdfDocument } from '@/lib/pdf';

const CHOICE_LABELS: Record<string, string> = {
  yes: 'Yes',
  no: 'No',
  not_applicable: 'Not applicable',
  further_information: 'Further information required',
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!canReviewAudits(session)) return NextResponse.json({ error: 'Administrator access required' }, { status: 403 });

  const { id } = await context.params;
  const audit = await prisma.fireSafetyAudit.findUnique({
    where: { id },
    include: {
      organisation: { select: { name: true } },
      branch: { select: { name: true } },
      user: { select: { fullName: true, username: true } },
    },
  });
  if (!audit || audit.status !== 'submitted') {
    return NextResponse.json({ error: 'Submitted fire safety audit not found' }, { status: 404 });
  }

  const employer = JSON.parse(audit.employerDetails) as Record<string, string>;
  const workers = JSON.parse(audit.workersData) as Record<string, string>;
  const answers = JSON.parse(audit.checklistAnswers) as Record<string, FireAnswer>;
  const further = JSON.parse(audit.furtherInformation) as Record<string, string>;
  const progress = getFireSafetyAuditProgress(answers);
  const lines = [
    `Organisation: ${audit.organisation?.name ?? 'Not recorded'}`,
    `Branch: ${audit.branch?.name ?? 'Not recorded'}`,
    `Cycle year: ${audit.cycleYear}`,
    `Status: ${audit.status}`,
    `Submitted: ${audit.submittedAt?.toLocaleString() ?? 'Not recorded'}`,
    `Prepared by: ${audit.user.fullName} (@${audit.user.username})`,
    `Checklist completion: ${progress.completed}/${progress.total} (${progress.percent}%)`,
    '',
    'EMPLOYER / OCCUPIER DETAILS',
    ...FIRE_EMPLOYER_FIELDS.map((field) => `${field.label}: ${employer[field.key] || 'Not provided'}`),
    '',
    'WORKERS DATA',
    ...FIRE_WORKER_FIELDS.map((field) => `${field.label}: ${workers[field.key] || 'Not provided'}`),
    '',
  ];
  for (const section of FIRE_SAFETY_SECTIONS) {
    lines.push(section.title.toUpperCase(), section.description);
    for (const question of section.questions ?? []) {
      const answer = answers[question.key];
      lines.push(`${question.label}: ${answer?.choice ? CHOICE_LABELS[answer.choice] ?? answer.choice : 'Not answered'}`);
      if (answer?.narration) lines.push(`Notes: ${answer.narration}`);
    }
    lines.push('');
  }
  lines.push(
    'FURTHER INFORMATION',
    ...[...FIRE_FURTHER_FIELDS, ...FIRE_PRIORITY_FIELDS].map((field) => `${field.label}: ${further[field.key] || 'Not provided'}`),
  );
  const pdf = buildPdfDocument(`Fire Safety Audit - ${audit.branch?.name ?? 'Workplace'}`, lines, 'Confidential client fire safety audit');
  return new Response(Buffer.from(pdf, 'ascii'), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="fire-safety-audit-${audit.cycleYear}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
