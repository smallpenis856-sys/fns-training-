import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Skeleton } from '../../components/ui';
import { DECK_TRANSFORMS, GalleryGrid } from '../../components/GalleryGrid';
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

  if (loading) return (
    <section aria-label="Gallery">
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Gallery</h1>
      <div className="relative mx-auto block h-[300px] w-full max-w-[420px] sm:h-[350px]" aria-hidden="true">
        {DECK_TRANSFORMS.map((transform, index) => (
          <span
            key={index}
            className="absolute left-1/2 top-1/2 w-[168px] rounded-[24px] bg-white p-2 shadow-[0_18px_40px_rgba(15,23,42,0.18)] ring-1 ring-slate-200 sm:w-[208px]"
            style={{ transform: `translate(-50%, -50%) translate(${transform.x}px, ${transform.y}px) rotate(${transform.rotate}deg)`, zIndex: index + 1 }}
          >
            <Skeleton className="aspect-square w-full rounded-[18px]" />
          </span>
        ))}
      </div>
      <Skeleton className="mx-auto mt-1 h-4 w-56 max-w-[75%] rounded-full" />
    </section>
  );
  if (error) return <Card className="p-6"><p className="font-bold text-rose-700 dark:text-rose-300">We could not load the gallery</p><p className="mt-1 text-sm">{error}</p><Button className="mt-4" size="sm" onClick={() => void load()}>Try again</Button></Card>;

  return (
    <section aria-label="Gallery">
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Gallery</h1>
      <GalleryGrid photos={photos} showFilters={false} deck />
    </section>
  );
}
