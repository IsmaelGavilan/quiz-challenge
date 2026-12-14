import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAppState } from '../../app/AppState';
import { LoadingScreen } from '../../components/LoadingScreen';
import { ApiError, api } from '../../services/api/client';

export interface AdminProfile {
  id: string;
  username: string;
  role: 'SUPER_ADMIN' | 'ADMIN';
  isActive: boolean;
  lastLoginAt: string | null;
}

const AdminProfileContext = createContext<AdminProfile | null>(null);

export function useAdminProfile(): AdminProfile {
  const profile = useContext(AdminProfileContext);
  if (!profile) throw new Error('Falta la sesión de administrador');
  return profile;
}

export function AdminSession({ children }: { children: ReactNode }) {
  const { t } = useAppState();
  const [profile, setProfile] = useState<AdminProfile | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void api<AdminProfile>('/api/v1/admin/auth/me')
      .then((value) => {
        if (!cancelled) setProfile(value);
      })
      .catch((error: unknown) => {
        if (!cancelled) setProfile(error instanceof ApiError && error.status === 0 ? null : null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (profile === undefined) return <LoadingScreen label={t('common.loading')} />;
  if (!profile) return <Navigate to="/admin/login" replace />;
  return <AdminProfileContext.Provider value={profile}>{children}</AdminProfileContext.Provider>;
}
