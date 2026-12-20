import { useEffect, useRef, useState } from 'react';
import { Heart, Pencil, Trash2, X } from 'lucide-react';
import type { GalleryCategory, GalleryPhoto } from '../lib/types';
import { useScrollLock } from '../lib/useScrollLock';
import { apiSend } from '../lib/api';
import { useToast } from '../contexts/ToastContext';

export const GALLERY_CATEGORIES: Array<{ value: GalleryCategory; label: string }> = [
  { value: 'events', label: 'Events' },
  { value: 'tasks', label: 'Tasks' },
  { value: 'debates', label: 'Debates' },
  { value: 'sessions', label: 'Sessions' },
];

const categoryLabel = (category: GalleryCategory) => GALLERY_CATEGORIES.find((c) => c.value === category)?.label || category;

export const DECK_TRANSFORMS = [
  { x: -56, y: 12, rotate: -12 },
  { x: -18, y: -8, rotate: -4 },
  { x: 20, y: -4, rotate: 5 },
  { x: 58, y: 14, rotate: 12 },
];

export function GalleryGrid({
  photos,
  onEdit,
  onDelete,
  showFilters = true,
  deck = false,
}: {
  photos: GalleryPhoto[];
  onEdit?: (photo: GalleryPhoto) => void;
  onDelete?: (photo: GalleryPhoto) => void;
  showFilters?: boolean;
  deck?: boolean;
}) {
  const toast = useToast();
  const [filter, setFilter] = useState<'all' | GalleryCategory>('all');
  const [selected, setSelected] = useState<GalleryPhoto | null>(null);
  const [deckOpen, setDeckOpen] = useState(false);
  const [likeOverrides, setLikeOverrides] = useState<Record<number, { count: number; liked: boolean }>>({});
  const likePending = useRef<Set<number>>(new Set());
  const visible = !showFilters || filter === 'all' ? photos : photos.filter((photo) => photo.category === filter);

  useScrollLock(Boolean(selected) || deckOpen);
  useEffect(() => {
    if (!selected && !deckOpen) return;
    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') { setSelected(null); setDeckOpen(false); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected, deckOpen]);

  const likeStateOf = (photo: GalleryPhoto) => likeOverrides[photo.id] ?? { count: photo.like_count ?? 0, liked: Boolean(photo.liked_by_me) };

  const toggleLike = async (photo: GalleryPhoto) => {
    if (likePending.current.has(photo.id)) return;
    likePending.current.add(photo.id);
    const previous = likeStateOf(photo);
    setLikeOverrides((current) => ({ ...current, [photo.id]: { count: Math.max(0, previous.count + (previous.liked ? -1 : 1)), liked: !previous.liked } }));
    try {
      const result = await apiSend<{ liked: boolean; like_count: number }>('/api/gallery?action=like', 'POST', { photoId: photo.id });
      setLikeOverrides((current) => ({ ...current, [photo.id]: { count: result.like_count, liked: result.liked } }));
    } catch {
      setLikeOverrides((current) => ({ ...current, [photo.id]: previous }));
      toast.push('Like save nahi ho saka. Dobara try karein.', 'error');
    } finally {
      likePending.current.delete(photo.id);
    }
  };

  const lightbox = selected ? (
    <div
      className="fixed inset-0 z-[130] flex flex-col items-center justify-center bg-black/90 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${selected.title} photo preview`}
      onClick={() => setSelected(null)}
    >
      <div className="relative inline-block max-w-full">
        <img
          src={selected.url}
          alt={selected.title}
          onClick={(eventClick) => { eventClick.stopPropagation(); if (deck) void toggleLike(selected); }}
          className={`block max-h-[78dvh] w-auto max-w-full rounded-[24px] object-contain ${deck ? 'cursor-pointer' : ''}`}
        />
        <button type="button" onClick={(eventClick) => { eventClick.stopPropagation(); setSelected(null); }} className="absolute left-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur transition hover:bg-black/60 active:scale-95" aria-label="Close preview">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="mt-3 w-full max-w-xl" onClick={(eventClick) => eventClick.stopPropagation()}>
        <div className="rounded-2xl border border-[#146C38]/30 bg-[#EFF8F1] px-4 py-3 text-left shadow-lg">
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#146C38]">{categoryLabel(selected.category)}</p>
          <p className="mt-0.5 font-bold text-slate-900">{selected.title}</p>
          {selected.caption ? <p className="mt-1 text-sm leading-relaxed text-slate-600">{selected.caption}</p> : null}
        </div>
        {deck ? (
          <div className="mt-2.5 text-center">
            <button type="button" onClick={() => void toggleLike(selected)} aria-pressed={likeStateOf(selected).liked} aria-label={likeStateOf(selected).liked ? 'Unlike this photo' : 'Like this photo'} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-white/20 active:scale-95">
              <Heart className={`h-4 w-4 ${likeStateOf(selected).liked ? 'fill-rose-500 text-rose-500' : ''}`} />
              {likeStateOf(selected).count}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  ) : null;

  if (deck) {
    return (
      <>
        {photos.length === 0 ? (
          <div className="rounded-[24px] border border-slate-200 bg-white p-10 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="font-bold text-slate-800 dark:text-slate-100">No photos yet</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Photos added by the Admin Officer will appear here.</p>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setDeckOpen(true)}
              className="relative mx-auto block h-[300px] w-full max-w-[420px] cursor-pointer sm:h-[350px]"
              aria-label={`Open gallery (${photos.length} photo${photos.length === 1 ? '' : 's'})`}
            >
              {photos.slice(0, 4).map((photo, index) => {
                const transform = DECK_TRANSFORMS[index];
                return (
                  <span
                    key={photo.id}
                    className="absolute left-1/2 top-1/2 w-[168px] rounded-[24px] bg-white p-2 shadow-[0_18px_40px_rgba(15,23,42,0.28)] ring-1 ring-slate-200 sm:w-[208px]"
                    style={{ transform: `translate(-50%, -50%) translate(${transform.x}px, ${transform.y}px) rotate(${transform.rotate}deg)`, zIndex: index + 1 }}
                  >
                    <img src={photo.url} alt={photo.title} loading="lazy" className="aspect-square w-full rounded-[18px] object-cover" />
                  </span>
                );
              })}
            </button>
            <p className="mt-1 text-center text-sm font-medium text-slate-500 dark:text-slate-400">Tap the stack to browse all photos</p>

            {deckOpen ? (
              <div className="fixed inset-0 z-[120] overflow-y-auto bg-[#f4f7f4]" role="dialog" aria-modal="true" aria-label="All gallery photos" onClick={() => setDeckOpen(false)}>
                <div className="sticky top-0 z-10 flex items-center justify-between bg-[#f4f7f4]/90 px-3 py-2.5 backdrop-blur" onClick={(eventClick) => eventClick.stopPropagation()}>
                  <span className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">Gallery</span>
                  <button type="button" onClick={() => setDeckOpen(false)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-100 active:scale-95" aria-label="Close gallery">
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <div className="mx-auto w-full max-w-4xl px-1.5 pb-3 pt-1.5 sm:px-2" onClick={(eventClick) => eventClick.stopPropagation()}>
                  <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2">
                    {photos.map((photo) => (
                      <div key={photo.id} className="min-w-0">
                        <div className="relative">
                          <button type="button" onClick={() => setSelected(photo)} className="block w-full cursor-pointer overflow-hidden rounded-[16px] sm:rounded-[20px]" aria-label={`View photo: ${photo.title}`}>
                            <img src={photo.url} alt={photo.title} loading="lazy" className="aspect-[3/4] w-full object-cover" />
                          </button>
                          <button
                            type="button"
                            onClick={(eventClick) => { eventClick.stopPropagation(); void toggleLike(photo); }}
                            aria-pressed={likeStateOf(photo).liked}
                            aria-label={likeStateOf(photo).liked ? `Unlike ${photo.title}` : `Like ${photo.title}`}
                            className="absolute bottom-1 right-1 inline-flex items-center gap-0.5 rounded-full bg-black/45 py-0.5 pl-1 pr-1.5 text-[10px] font-bold leading-none text-white shadow backdrop-blur transition hover:bg-black/60 active:scale-95"
                          >
                            <Heart className={`h-3 w-3 ${likeStateOf(photo).liked ? 'fill-rose-500 text-rose-500' : ''}`} />
                            {likeStateOf(photo).count}
                          </button>
                        </div>
                        <div className="mt-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900">
                          <p className="text-[9px] font-bold uppercase tracking-wide text-[#146C38]">{categoryLabel(photo.category)}</p>
                          <p className="truncate text-[11px] font-bold leading-tight text-slate-800 dark:text-slate-100" title={photo.title}>{photo.title}</p>
                          {photo.caption ? <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-500 dark:text-slate-400">{photo.caption}</p> : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </>
        )}
        {lightbox}
      </>
    );
  }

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
                <button
                  type="button"
                  onClick={(eventClick) => { eventClick.stopPropagation(); void toggleLike(photo); }}
                  aria-pressed={likeStateOf(photo).liked}
                  aria-label={likeStateOf(photo).liked ? `Unlike ${photo.title}` : `Like ${photo.title}`}
                  className="absolute bottom-2 right-2 inline-flex items-center gap-0.5 rounded-full bg-black/45 py-0.5 pl-1 pr-1.5 text-[10px] font-bold leading-none text-white shadow backdrop-blur transition hover:bg-black/60 active:scale-95"
                >
                  <Heart className={`h-3 w-3 ${likeStateOf(photo).liked ? 'fill-rose-500 text-rose-500' : ''}`} />
                  {likeStateOf(photo).count}
                </button>
              </div>
              <div className="p-3 sm:p-4">
                <div className="rounded-2xl border border-slate-200 px-3 py-2.5 dark:border-slate-700">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-sm font-bold text-slate-900 dark:text-slate-50" title={photo.title}>{photo.title}</p>
                    <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-[#146C38] dark:bg-emerald-950/50 dark:text-emerald-300">{categoryLabel(photo.category)}</span>
                  </div>
                  {photo.caption ? <p className="mt-1 line-clamp-2 text-sm leading-snug text-slate-500 dark:text-slate-400">{photo.caption}</p> : null}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {lightbox}
    </>
  );
}
