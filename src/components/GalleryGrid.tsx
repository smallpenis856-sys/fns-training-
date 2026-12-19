import { useEffect, useState } from 'react';
import { Pencil, Trash2, X } from 'lucide-react';
import type { GalleryCategory, GalleryPhoto } from '../lib/types';
import { useScrollLock } from '../lib/useScrollLock';

export const GALLERY_CATEGORIES: Array<{ value: GalleryCategory; label: string }> = [
  { value: 'events', label: 'Events' },
  { value: 'tasks', label: 'Tasks' },
  { value: 'debates', label: 'Debates' },
  { value: 'sessions', label: 'Sessions' },
];

const categoryLabel = (category: GalleryCategory) => GALLERY_CATEGORIES.find((c) => c.value === category)?.label || category;

export function GalleryGrid({
  photos,
  onEdit,
  onDelete,
  showFilters = true,
}: {
  photos: GalleryPhoto[];
  onEdit?: (photo: GalleryPhoto) => void;
  onDelete?: (photo: GalleryPhoto) => void;
  showFilters?: boolean;
}) {
  const [filter, setFilter] = useState<'all' | GalleryCategory>('all');
  const [selected, setSelected] = useState<GalleryPhoto | null>(null);
  const visible = !showFilters || filter === 'all' ? photos : photos.filter((photo) => photo.category === filter);

  useScrollLock(Boolean(selected));
  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (keyEvent: KeyboardEvent) => { if (keyEvent.key === 'Escape') setSelected(null); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected]);

  return (
    <>
      {showFilters ? (
        <div className="inline-flex flex-wrap gap-1 rounded-full bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="Filter gallery by category">
          {([{ value: 'all', label: 'All' }, ...GALLERY_CATEGORIES] as const).map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${filter === value ? 'bg-teal-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}
            >{label}</button>
          ))}
        </div>
      ) : null}

      {visible.length === 0 ? (
        <div className="mt-5 rounded-[24px] border border-slate-200 bg-white p-10 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="font-bold text-slate-800 dark:text-slate-100">{photos.length === 0 ? 'No photos yet' : 'No photos in this category yet'}</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{photos.length === 0 ? 'Photos added by the Admin Officer will appear here.' : 'Try a different category.'}</p>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((photo) => (
            <article key={photo.id} className="overflow-hidden rounded-[24px] bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-white/10">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSelected(photo)}
                  className="block w-full cursor-pointer"
                  aria-label={`View photo: ${photo.title}`}
                >
                  <img src={photo.url} alt={photo.title} loading="lazy" className="aspect-square w-full object-cover" />
                </button>
                {onEdit || onDelete ? (
                  <div className="absolute right-2.5 top-2.5 flex gap-1.5">
                    {onEdit ? (
                      <button type="button" onClick={() => onEdit(photo)} aria-label={`Edit ${photo.title}`} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-slate-700 shadow transition hover:bg-white active:scale-95">
                        <Pencil className="h-4 w-4" />
                      </button>
                    ) : null}
                    {onDelete ? (
                      <button type="button" onClick={() => onDelete(photo)} aria-label={`Delete ${photo.title}`} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-rose-600 shadow transition hover:bg-white active:scale-95">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <div className="p-3 sm:p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-sm font-bold text-slate-900 dark:text-slate-50" title={photo.title}>{photo.title}</p>
                  <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-[#146C38] dark:bg-emerald-950/50 dark:text-emerald-300">{categoryLabel(photo.category)}</span>
                </div>
                {photo.caption ? <p className="mt-1 line-clamp-2 text-sm leading-snug text-slate-500 dark:text-slate-400">{photo.caption}</p> : null}
              </div>
            </article>
          ))}
        </div>
      )}

      {selected ? (
        <div
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-black/90 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${selected.title} photo preview`}
          onClick={() => setSelected(null)}
        >
          <button type="button" onClick={() => setSelected(null)} className="absolute right-4 top-4 z-10 rounded-full bg-white/10 p-3 text-white hover:bg-white/20" aria-label="Close preview">
            <X className="h-6 w-6" />
          </button>
          <img
            src={selected.url}
            alt={selected.title}
            onClick={(eventClick) => eventClick.stopPropagation()}
            className="max-h-[78dvh] w-auto max-w-full rounded-[24px] object-contain"
          />
          <div className="mt-4 max-w-xl text-center" onClick={(eventClick) => eventClick.stopPropagation()}>
            <p className="font-bold text-white">{selected.title}</p>
            <p className="mt-0.5 text-xs font-bold uppercase tracking-wide text-emerald-300">{categoryLabel(selected.category)}</p>
            {selected.caption ? <p className="mt-1.5 text-sm leading-relaxed text-white/80">{selected.caption}</p> : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
