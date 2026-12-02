import { notFound } from 'next/navigation';
import { ClientOshAuditPage } from '@/components/client-osh-audit-page';
import InternalOshAuditPage from '@/components/internal-osh-audit-page';
import { getSession } from '@/lib/auth';
import { canAccessInternalAudit, isClientAccount } from '@/lib/roles';

export default async function OshAuditPage() {
  const session = await getSession();
  if (!session) notFound();
  if (isClientAccount(session)) return <ClientOshAuditPage />;
  if (canAccessInternalAudit(session)) return <InternalOshAuditPage />;
  notFound();
}
