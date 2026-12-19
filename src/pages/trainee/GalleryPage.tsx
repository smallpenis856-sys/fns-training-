import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Skeleton } from '../../components/ui';
import { GalleryGrid } from '../../components/GalleryGrid';
import { apiGet } from '../../lib/api';
import type { GalleryPhoto } from '../../lib/types';

export default function GalleryPage() {
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const result = await apiGet<{ photos: GalleryPhoto[] }>('/api/gallery');
      setPhotos(result.photos || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the gallery.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (loading) return <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4"><Skeleton className="aspect-square rounded-[24px]" /><Skeleton className="aspect-square rounded-[24px]" /><Skeleton className="aspect-square rounded-[24px]" /><Skeleton className="aspect-square rounded-[24px]" /></div>;
  if (error) return <Card className="p-6"><p className="font-bold text-rose-700 dark:text-rose-300">We could not load the gallery</p><p className="mt-1 text-sm">{error}</p><Button className="mt-4" size="sm" onClick={() => void load()}>Try again</Button></Card>;

  return (
    <section aria-label="Gallery">
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Gallery</h1>
      <p className="mb-5 mt-1 text-sm text-slate-500 dark:text-slate-400">Photos from events, tasks, debates and sessions.</p>
      <GalleryGrid photos={photos} />
    </section>
  );
}
