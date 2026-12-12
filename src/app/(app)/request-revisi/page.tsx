import { requireAuth } from '@/lib/auth';
import RevisionRequestBoard from '@/components/revision/RevisionRequestBoard';

export default async function RequestRevisiPage() {
  const user = await requireAuth();
  return <RevisionRequestBoard user={user} />;
}
