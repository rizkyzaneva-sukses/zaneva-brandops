import { requireAuth } from '@/lib/auth';
import TvModeBoard from '@/components/tv/TvModeBoard';

export const dynamic = 'force-dynamic';

export default async function TvModePage() {
  await requireAuth();
  return <TvModeBoard />;
}
