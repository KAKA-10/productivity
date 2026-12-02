import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { canReviewAudits } from '@/lib/roles';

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
    select: { signatureData: true, signatureMimeType: true, signatureName: true, status: true },
  });
  if (!submission || submission.status === 'draft' || !submission.signatureData || !submission.signatureMimeType) {
    return NextResponse.json({ error: 'Submitted audit signature not found' }, { status: 404 });
  }

  return new Response(new Uint8Array(submission.signatureData), {
    headers: {
      'Content-Type': submission.signatureMimeType,
      'Content-Length': String(submission.signatureData.byteLength),
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(submission.signatureName ?? 'signature')}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
