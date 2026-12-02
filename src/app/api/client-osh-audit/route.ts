import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { isClientAccount } from '@/lib/roles';
import {
  createClientOshResponses,
  getClientOshProgress,
  validateClientOshResponses,
} from '@/lib/client-osh-audit';
import { nextRef } from '@/lib/utils';
import { resolveWorkspaceBranch } from '@/lib/workspace-access';
import { getLocalPreviewClientOshAudit, saveLocalPreviewClientOshAudit } from '@/lib/local-preview';

const currentCycle = () => String(new Date().getFullYear());
const MAX_SIGNATURE_SIZE = 10 * 1024 * 1024;
const SIGNATURE_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const SUBMISSION_SELECT = {
  id: true,
  reference: true,
  userId: true,
  organisationId: true,
  branchId: true,
  status: true,
  responses: true,
  findings: true,
  cycleYear: true,
  clientSignerId: true,
  clientSignerName: true,
  clientSignerRole: true,
  clientAttestedAt: true,
  clientDeclaration: true,
  signatureMimeType: true,
  signatureName: true,
  version: true,
  submittedAt: true,
  reviewedAt: true,
  createdAt: true,
  updatedAt: true,
};

function isValidSignatureFile(mimeType: string, bytes: Uint8Array) {
  if (mimeType === 'application/pdf') return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  if (mimeType === 'image/png') return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (mimeType === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mimeType === 'image/webp') return String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  return false;
}

async function getSelectedSubmission(request: Request, session: NonNullable<Awaited<ReturnType<typeof getSession>>>) {
  const branch = await resolveWorkspaceBranch(session, request.headers.get('x-todomu-branch'));
  if (!branch) return { branch: null, submission: null };
  const cycleYear = currentCycle();
  let submission = await prisma.clientOshAuditSubmission.findUnique({
    where: { branchId_cycleYear: { branchId: branch.id, cycleYear } },
    select: SUBMISSION_SELECT,
  });
  if (!submission) {
    const count = await prisma.clientOshAuditSubmission.count();
    submission = await prisma.$transaction(async (transaction) => {
      const created = await transaction.clientOshAuditSubmission.create({
        data: {
          userId: session.id,
          organisationId: branch.organisationId,
          branchId: branch.id,
          cycleYear,
          reference: nextRef('CLIENTOSH', count),
        },
        select: SUBMISSION_SELECT,
      });
      await transaction.clientOshAuditVersion.create({
        data: {
          submissionId: created.id,
          version: 0,
          actorId: session.id,
          action: 'created',
          snapshot: JSON.stringify({ responses: {}, findings: {}, status: created.status }),
        },
      });
      return created;
    });
  }
  return { branch, submission };
}

