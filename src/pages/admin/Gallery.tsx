import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, Card, ConfirmDialog, Field, Modal, PageHeader, Skeleton, inputClass } from '../../components/ui';
import { FileUploader } from '../../components/FileUploader';
import { apiGet, apiSend } from '../../lib/api';
import { uploadGalleryPhoto } from '../../lib/upload';
import type { UploadedFile } from '../../lib/upload';
import type { GalleryCategory, GalleryPhoto } from '../../lib/types';
import { useToast } from '../../contexts/ToastContext';
import { GalleryGrid, GALLERY_CATEGORIES } from '../../components/GalleryGrid';

const categoryField = (
  value: GalleryCategory,
  onChange: (value: GalleryCategory) => void,
) => (
  <div className="grid grid-cols-2 gap-2">
    {GALLERY_CATEGORIES.map(({ value: option, label }) => (
      <button
        key={option}
        type="button"
        onClick={() => onChange(option)}
        aria-pressed={value === option}
        className={`rounded-xl border p-3 text-left text-sm font-semibold transition ${
          value === option
            ? 'border-teal-600 bg-teal-600 text-white shadow-sm'
            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
        }`}
      >{label}</button>
    ))}
  </div>
);

export default function Gallery() {
  const toast = useToast();
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editing, setEditing] = useState<GalleryPhoto | null>(null);
  const [deleting, setDeleting] = useState<GalleryPhoto | null>(null);
  const [busy, setBusy] = useState(false);

  // Upload form state
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState<GalleryCategory>('events');
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [formError, setFormError] = useState('');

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

  const openUpload = () => {
    setTitle('');
    setCaption('');
    setCategory('events');
    setFiles([]);
    setFormError('');
    setUploadOpen(true);
  };

  const openEdit = (photo: GalleryPhoto) => {
    setEditing(photo);
    setTitle(photo.title);
    setCaption(photo.caption);
    setCategory(photo.category);
    setFormError('');
  };

  const saveUpload = async () => {
    if (!title.trim()) { setFormError('Please give the photo a title.'); return; }
    if (files.length === 0) { setFormError('Please add at least one photo.'); return; }
    setBusy(true); setFormError('');
    try {
      await apiSend('/api/gallery', 'POST', {
        title: title.trim(),
        caption: caption.trim(),
        category,
        photos: files.map((file) => ({ path: file.path, fileName: file.fileName, mimeType: file.mimeType, size: file.size })),
      });
      toast.push(files.length > 1 ? `${files.length} photos added to the gallery.` : 'Photo added to the gallery.', 'success');
      setUploadOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not add the photos.');
    } finally { setBusy(false); }
  };

  const saveEdit = async () => {
    if (!editing) return;
    if (!title.trim()) { setFormError('Please give the photo a title.'); return; }
    setBusy(true); setFormError('');
    try {
      await apiSend('/api/gallery', 'PUT', { id: editing.id, title: title.trim(), caption: caption.trim(), category });
      toast.push('Photo updated.', 'success');
      setEditing(null);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not update the photo.');
    } finally { setBusy(false); }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await apiSend('/api/gallery', 'DELETE', { id: deleting.id });
      toast.push('Photo deleted.', 'success');
      setDeleting(null);
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not delete the photo.', 'error');
    } finally { setBusy(false); }
  };

  if (loading) return <div><Skeleton className="mb-5 h-12 w-56" /><div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4"><Skeleton className="aspect-square rounded-[24px]" /><Skeleton className="aspect-square rounded-[24px]" /><Skeleton className="aspect-square rounded-[24px]" /><Skeleton className="aspect-square rounded-[24px]" /></div></div>;
  if (error) return <Card className="p-6"><p className="font-bold text-rose-700 dark:text-rose-300">We could not load the gallery</p><p className="mt-1 text-sm">{error}</p><Button className="mt-4" size="sm" onClick={() => void load()}>Try again</Button></Card>;

  return (
    <section aria-label="Gallery management">
      <PageHeader
        title="Gallery"
        subtitle="Upload photos for trainees to view, and manage captions and categories."
        action={<Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={openUpload}>Upload photos</Button>}
      />
      <GalleryGrid photos={photos} onEdit={openEdit} onDelete={setDeleting} />

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload photos" size="lg"
        footer={<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setUploadOpen(false)} disabled={busy}>Cancel</Button>
          <Button onClick={() => void saveUpload()} loading={busy}>Add to gallery</Button>
        </div>}>
        <div className="space-y-4">
          <Field label="Title" required>
            <input className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Annual day celebration" />
          </Field>
          <Field label="Caption">
            <textarea className={`${inputClass} min-h-20`} value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="Short description shown below the photo (optional)" />
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">Category <span className="text-rose-500">*</span></p>
            {categoryField(category, setCategory)}
          </div>
          <Field label="Photos" required>
            <FileUploader
              upload={(file, onProgress) => uploadGalleryPhoto(file, onProgress)}
              onChange={setFiles}
              label="Add photos"
              hint="Images only, up to 10 MB each. You can select multiple photos at once — the title, caption and category above will apply to all of them."
            />
          </Field>
          {formError ? <p role="alert" className="text-sm font-medium text-rose-600">{formError}</p> : null}
        </div>
      </Modal>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title="Edit photo" size="lg"
        footer={<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button>
          <Button onClick={() => void saveEdit()} loading={busy}>Save changes</Button>
        </div>}>
        <div className="space-y-4">
          <Field label="Title" required>
            <input className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} />
          </Field>
          <Field label="Caption">
            <textarea className={`${inputClass} min-h-20`} value={caption} onChange={(event) => setCaption(event.target.value)} />
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">Category <span className="text-rose-500">*</span></p>
            {categoryField(category, setCategory)}
          </div>
          {formError ? <p role="alert" className="text-sm font-medium text-rose-600">{formError}</p> : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this photo?"
        message={deleting ? `"${deleting.title}" will be removed from the gallery for everyone.` : ''}
        confirmLabel="Delete photo"
        danger
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleting(null)}
      />
    </section>
  );
}
