'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { ArrowLeft, CheckCheck, Download, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { CLIENT_OSH_SECTIONS, type ClientOshResponses } from '@/lib/client-osh-audit';
import { strictApi } from '@/lib/strict-api';

type ReviewSubmission = {
  id: string;
  reference: string;
  status: string;
  cycleYear: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  version: number;
  responses: ClientOshResponses;
  findings: Record<string, string>;
  progress: { completed: number; total: number; percent: number };
  clientSignerName: string | null;
  clientSignerRole: string | null;
  clientAttestedAt: string | null;
  signatureName: string | null;
  user: { fullName: string; username: string };
  organisation: { name: string };
  branch: { name: string };
};

export default function ClientOshAuditReviewPage() {
  const params = useParams<{ id: string }>();
  const [submission, setSubmission] = useState<ReviewSubmission | null>(null);
  const [findings, setFindings] = useState<Record<string, string>>({});
  const [returnNote, setReturnNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const current = await strictApi<ReviewSubmission>(`/api/admin/client-osh-audits/${params.id}`);
      setSubmission(current);
      setFindings(current.findings || {});
      setReturnNote(current.findings?.__returnNote || '');
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load this client audit.');
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => { void load(); }, [load]);

  const incompleteFindings = useMemo(
    () => CLIENT_OSH_SECTIONS.filter((section) => !findings[section.id]?.trim()).length,
    [findings],
  );
  const setFinding = (sectionId: string, value: string) => {
    setFindings((current) => ({ ...current, [sectionId]: value }));
  };

  const performAction = async (action: 'start-review' | 'save-findings' | 'approve' | 'return') => {
    if (!submission) return;
    if (action === 'return' && returnNote.trim().length < 8) {
      toast.error('Add a return note with at least 8 characters.');
      return;
    }
    if (action === 'approve' && incompleteFindings) {
      toast.error(`Record a finding or “No finding” for each section (${incompleteFindings} remaining).`);
      return;
    }
    setBusy(true);
    try {
      const result = await strictApi<{ status: string; version: number; findings: Record<string, string> }>(`/api/admin/client-osh-audits/${submission.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action, findings, returnNote }),
      });
      setSubmission((current) => current ? { ...current, status: result.status, version: result.version } : current);
      setFindings(result.findings || findings);
      toast.success(action === 'start-review' ? 'Review started' : action === 'save-findings' ? 'Findings saved' : action === 'approve' ? 'Audit approved' : 'Audit returned for revision');
      if (action === 'approve' || action === 'return') await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Unable to update this review.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="space-y-5"><Skeleton className="h-10 w-72" /><Skeleton className="h-40 rounded-2xl" /><Skeleton className="h-96 rounded-2xl" /></div>;
  if (error || !submission) {
    return (
      <div className="space-y-5">
        <p role="alert" className="rounded-xl border border-clay-200 bg-clay-50 p-4 text-sm text-clay-700">{error || 'Submission not found'}</p>
        <Link href="/app/admin/audits"><Button variant="secondary"><ArrowLeft className="h-4 w-4" /> Back to submissions</Button></Link>
      </div>
    );
  }

  const canReview = ['submitted', 'in_review'].includes(submission.status);
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration · Client OSH review"
        title={submission.reference}
        description={`${submission.organisation.name} · ${submission.branch.name} · ${submission.user.fullName} (@${submission.user.username})`}
        actions={
          <>
            <Link href="/app/admin/audits"><Button variant="ghost"><ArrowLeft className="h-4 w-4" /> All submissions</Button></Link>
            <a href={`/api/admin/client-osh-audits/${submission.id}/download`}><Button variant="secondary"><Download className="h-4 w-4" /> Download PDF</Button></a>
          </>
        }
      />
      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Submission status</p>
          <div className="mt-2 flex items-center gap-2"><Badge tone={submission.status}>{submission.status.replaceAll('_', ' ')}</Badge><span className="text-sm text-slate-500">Cycle {submission.cycleYear} · version {submission.version}</span></div>
          <p className="mt-2 text-sm text-slate-600">{submission.progress.completed} / {submission.progress.total} required sections complete · {submission.submittedAt ? `Submitted ${new Date(submission.submittedAt).toLocaleString()}` : 'Submission date unavailable'}</p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Client declaration and signature</p>
          <p className="mt-2 text-sm font-semibold text-slate-800">{submission.clientSignerName ?? 'Not signed'}{submission.clientSignerRole ? ` · ${submission.clientSignerRole.replaceAll('_', ' ')}` : ''}</p>
          <p className="text-sm text-slate-500">{submission.clientAttestedAt ? new Date(submission.clientAttestedAt).toLocaleString() : 'No signature time recorded'}</p>
          {submission.signatureName ? <a className="mt-2 inline-flex text-sm font-semibold text-forest-700 hover:text-forest-900" href={`/api/admin/client-osh-audits/${submission.id}/signature`}>Download scanned signature: {submission.signatureName}</a> : <p className="mt-2 text-sm text-clay-700">Scanned signature is missing.</p>}
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3"><ShieldCheck className="h-5 w-5 text-forest-700" /><div><h2 className="font-bold capitalize">{submission.status.replaceAll('_', ' ')}</h2><p className="text-xs text-slate-500">Review the submitted responses and record a finding for each section before approval.</p></div></div>
          <div className="flex flex-wrap gap-2">
            {submission.status === 'submitted' ? <Button disabled={busy} onClick={() => void performAction('start-review')}><ShieldCheck className="h-4 w-4" /> Start review</Button> : null}
            {submission.status === 'in_review' ? <>
              <Button disabled={busy} variant="secondary" onClick={() => void performAction('save-findings')}>Save findings</Button>
              <Button disabled={busy || incompleteFindings > 0} onClick={() => void performAction('approve')}><CheckCheck className="h-4 w-4" /> Approve</Button>
            </> : null}
          </div>
        </div>
        {submission.status === 'returned' && findings.__returnNote ? <p className="mt-4 rounded-lg bg-safety-50 p-3 text-sm text-safety-900"><strong>Previous return note:</strong> {findings.__returnNote}</p> : null}
      </section>

      {CLIENT_OSH_SECTIONS.map((section) => (
        <section key={section.id} className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-4"><h2 className="font-bold text-ink">{section.title}</h2><p className="mt-1 text-sm text-slate-500">{section.description}</p></div>
          <div className="grid gap-4 sm:grid-cols-2">
            {section.fields.map((field) => {
              const value = submission.responses[section.id]?.fields[field.key] ?? '';
              const choice = field.options?.find((option) => option.value === value);
              return <div key={field.key}><p className="text-xs font-semibold text-slate-500">{field.label}</p><p className="mt-1 whitespace-pre-wrap text-sm text-ink">{choice?.label ?? (value || 'Not provided')}</p></div>;
            })}
          </div>
          {submission.responses[section.id]?.notes ? <p className="mt-4 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm"><strong>Section notes:</strong> {submission.responses[section.id].notes}</p> : null}
          {canReview ? <Field label="Reviewer finding" className="mt-4"><Textarea maxLength={4000} value={findings[section.id] ?? ''} onChange={(event) => setFinding(section.id, event.target.value)} placeholder="Enter findings or write “No finding”." /></Field> : findings[section.id] ? <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm"><strong>Reviewer finding:</strong> {findings[section.id]}</p> : null}
        </section>
      ))}

      {submission.status === 'in_review' ? (
        <section className="rounded-2xl border border-clay-200 bg-clay-50 p-5">
          <Field label="Reason for returning this audit to the client">
            <Textarea maxLength={2000} value={returnNote} onChange={(event) => setReturnNote(event.target.value)} />
          </Field>
          <Button className="mt-3" variant="secondary" disabled={busy || returnNote.trim().length < 8} onClick={() => void performAction('return')}>Return for revision</Button>
        </section>
      ) : null}
    </div>
  );
}
