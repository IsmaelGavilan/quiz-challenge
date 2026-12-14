import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { fieldClass } from '../../components/fieldClass';
import { useLabels } from '../../hooks/useLabels';
import { ApiError, api } from '../../services/api/client';

type Language = 'es' | 'ca' | 'en';

interface Translation {
  text: string;
  optionA: string;
  optionB: string;
  optionC: string;
}

interface QuestionDto {
  id: string;
  categoryId: string;
  difficulty: 'easy' | 'medium' | 'hard';
  phase: 'qualifying' | 'final';
  status: 'draft' | 'published' | 'archived';
  correctOptionId: 'a' | 'b' | 'c';
  translations: Record<Language, Translation>;
}

interface Category {
  id: string;
  name: string;
  slug: string;
  isQualifyingPool?: boolean;
  isActive: boolean;
}

const EMPTY: Translation = { text: '', optionA: '', optionB: '', optionC: '' };
const LANGUAGE_LABEL: Record<Language, string> = { es: 'Español', ca: 'Català', en: 'English' };

export function QuestionFormPage() {
  const { questionId } = useParams();
  const navigate = useNavigate();
  const { t } = useAppState();
  const { difficultyName, categoryName } = useLabels();
  const creating = !questionId;
  const [categories, setCategories] = useState<Category[]>([]);
  const [tab, setTab] = useState<Language>('es');
  const [categoryId, setCategoryId] = useState('');
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('easy');
  const [phase, setPhase] = useState<'qualifying' | 'final'>('qualifying');
  const [correct, setCorrect] = useState<'a' | 'b' | 'c'>('a');
  const [translations, setTranslations] = useState<Record<Language, Translation>>({ es: { ...EMPTY }, ca: { ...EMPTY }, en: { ...EMPTY } });
  const [status, setStatus] = useState<QuestionDto['status']>('draft');
  const [baseline, setBaseline] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!creating);

  const snapshot = useMemo(
    () => JSON.stringify({ categoryId, difficulty, phase, correct, translations }),
    [categoryId, difficulty, phase, correct, translations],
  );
  const dirty = baseline !== '' && snapshot !== baseline;

  useEffect(() => {
    if (!dirty) return;
    const onLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [dirty]);

  useEffect(() => {
    let cancelled = false;
    void api<Category[]>('/api/v1/admin/categories').then((rows) => {
      if (!cancelled) setCategories(rows.filter((row) => row.isActive));
    });
    if (!questionId) {
      setBaseline(JSON.stringify({ categoryId: '', difficulty: 'easy', phase: 'qualifying', correct: 'a', translations: { es: { ...EMPTY }, ca: { ...EMPTY }, en: { ...EMPTY } } }));
      return () => {
        cancelled = true;
      };
    }
    void api<QuestionDto>(`/api/v1/admin/questions/${questionId}`)
      .then((row) => {
        if (cancelled) return;
        setCategoryId(row.categoryId);
        setDifficulty(row.difficulty);
        setPhase(row.phase);
        setCorrect(row.correctOptionId);
        setTranslations(row.translations);
        setStatus(row.status);
        setBaseline(JSON.stringify({ categoryId: row.categoryId, difficulty: row.difficulty, phase: row.phase, correct: row.correctOptionId, translations: row.translations }));
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setError(t('admin.error'));
      });
    return () => {
      cancelled = true;
    };
  }, [questionId]);

  function updateTranslation(field: keyof Translation, value: string) {
    setTranslations((current) => ({ ...current, [tab]: { ...current[tab], [field]: value } }));
  }

  function payload(nextStatus: 'draft' | 'published') {
    return { categoryId, difficulty, phase, status: nextStatus, correctOptionId: correct, translations };
  }

  async function save(event: { preventDefault: () => void }, publish: boolean) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    try {
      if (creating) {
        const created = await api<QuestionDto>('/api/v1/admin/questions', { method: 'POST', body: payload('draft') });
        if (publish) await api(`/api/v1/admin/questions/${created.id}/publish`, { method: 'POST', body: {} });
        navigate(`/admin/questions/${created.id}`, { replace: true });
        return;
      }
      await api(`/api/v1/admin/questions/${questionId}`, { method: 'PATCH', body: payload(publish ? 'published' : 'draft') });
      if (publish) await api(`/api/v1/admin/questions/${questionId}/publish`, { method: 'POST', body: {} });
      setStatus(publish ? 'published' : 'draft');
      setBaseline(snapshot);
      setNotice(publish ? t('admin.form.savedPublished') : t('admin.form.savedDraft'));
    } catch (caught) {
      setError(caught instanceof ApiError && caught.code === 'INCOMPLETE_QUESTION' ? t('admin.form.incomplete') : t('admin.error'));
    }
  }

  async function archive() {
    if (!questionId || !window.confirm(t('admin.form.archive'))) return;
    await api(`/api/v1/admin/questions/${questionId}/archive`, { method: 'POST', body: {} });
    setStatus('archived');
    setNotice(t('admin.saved'));
  }

  async function duplicate() {
    if (!questionId) return;
    const copy = await api<QuestionDto>(`/api/v1/admin/questions/${questionId}/duplicate`, { method: 'POST', body: {} });
    navigate(`/admin/questions/${copy.id}`);
  }

  function leave(event: { preventDefault: () => void }) {
    if (dirty && !window.confirm(t('admin.form.unsaved'))) event.preventDefault();
  }

  if (loading) return <p className="text-slate-300">{t('common.loading')}</p>;
  const current = translations[tab];
  const archived = status === 'archived';

  return (
    <form className="grid gap-5" onSubmit={(event) => void save(event, false)}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link to="/admin/questions" onClick={leave} className="text-sm font-semibold text-violet-200">{t('common.back')}</Link>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight">{creating ? t('admin.form.createTitle') : t('admin.form.editTitle')}</h1>
          {questionId ? <p className="mt-1 font-mono text-xs text-slate-400">{questionId}</p> : null}
        </div>
      </header>
      {notice ? <p role="status" className="rounded-2xl bg-emerald-500/15 px-4 py-3 text-sm text-emerald-50">{notice}</p> : null}
      {error ? <p role="alert" className="rounded-2xl bg-rose-500/15 px-4 py-3 text-sm text-rose-50">{error}</p> : null}
      <div className="grid gap-3 md:grid-cols-2">
        <label className="grid gap-2 text-sm font-semibold">
          {t('admin.form.category')}
          <select className={fieldClass} value={categoryId} disabled={archived} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="">{t('admin.form.issue.category')}</option>
            {[...categories]
              .filter((category) => category.isActive)
              .sort((left, right) => Number(Boolean(right.isQualifyingPool)) - Number(Boolean(left.isQualifyingPool)))
              .map((category) => (
                <option key={category.id} value={category.id}>{categoryName(category.slug, category.name)}</option>
              ))}
          </select>
          <span className="text-sm font-normal text-slate-400">{t('admin.form.categoryHint')}</span>
        </label>
        <label className="grid gap-2 text-sm font-semibold">
          {t('admin.form.difficulty')}
          <select className={fieldClass} value={difficulty} disabled={archived} onChange={(event) => setDifficulty(event.target.value as typeof difficulty)}>
            <option value="easy">{difficultyName('easy')}</option>
            <option value="medium">{difficultyName('medium')}</option>
            <option value="hard">{difficultyName('hard')}</option>
          </select>
        </label>
        <label className="grid gap-2 text-sm font-semibold">
          {t('admin.form.phase')}
          <select className={fieldClass} value={phase} disabled={archived} onChange={(event) => setPhase(event.target.value as typeof phase)}>
            <option value="qualifying">{t('admin.questions.phase.qualifying')}</option>
            <option value="final">{t('admin.questions.phase.final')}</option>
          </select>
        </label>
        <label className="grid gap-2 text-sm font-semibold">
          {t('admin.form.correct')}
          <select className={fieldClass} value={correct} disabled={archived} onChange={(event) => setCorrect(event.target.value as typeof correct)}>
            <option value="a">A</option>
            <option value="b">B</option>
            <option value="c">C</option>
          </select>
        </label>
      </div>
      <p className="text-sm text-slate-400">{t('admin.form.correctHelp')}</p>
      <div className="flex gap-2" role="tablist">
        {(['es', 'ca', 'en'] as const).map((language) => (
          <button key={language} type="button" role="tab" aria-selected={tab === language} onClick={() => setTab(language)} className={tab === language ? 'min-h-11 rounded-full bg-violet-500/30 px-4 font-semibold' : 'min-h-11 rounded-full border border-white/10 px-4'}>
            {LANGUAGE_LABEL[language]}
          </button>
        ))}
      </div>
      <label className="grid gap-2 text-sm font-semibold">
        {t('admin.form.prompt')}
        <textarea className={fieldClass} rows={4} disabled={archived} value={current.text} onChange={(event) => updateTranslation('text', event.target.value)} />
      </label>
      {(['optionA', 'optionB', 'optionC'] as const).map((field, index) => (
        <label key={field} className="grid gap-2 text-sm font-semibold">
          {t('admin.form.option', { letter: 'ABC'[index] ?? '' })}
          <input className={fieldClass} disabled={archived} value={current[field]} onChange={(event) => updateTranslation(field, event.target.value)} />
        </label>
      ))}
      {!archived ? (
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant="secondary">{t('admin.form.saveDraft')}</Button>
          <Button type="button" onClick={(event) => void save(event, true)}>{t('admin.form.publish')}</Button>
          {questionId ? <Button type="button" variant="danger" onClick={() => void archive()}>{t('admin.form.archive')}</Button> : null}
          {questionId ? <Button type="button" variant="ghost" onClick={() => void duplicate()}>{t('admin.form.duplicate')}</Button> : null}
        </div>
      ) : (
        <Button type="button" onClick={() => void duplicate()}>{t('admin.form.duplicate')}</Button>
      )}
    </form>
  );
}
