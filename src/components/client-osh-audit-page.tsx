'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Clock3, FileText, Send, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Select, Textarea, TextInput } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import {
  CLIENT_OSH_SECTIONS,
  CLIENT_OSH_TABS,
  getClientOshProgress,
  isClientOshSectionComplete,
  type ClientOshResponses,
} from '@/lib/client-osh-audit';
import { activeWorkspaceHeaders, strictApi } from '@/lib/strict-api';

type ClientAudit = {
  id: string;
  reference: string;
  status: string;
  version: number;
  cycleYear: string;
  submittedAt: string | null;
  updatedAt: string;
  responses: ClientOshResponses;
  findings: Record<string, string>;
  progress: { completed: number; total: number; percent: number };
  branch: { id: string; name: string; organisation: string };
  signingUserName: string;
  clientSignerName: string | null;
  clientAttestedAt: string | null;
  clientDeclaration: boolean;
  signatureName: string | null;
  localPreview?: boolean;
};

function displayStatus(status: string) {
  return status.replaceAll('_', ' ');
}

export function ClientOshAuditPage() {
  const [submission, setSubmission] = useState<ClientAudit | null>(null);
  const [responses, setResponses] = useState<ClientOshResponses>({});
  const [activeTabId, setActiveTabId] = useState(CLIENT_OSH_TABS[0].id);
  const [activeSectionId, setActiveSectionId] = useState(CLIENT_OSH_TABS[0].sectionIds[0]);
  const [signerName, setSignerName] = useState('');
  const [declaration, setDeclaration] = useState(false);
  const [signature, setSignature] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saveMessage, setSaveMessage] = useState('All changes saved');
  const [error, setError] = useState('');
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const saveRevision = useRef(0);

  const load = useCallback(async () => {
    try {
      const current = await strictApi<ClientAudit>('/api/client-osh-audit');
      setSubmission(current);
      setResponses(current.responses);
      setSignerName(current.clientSignerName || current.signingUserName);
      setDeclaration(current.clientDeclaration);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load the workplace audit.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const editable = Boolean(submission && ['draft', 'returned'].includes(submission.status));
  const progress = useMemo(() => getClientOshProgress(responses), [responses]);
  const activeTab = CLIENT_OSH_TABS.find((tab) => tab.id === activeTabId) ?? CLIENT_OSH_TABS[0];
  const tabSections = CLIENT_OSH_SECTIONS.filter((section) => activeTab.sectionIds.includes(section.id));
  const activeSection = tabSections.find((section) => section.id === activeSectionId) ?? tabSections[0] ?? CLIENT_OSH_SECTIONS[0];
  const orderedSections = CLIENT_OSH_TABS.flatMap((tab) => tab.sectionIds)
    .map((id) => CLIENT_OSH_SECTIONS.find((section) => section.id === id))
    .filter((section) => section !== undefined);
  const activeSectionIndex = orderedSections.findIndex((section) => section.id === activeSection.id);
  const selectTab = (tabId: string) => {
    const tab = CLIENT_OSH_TABS.find((item) => item.id === tabId);
    if (!tab) return;
    setActiveTabId(tab.id);
    setActiveSectionId(tab.sectionIds[0]);
  };
  const selectSection = (sectionId: string) => {
    const tab = CLIENT_OSH_TABS.find((item) => item.sectionIds.includes(sectionId));
    if (!tab) return;
    setActiveTabId(tab.id);
    setActiveSectionId(sectionId);
  };
  const tabProgress = (tabId: string) => {
    const tab = CLIENT_OSH_TABS.find((item) => item.id === tabId);
    if (!tab) return { completed: 0, total: 0 };
    const sections = CLIENT_OSH_SECTIONS.filter((section) =>
      tab.sectionIds.includes(section.id) && section.fields.some((field) => field.required),
    );
    return {
      completed: sections.filter((section) => isClientOshSectionComplete(section, responses)).length,
      total: sections.length,
    };
  };
  const save = useCallback(async (snapshot: ClientOshResponses) => {
    const revision = ++saveRevision.current;
    setSaving(true);
    setSaveMessage('Saving changes…');
    const operation = saveQueue.current.then(async () => {
      const result = await strictApi<{ version: number; updatedAt: string }>('/api/client-osh-audit', {
        method: 'PATCH',
        body: JSON.stringify({ responses: snapshot }),
      });
      if (revision === saveRevision.current) {
        setSubmission((current) => current ? { ...current, version: result.version, updatedAt: result.updatedAt } : current);
        setSaving(false);
        setSaveMessage('All changes saved');
      }
    });
    saveQueue.current = operation.catch(() => undefined);
    try {
      await operation;
    } catch (reason) {
      if (revision === saveRevision.current) {
        setSaving(false);
        setSaveMessage('Changes not saved');
      }
      throw reason;
    }
  }, []);

  useEffect(() => {
    if (!editable || loading) return;
    const timeout = window.setTimeout(() => {
      void save(responses).catch(() => undefined);
    }, 700);
    return () => window.clearTimeout(timeout);
  }, [editable, loading, responses, save]);

  const updateField = (sectionId: string, fieldKey: string, value: string) => {
    setResponses((current) => ({
      ...current,
      [sectionId]: {
        fields: { ...current[sectionId]?.fields, [fieldKey]: value },
        notes: current[sectionId]?.notes ?? '',
      },
    }));
  };

  const updateNotes = (sectionId: string, value: string) => {
    setResponses((current) => ({
      ...current,
      [sectionId]: {
        fields: current[sectionId]?.fields ?? {},
        notes: value,
      },
    }));
  };

  const submit = async () => {
    if (!submission || !editable || progress.completed !== progress.total || !signature || !declaration) return;
    if (signature.size < 1 || signature.size > 10 * 1024 * 1024) {
      toast.error('The scanned signature must be between 1 byte and 10 MB.');
      return;
    }
    setSubmitting(true);
    try {
      await save(responses);
      const form = new FormData();
      form.append('signerName', signerName);
      form.append('declaration', String(declaration));
      form.append('signature', signature);
      const result = await fetch('/api/client-osh-audit', {
        method: 'POST',
        headers: activeWorkspaceHeaders(),
        body: form,
      });
      const payload = await result.json().catch(() => ({}));
      if (!result.ok) throw new Error(payload.error || 'Unable to submit the audit.');
      setSignature(null);
      toast.success('Workplace audit submitted for review.');
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Unable to submit the audit.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="space-y-5"><Skeleton className="h-10 w-72" /><Skeleton className="h-36 rounded-2xl" /><Skeleton className="h-96 rounded-2xl" /></div>;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Client workplace questionnaire"
        title="Workplace OSH assessment"
        description="Record workplace information, safety arrangements and priority improvements. Your responses save automatically."
      />
      {error ? <div role="alert" className="rounded-xl border border-clay-200 bg-clay-50 p-4 text-sm text-clay-700">{error}<Button size="sm" variant="ghost" className="ml-2" onClick={() => void load()}>Try again</Button></div> : null}
      {submission ? (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="rounded-xl bg-forest-50 p-3 text-forest-700"><ShieldCheck className="h-5 w-5" /></div>
                <div>
                  <p className="font-mono text-xs text-slate-400">{submission.reference} · {submission.cycleYear}</p>
                  <h2 className="mt-1 font-bold text-ink">{submission.branch.organisation} · {submission.branch.name}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2"><Badge tone={submission.status}>{displayStatus(submission.status)}</Badge><span className="text-xs text-slate-500">{submission.submittedAt ? `Submitted ${new Date(submission.submittedAt).toLocaleString()}` : 'Draft saved for this workplace.'}</span></div>
                </div>
              </div>
              <div className="min-w-[180px]">
                <div className="flex items-center justify-between text-xs"><span className="font-semibold text-slate-600">Completed sections</span><span className="font-bold text-forest-700">{progress.completed}/{progress.total}</span></div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-forest-600 transition-all" style={{ width: `${progress.percent}%` }} /></div>
                <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-400">{saving ? <Clock3 className="h-3 w-3" /> : <Check className="h-3 w-3" />}{saveMessage}</p>
              </div>
            </div>
            {submission.findings.__returnNote && ['returned', 'draft'].includes(submission.status) ? <p className="mt-4 rounded-xl border border-safety-200 bg-safety-50 p-3 text-sm text-safety-900"><strong>Reviewer feedback:</strong> {submission.findings.__returnNote}</p> : null}
            {['submitted', 'in_review'].includes(submission.status) ? <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">Your responses are locked while the Productivity team reviews them.</p> : null}
            {submission.status === 'approved' ? <p className="mt-4 rounded-xl bg-forest-50 p-3 text-sm font-medium text-forest-800">This assessment has been reviewed and approved.</p> : null}
            {submission.clientSignerName && submission.clientAttestedAt ? <p className="mt-4 rounded-xl bg-forest-50 p-3 text-sm text-forest-800">Submitted by {submission.clientSignerName} on {new Date(submission.clientAttestedAt).toLocaleString()}.</p> : null}
          </section>

          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-forest-700">Assessment sections</p>
                <p className="mt-1 text-xs text-slate-500">Move through the main topics and their subsections.</p>
              </div>
              <div className="flex items-center gap-3 md:min-w-56">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-forest-600 transition-all" style={{ width: `${progress.percent}%` }} />
                </div>
                <span className="text-xs font-bold tabular-nums text-forest-700">{progress.percent}%</span>
              </div>
            </div>
            <nav role="tablist" aria-label="Main audit topics" className="grid gap-2 sm:grid-cols-3">
              {CLIENT_OSH_TABS.map((tab) => {
                const counts = tabProgress(tab.id);
                const active = tab.id === activeTab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    id={`client-osh-main-tab-${tab.id}`}
                    role="tab"
                    aria-selected={active}
                    aria-controls="client-osh-subsections"
                    onClick={() => selectTab(tab.id)}
                    className={`rounded-xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-forest-100 ${active ? 'border-forest-300 bg-forest-50 text-forest-950' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                  >
                    <span className="block text-sm font-bold">{tab.title}</span>
                    <span className="mt-1 block text-[11px] text-slate-500">{counts.completed}/{counts.total} subsections complete</span>
                  </button>
                );
              })}
            </nav>
            <nav id="client-osh-subsections" role="tablist" aria-label={`${activeTab.title} subsections`} className="flex gap-2 overflow-x-auto border-b border-slate-200 pb-2">
              {tabSections.map((section, index) => {
                const active = section.id === activeSection.id;
                const complete = isClientOshSectionComplete(section, responses);
                return (
                  <button
                    key={section.id}
                    type="button"
                    id={`client-osh-subsection-tab-${section.id}`}
                    role="tab"
                    aria-selected={active}
                    aria-controls="client-osh-section-panel"
                    onClick={() => selectSection(section.id)}
                    className={`shrink-0 rounded-t-lg border-b-2 px-3 py-2 text-left text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-forest-100 ${active ? 'border-forest-700 text-forest-800' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
                  >
                    <span className="mr-1.5 font-mono text-[10px] text-slate-400">{index + 1}.</span>{section.title}
                    {complete ? <Check className="ml-1.5 inline h-3.5 w-3.5 text-forest-700" /> : null}
                  </button>
                );
              })}
            </nav>
          </section>

          <section key={activeSection.id} id="client-osh-section-panel" role="tabpanel" aria-labelledby={`client-osh-subsection-tab-${activeSection.id}`} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="mb-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-forest-700">{activeTab.title} · subsection {tabSections.findIndex((section) => section.id === activeSection.id) + 1} of {tabSections.length}</p>
                <h2 className="mt-1 text-lg font-bold text-ink">{activeSection.title}</h2>
                <p className="mt-1 text-sm text-slate-500">{activeSection.description}</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {activeSection.fields.map((field) => {
                  const value = responses[activeSection.id]?.fields[field.key] ?? '';
                  return (
                    <Field key={field.key} label={`${field.label}${field.required ? ' *' : ''}`} className={field.kind === 'textarea' ? 'sm:col-span-2' : undefined}>
                      {field.kind === 'choice' ? (
                        <Select required={field.required} disabled={!editable} value={value} onChange={(event) => updateField(activeSection.id, field.key, event.target.value)}>
                          <option value="">Choose a response…</option>
                          {field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </Select>
                      ) : field.kind === 'textarea' ? (
                        <Textarea required={field.required} disabled={!editable} maxLength={4000} value={value} onChange={(event) => updateField(activeSection.id, field.key, event.target.value)} />
                      ) : (
                        <TextInput
                          required={field.required}
                          disabled={!editable}
                          maxLength={field.kind === 'number' ? undefined : 500}
                          min={field.kind === 'number' ? '0' : undefined}
                          step={field.kind === 'number' ? '1' : undefined}
                          type={field.kind}
                          value={value}
                          onChange={(event) => updateField(activeSection.id, field.key, event.target.value)}
                        />
                      )}
                    </Field>
                  );
                })}
              </div>
              <Field label="Additional notes for this subsection" className="mt-4">
                <Textarea disabled={!editable} maxLength={4000} value={responses[activeSection.id]?.notes ?? ''} onChange={(event) => updateNotes(activeSection.id, event.target.value)} />
              </Field>
          </section>

          <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <Button
              variant="ghost"
              disabled={activeSectionIndex <= 0}
              onClick={() => selectSection(orderedSections[activeSectionIndex - 1].id)}
            >
              <ArrowLeft className="h-4 w-4" /> Previous subsection
            </Button>
            <p className="hidden text-xs text-slate-500 sm:block">Subsection {activeSectionIndex + 1} of {orderedSections.length}</p>
            <Button
              disabled={activeSectionIndex >= orderedSections.length - 1}
              onClick={() => selectSection(orderedSections[activeSectionIndex + 1].id)}
            >
              Next subsection <ArrowRight className="h-4 w-4" />
            </Button>
          </div>

          {editable ? (
            <section className="rounded-2xl border border-forest-200 bg-forest-50 p-5">
              <h2 className="font-bold text-forest-950">Client declaration and submission</h2>
              <p className="mt-1 text-sm text-forest-900">Confirm the completed assessment and attach a scanned signature before submitting it for review.</p>
              {submission.localPreview ? <p className="mt-3 rounded-xl border border-safety-200 bg-safety-50 p-3 text-sm text-safety-900">Preview mode: draft changes autosave in memory; final submission is disabled.</p> : null}
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Authorised representative’s full name">
                  <TextInput required maxLength={120} value={signerName} onChange={(event) => setSignerName(event.target.value)} />
                </Field>
                <Field label="Scanned signature">
                  <TextInput
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                    onChange={(event) => setSignature(event.target.files?.[0] ?? null)}
                  />
                  <span className="mt-1 block text-[11px] text-slate-500">{signature?.name ?? submission.signatureName ?? 'PDF, JPEG, PNG or WebP · 10 MB max'}</span>
                </Field>
              </div>
              <label className="mt-4 flex items-start gap-3 text-sm text-forest-950">
                <input className="mt-1 h-4 w-4 accent-forest-700" type="checkbox" checked={declaration} onChange={(event) => setDeclaration(event.target.checked)} />
                <span>I confirm that the information is accurate to the best of my knowledge and that I am authorised to submit this workplace assessment.</span>
              </label>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-forest-800">{progress.completed}/{progress.total} sections complete</p>
                <Button disabled={submitting || submission.localPreview || progress.completed !== progress.total || !signature || !declaration || !signerName.trim()} onClick={() => void submit()}>
                  <FileText className="h-4 w-4" />{submitting ? 'Submitting…' : <><Send className="h-4 w-4" />Submit for review</>}
                </Button>
              </div>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