function canUseClientAudit(session: NonNullable<Awaited<ReturnType<typeof getSession>>>) {
  return isClientAccount(session) && session.auditAccess;
}

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!isClientAccount(session)) return NextResponse.json({ error: 'Client account access required' }, { status: 403 });
  if (!session.auditAccess) return NextResponse.json({ error: 'Complete your audit registration payment to access this questionnaire.' }, { status: 402 });
  if (session.localAuthBypass) {
    return NextResponse.json(getLocalPreviewClientOshAudit(), { headers: { 'Cache-Control': 'private, no-store' } });
  }

  const { branch, submission } = await getSelectedSubmission(request, session);
  if (!branch) return NextResponse.json({ error: 'Choose an authorised client branch before opening the audit.' }, { status: 400 });
  if (!submission) return NextResponse.json({ error: 'Client audit could not be loaded.' }, { status: 500 });
  const validation = validateClientOshResponses(JSON.parse(submission.responses));
  if (!validation.responses) {
    return NextResponse.json({ error: 'Stored client audit responses are invalid.', details: validation.errors }, { status: 500 });
  }
  const responses = validation.responses;
  return NextResponse.json({
    id: submission.id,
    reference: submission.reference,
    status: submission.status,
    version: submission.version,
    cycleYear: submission.cycleYear,
    submittedAt: submission.submittedAt,
    updatedAt: submission.updatedAt,
    responses,
    findings: JSON.parse(submission.findings),
    progress: getClientOshProgress(responses),
    branch: { id: branch.id, name: branch.name, organisation: branch.organisation },
    signingUserName: session.fullName,
    clientSignerName: submission.clientSignerName,
    clientAttestedAt: submission.clientAttestedAt,
    clientDeclaration: submission.clientDeclaration,
    signatureName: submission.signatureName,
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!isClientAccount(session)) return NextResponse.json({ error: 'Client account access required' }, { status: 403 });
  if (!session.auditAccess) return NextResponse.json({ error: 'Complete your audit registration payment to access this questionnaire.' }, { status: 402 });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid audit responses.' }, { status: 400 });
  }
  const validation = validateClientOshResponses((body as Record<string, unknown>).responses);
  if (!validation.responses) {
    return NextResponse.json({ error: validation.errors[0] ?? 'Invalid audit responses.', details: validation.errors }, { status: 400 });
  }
  const encoded = JSON.stringify(validation.responses);
  if (encoded.length > 512_000) return NextResponse.json({ error: 'Audit responses are too large.' }, { status: 413 });
  if (session.localAuthBypass) {
    const updated = saveLocalPreviewClientOshAudit(validation.responses);
    return NextResponse.json({ ok: true, ...updated });
  }

  const { branch, submission } = await getSelectedSubmission(request, session);
  if (!branch) return NextResponse.json({ error: 'Choose an authorised client branch before saving.' }, { status: 400 });
  if (!submission) return NextResponse.json({ error: 'Audit submission not found.' }, { status: 404 });
  if (!['draft', 'returned'].includes(submission.status)) {
    return NextResponse.json({ error: 'Submitted audits cannot be edited until they are returned.' }, { status: 409 });
  }
  if (submission.responses === encoded && submission.status === 'draft') {
    return NextResponse.json({ ok: true, version: submission.version, updatedAt: submission.updatedAt });
  }

  const updated = await prisma.$transaction(async (transaction) => {
    const result = await transaction.clientOshAuditSubmission.update({
      where: { id: submission.id },
      data: {
        responses: encoded,
        status: 'draft',
        submittedAt: null,
        reviewedAt: null,
        clientSignerId: null,
        clientSignerName: null,
        clientSignerRole: null,
        clientAttestedAt: null,
        clientDeclaration: false,
        signatureData: null,
        signatureMimeType: null,
        signatureName: null,
        version: { increment: 1 },
      },
      select: { id: true, version: true, updatedAt: true, responses: true, findings: true, status: true },
    });
    await transaction.clientOshAuditVersion.create({
      data: {
        submissionId: submission.id,
        version: result.version,
        actorId: session.id,
        action: 'draft-save',
        snapshot: JSON.stringify({ responses: validation.responses, findings: JSON.parse(submission.findings), status: 'draft' }),
      },
    });
    return result;
  });
  return NextResponse.json({ ok: true, version: updated.version, updatedAt: updated.updatedAt });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!isClientAccount(session)) return NextResponse.json({ error: 'Only a client account can submit this audit.' }, { status: 403 });
  if (!canUseClientAudit(session)) return NextResponse.json({ error: 'Complete your audit registration payment before submitting.' }, { status: 402 });
  if (session.localAuthBypass) return NextResponse.json({ error: 'Audit submission is disabled in local preview mode.' }, { status: 501 });

  const form = await request.formData();
  const signerName = form.get('signerName');
  const declaration = form.get('declaration');
  const signature = form.get('signature');
  if (typeof signerName !== 'string' || signerName.trim().toLocaleLowerCase() !== session.fullName.trim().toLocaleLowerCase()) {
    return NextResponse.json({ error: 'Enter the name on your client account to confirm your identity.' }, { status: 400 });
  }
  if (declaration !== 'true') return NextResponse.json({ error: 'Confirm the declaration before submitting.' }, { status: 400 });
  if (!(signature instanceof File)) return NextResponse.json({ error: 'Upload a scanned signature before submitting.' }, { status: 400 });
  if (!SIGNATURE_TYPES.has(signature.type)) {
    return NextResponse.json({ error: 'Upload a signature as a PDF, JPEG, PNG or WebP file.' }, { status: 415 });
  }
  if (!signature.size || signature.size > MAX_SIGNATURE_SIZE) {
    return NextResponse.json({ error: 'Signature files must be between 1 byte and 10 MB.' }, { status: 413 });
  }
  const signatureBytes = new Uint8Array(await signature.arrayBuffer());
  if (!isValidSignatureFile(signature.type, signatureBytes)) {
    return NextResponse.json({ error: 'The file contents do not match the selected signature type.' }, { status: 415 });
  }

  const { branch, submission } = await getSelectedSubmission(request, session);
  if (!branch) return NextResponse.json({ error: 'Choose an authorised client branch before signing.' }, { status: 400 });
  if (!submission) return NextResponse.json({ error: 'Audit submission not found.' }, { status: 404 });
  if (!['draft', 'returned'].includes(submission.status)) {
    return NextResponse.json({ error: 'This audit is no longer available for client sign-off.' }, { status: 409 });
  }
  const validation = validateClientOshResponses(JSON.parse(submission.responses));
  if (!validation.responses) return NextResponse.json({ error: 'Complete the required workplace responses before submitting.' }, { status: 400 });
  const progress = getClientOshProgress(validation.responses);
  if (progress.completed !== progress.total) {
    return NextResponse.json({ error: `Complete all ${progress.total} sections before submitting (${progress.total - progress.completed} remaining).` }, { status: 400 });
  }

  const safeFileName = signature.name.replace(/[\\/\u0000-\u001f\u007f]/g, '_').slice(0, 180) || 'signature';
  const updated = await prisma.$transaction(async (transaction) => {
    const result = await transaction.clientOshAuditSubmission.update({
      where: { id: submission.id },
      data: {
        status: 'submitted',
        submittedAt: new Date(),
        reviewedAt: null,
        findings: '{}',
        clientSignerId: session.id,
        clientSignerName: session.fullName,
        clientSignerRole: session.role,
        clientAttestedAt: new Date(),
        clientDeclaration: true,
        signatureData: Buffer.from(signatureBytes),
        signatureMimeType: signature.type,
        signatureName: safeFileName,
        version: { increment: 1 },
      },
      select: { id: true, status: true, submittedAt: true, version: true, clientSignerName: true, clientAttestedAt: true },
    });
    await transaction.clientOshAuditVersion.create({
      data: {
        submissionId: submission.id,
        version: result.version,
        actorId: session.id,
        action: 'client-signed-submitted',
        snapshot: JSON.stringify({
          responses: validation.responses,
          status: 'submitted',
          clientSignerName: result.clientSignerName,
          clientAttestedAt: result.clientAttestedAt,
        }),
      },
    });
    return result;
  });
  return NextResponse.json({
    status: updated.status,
    submittedAt: updated.submittedAt,
    version: updated.version,
    clientSignerName: updated.clientSignerName,
    clientAttestedAt: updated.clientAttestedAt,
  });
}
