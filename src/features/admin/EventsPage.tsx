import { useEffect, useState, type FormEvent } from 'react';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { fieldClass } from '../../components/fieldClass';
import type { MessageKey } from '../../i18n';
import { ApiError, api } from '../../services/api/client';
import { useAdminProfile } from './adminSession';

interface EventAdmin {
  id: string;
  name: string;
  description: string;
  status: string;
  numberOfQuestions: number;
  numberOfFinalQuestions: number;
  numberOfFinalists: number;
  languages: string[];
  createdAt: string;
  nextStatus: 'REGISTRATION_OPEN' | 'QUALIFYING_ACTIVE' | 'QUALIFYING_CLOSED' | null;
}

const NEXT_LABEL = {
  REGISTRATION_OPEN: 'admin.events.openRegistration',
  QUALIFYING_ACTIVE: 'admin.events.openQualifying',
  QUALIFYING_CLOSED: 'admin.events.closeQualifying',
} as const satisfies Record<string, MessageKey>;

const NEXT_CONFIRM = {
  REGISTRATION_OPEN: null,
  QUALIFYING_ACTIVE: 'admin.events.confirmOpen',
  QUALIFYING_CLOSED: 'admin.events.confirmClose',
} as const satisfies Record<string, MessageKey | null>;

export function EventsPage() {
  const { t, activeLocale } = useAppState();
  const profile = useAdminProfile();
  const superAdmin = profile.role === 'SUPER_ADMIN';
  const [event, setEvent] = useState<EventAdmin | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function load() {
    void api<EventAdmin[]>('/api/v1/admin/events').then((rows) => setEvent(rows[0] ?? null));
  }

  useEffect(load, []);

  async function save(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (!event) return;
    setError(null);
    const form = new FormData(formEvent.currentTarget);
    try {
      const updated = await api<EventAdmin>(`/api/v1/admin/events/${event.id}`, {
        method: 'PATCH',
        body: {
          name: String(form.get('name') ?? ''),
          description: String(form.get('description') ?? ''),
          numberOfQuestions: Number(form.get('numberOfQuestions')),
          numberOfFinalQuestions: Number(form.get('numberOfFinalQuestions')),
          numberOfFinalists: Number(form.get('numberOfFinalists')),
        },
      });
      setEvent(updated);
      setNotice(t('admin.saved'));
    } catch (caught) {
      setError(caught instanceof ApiError && caught.code === 'RULES_LOCKED' ? t('admin.events.locked') : t('admin.error'));
    }
  }

  async function transition() {
    if (!event?.nextStatus) return;
    const confirmKey = NEXT_CONFIRM[event.nextStatus];
    if (confirmKey && !window.confirm(t(confirmKey))) return;
    const updated = await api<EventAdmin>(`/api/v1/admin/events/${event.id}/transition`, {
      method: 'POST',
      body: { to: event.nextStatus },
    });
    setEvent(updated);
    setNotice(t('admin.saved'));
  }

  async function resetGame() {
    if (!event || pending) return;
    if (!window.confirm(t('admin.events.resetGameConfirm'))) return;
    setPending(true);
    setError(null);
    try {
      setEvent(await api<EventAdmin>(`/api/v1/admin/events/${event.id}/reset-game`, { method: 'POST', body: {} }));
      setNotice(t('admin.events.resetGameDone'));
    } catch {
      setError(t('admin.error'));
    } finally {
      setPending(false);
    }
  }

  async function resetFinal() {
    if (!event || pending) return;
    if (!window.confirm(t('admin.events.resetFinalConfirm'))) return;
    setPending(true);
    setError(null);
    try {
      await api(`/api/v1/admin/events/${event.id}/reset-final`, { method: 'POST', body: {} });
      const rows = await api<EventAdmin[]>('/api/v1/admin/events');
      setEvent(rows[0] ?? null);
      setNotice(t('admin.events.resetFinalDone'));
    } catch {
      setError(t('admin.error'));
    } finally {
      setPending(false);
    }
  }

  if (!event) return <p className="text-slate-300">{t('common.loading')}</p>;

  return (
    <div className="grid gap-5">
      <header>
        <h1 className="text-3xl font-extrabold">{t('admin.events.title')}</h1>
        <p className="mt-2 text-slate-300">{event.status} · {new Date(event.createdAt).toLocaleString(activeLocale)}</p>
      </header>
      {notice ? <p className="text-emerald-100">{notice}</p> : null}
      {error ? <p role="alert" className="text-rose-200">{error}</p> : null}
      <form className="grid gap-4" onSubmit={(formEvent) => void save(formEvent)}>
        <label className="grid gap-2 text-sm font-semibold">{t('admin.events.name')}<input className={fieldClass} name="name" defaultValue={event.name} disabled={!superAdmin} /></label>
        <label className="grid gap-2 text-sm font-semibold">{t('admin.events.description')}<textarea className={fieldClass} name="description" rows={3} defaultValue={event.description} disabled={!superAdmin} /></label>
        <label className="grid gap-2 text-sm font-semibold">{t('admin.events.qualifyingCount')}<input className={fieldClass} name="numberOfQuestions" type="number" min={1} defaultValue={event.numberOfQuestions} disabled={!superAdmin} /></label>
        <label className="grid gap-2 text-sm font-semibold">{t('admin.events.finalCount')}<input className={fieldClass} name="numberOfFinalQuestions" type="number" readOnly value={event.numberOfFinalQuestions} /></label>
        <label className="grid gap-2 text-sm font-semibold">{t('admin.events.finalists')}<input className={fieldClass} name="numberOfFinalists" type="number" readOnly value={event.numberOfFinalists} /></label>
        <p className="text-sm text-slate-400">{t('admin.events.finalRule')}</p>
        <p className="text-sm text-slate-400">{event.languages.join(', ')}</p>
        {superAdmin ? <Button type="submit" className="w-fit">{t('admin.events.save')}</Button> : null}
      </form>
      {event.status === 'QUALIFYING_ACTIVE' ? <p className="text-sm text-emerald-100">{t('admin.events.playable')}</p> : null}
      {event.status === 'QUALIFYING_CLOSED' ? <p className="text-sm text-amber-100">{t('admin.events.paused')}</p> : null}
      {superAdmin && event.nextStatus ? (
        <Button type="button" variant="secondary" className="w-fit" onClick={() => void transition()}>{t(NEXT_LABEL[event.nextStatus])}</Button>
      ) : null}
      {superAdmin ? (
        <section className="grid gap-3 rounded-2xl border border-rose-300/30 p-4">
          <h2 className="text-lg font-bold">{t('admin.events.resetTitle')}</h2>
          <p className="max-w-3xl text-sm text-slate-300">{t('admin.events.resetGameNote')}</p>
          <Button type="button" variant="danger" className="w-fit" disabled={pending} data-testid="reset-game" onClick={() => void resetGame()}>
            {t('admin.events.resetGame')}
          </Button>
          <p className="max-w-3xl text-sm text-slate-300">{t('admin.events.resetFinalNote')}</p>
          <Button type="button" variant="secondary" className="w-fit" disabled={pending} data-testid="reset-final" onClick={() => void resetFinal()}>
            {t('admin.events.resetFinal')}
          </Button>
        </section>
      ) : null}
    </div>
  );
}
