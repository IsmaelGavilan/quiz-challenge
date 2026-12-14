import { Suspense } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Building2, KeyRound, LayoutDashboard, ListChecks, Medal, ScrollText, Shield, Tags, Trophy, Users } from 'lucide-react';
import { useAppState } from '../../app/AppState';
import { Logo } from '../../components/Logo';
import type { MessageKey } from '../../i18n';
import type { Locale } from '../../types/domain';
import { LOCALES } from '../../types/domain';
import { api } from '../../services/api/client';
import { cx } from '../../utils/cx';
import { AdminSession, useAdminProfile } from './adminSession';

const LINKS: { to: string; label: MessageKey; icon: typeof LayoutDashboard; end: boolean; superOnly?: boolean }[] = [
  { to: '/admin', label: 'admin.nav.dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/questions', label: 'admin.nav.questions', icon: ListChecks, end: false },
  { to: '/admin/categories', label: 'admin.nav.categories', icon: Tags, end: false },
  { to: '/admin/departments', label: 'admin.nav.departments', icon: Building2, end: false },
  { to: '/admin/participants', label: 'admin.nav.participants', icon: Users, end: false },
  { to: '/admin/ranking', label: 'admin.nav.ranking', icon: Medal, end: false },
  { to: '/admin/events', label: 'admin.nav.events', icon: Trophy, end: false },
  { to: '/admin/final', label: 'admin.nav.final', icon: Trophy, end: true },
  { to: '/admin/final/control', label: 'admin.nav.finalControl', icon: Trophy, end: false, superOnly: true },
  { to: '/admin/users', label: 'admin.nav.users', icon: Shield, end: false, superOnly: true },
  { to: '/admin/audit', label: 'admin.nav.audit', icon: ScrollText, end: false, superOnly: true },
  { to: '/admin/account', label: 'admin.nav.account', icon: KeyRound, end: false },
];

const NATIVE_LANGUAGE: Record<Locale, string> = {
  es: 'Español',
  ca: 'Català',
  en: 'English',
};

const ROLE_KEY = {
  SUPER_ADMIN: 'admin.role.SUPER_ADMIN',
  ADMIN: 'admin.role.ADMIN',
} as const satisfies Record<string, MessageKey>;

export function AdminLayout() {
  return (
    <AdminSession>
      <AdminShell />
    </AdminSession>
  );
}

function AdminShell() {
  const { t, locale, setLocale, localeLocked } = useAppState();
  const profile = useAdminProfile();
  const navigate = useNavigate();
  const links = LINKS.filter((link) => !link.superOnly || profile.role === 'SUPER_ADMIN');

  async function logout() {
    await api('/api/v1/admin/auth/logout', { method: 'POST', body: {} });
    navigate('/admin/login', { replace: true });
  }

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[250px_minmax(0,1fr)]">
      <aside className="border-b border-white/10 bg-[#0b1424]/90 lg:min-h-dvh lg:border-r lg:border-b-0">
        <div className="flex items-center gap-3 px-4 py-4">
          <Logo size={36} />
          <div>
            <p className="font-extrabold tracking-tight">Quiz Challenge</p>
            <p className="text-xs text-slate-400">{profile.username}</p>
            <p className="text-xs text-violet-200">{t(ROLE_KEY[profile.role])}</p>
          </div>
        </div>
        <nav className="flex gap-2 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible" aria-label="Admin">
          {links.map((link) => {
            const Icon = link.icon;
            return (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  cx(
                    'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-semibold',
                    isActive ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5',
                  )
                }
              >
                <Icon aria-hidden="true" size={18} />
                {t(link.label)}
              </NavLink>
            );
          })}
          <Link to="/" className="inline-flex min-h-11 shrink-0 items-center rounded-xl px-3 text-sm font-semibold text-slate-300 hover:bg-white/5">
            {t('admin.nav.playerArea')}
          </Link>
          <button type="button" onClick={() => void logout()} className="inline-flex min-h-11 shrink-0 items-center rounded-xl px-3 text-left text-sm font-semibold text-slate-300 hover:bg-white/5">
            {t('admin.logout')}
          </button>
        </nav>
        <div className="hidden px-4 py-4 lg:block">
          <p className="mb-2 text-xs font-semibold tracking-wide text-slate-400 uppercase">{t('admin.nav.language')}</p>
          <div className="flex gap-2">
            {LOCALES.map((item) => (
              <button
                key={item}
                type="button"
                disabled={localeLocked}
                aria-pressed={locale === item}
                onClick={() => setLocale(item)}
                className={cx(
                  'min-h-10 rounded-full border px-3 text-sm font-semibold',
                  locale === item ? 'border-violet-300 bg-violet-500/20' : 'border-white/10 text-slate-300',
                )}
              >
                {NATIVE_LANGUAGE[item]}
              </button>
            ))}
          </div>
        </div>
      </aside>
      <main className="mx-auto w-full min-w-0 max-w-6xl px-4 py-6 sm:px-6">
        <Suspense fallback={<p className="text-slate-300">{t('common.loading')}</p>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
