import { useEffect, useState } from 'react';
import { apiSend } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import type { EventItem } from '../../lib/types';
import { Button, Modal, inputClass } from '../../components/ui';

interface Trainee { id: string; full_name: string; username: string; roll_number?: string | null }

export function SpeakingScoreModal({ event, trainees, onClose, onSaved }: { event: EventItem | null; trainees: Trainee[]; onClose: () => void; onSaved: () => void | Promise<void> }) {
  const toast = useToast();
  const [scores, setScores] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!event) return;
    const nextScores: Record<string, number> = {};
    const nextNotes: Record<string, string> = {};
    trainees.forEach((trainee) => {
      const existing = (event.speech_scores || []).find((score) => score.trainee_id === trainee.id);
      nextScores[trainee.id] = existing?.points_awarded ?? 0;
      nextNotes[trainee.id] = existing?.notes || '';
    });
    setScores(nextScores);
    setNotes(nextNotes);
  }, [event, trainees]);
  if (!event) return null;
  const save = async () => {
    setBusy(true);
    try {
      await apiSend('/api/events?action=speech-score', 'POST', {
        speechId: event.id,
        records: trainees.map((trainee) => ({ trainee_id: trainee.id, points_awarded: scores[trainee.id] ?? 0, notes: notes[trainee.id] || '' })),
      });
      toast.push('Speaking Topic scores saved.', 'success');
      await onSaved();
      onClose();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : 'Could not save Speaking Topic scores.', 'error');
    } finally { setBusy(false); }
  };
  return <Modal open onClose={onClose} title={`Score Trainees (0–5 pts) — ${event.title}`} size="lg" footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={() => void save()} loading={busy}>Save Scores</Button></div>}>
    <div className="max-h-[65vh] space-y-3 overflow-y-auto">
      {trainees.map((trainee) => <div key={trainee.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{trainee.full_name}</p>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`Score for ${trainee.full_name}`}>
          {[0, 1, 2, 3, 4, 5].map((score) => <button key={score} type="button" aria-pressed={(scores[trainee.id] ?? 0) === score} onClick={() => setScores((current) => ({ ...current, [trainee.id]: score }))} className={`h-9 min-w-9 rounded-lg px-3 text-sm font-bold ${(scores[trainee.id] ?? 0) === score ? 'bg-[#146C38] text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>{score}</button>)}
        </div>
        <input className={`${inputClass} mt-2`} maxLength={500} value={notes[trainee.id] || ''} onChange={(change) => setNotes((current) => ({ ...current, [trainee.id]: change.target.value }))} placeholder="Optional short remark" aria-label={`Optional remark for ${trainee.full_name}`} />
      </div>)}
    </div>
  </Modal>;
}
