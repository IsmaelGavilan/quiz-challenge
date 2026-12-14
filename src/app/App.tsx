import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LoadingScreen } from '../components/LoadingScreen';
import { QuizPage } from '../features/quiz/QuizPage';
import { FinalRankingBoardPage } from '../features/final/FinalRankingBoardPage';
import { FinalPlayPage } from '../features/final/FinalPlayPage';
import { RankingBoardPage } from '../features/ranking/RankingBoardPage';
import { RecoverPage } from '../features/registration/RecoverPage';
import { RecoveryCodePage } from '../features/registration/RecoveryCodePage';
import { RegistrationPage } from '../features/registration/RegistrationPage';
import { ResultsPage } from '../features/results/ResultsPage';
import { WelcomePage } from '../features/welcome/WelcomePage';
import { AppStateProvider } from './AppState';

const AdminLayout = lazy(() => import('../features/admin/AdminLayout').then((module) => ({ default: module.AdminLayout })));
const DashboardPage = lazy(() => import('../features/admin/DashboardPage').then((module) => ({ default: module.DashboardPage })));
const QuestionsPage = lazy(() => import('../features/admin/QuestionsPage').then((module) => ({ default: module.QuestionsPage })));
const QuestionFormPage = lazy(() =>
  import('../features/admin/QuestionFormPage').then((module) => ({ default: module.QuestionFormPage })),
);
const ParticipantsPage = lazy(() =>
  import('../features/admin/ParticipantsPage').then((module) => ({ default: module.ParticipantsPage })),
);
const RankingPage = lazy(() => import('../features/ranking/RankingPage').then((module) => ({ default: module.RankingPage })));
const FinalPage = lazy(() => import('../features/admin/FinalPage').then((module) => ({ default: module.FinalPage })));
const FinalControlPage = lazy(() => import('../features/admin/FinalControlPage').then((module) => ({ default: module.FinalControlPage })));
const CategoriesPage = lazy(() => import('../features/admin/CategoriesPage').then((module) => ({ default: module.CategoriesPage })));
const DepartmentsPage = lazy(() => import('../features/admin/DepartmentsPage').then((module) => ({ default: module.DepartmentsPage })));
const EventsPage = lazy(() => import('../features/admin/EventsPage').then((module) => ({ default: module.EventsPage })));
const UsersPage = lazy(() => import('../features/admin/UsersPage').then((module) => ({ default: module.UsersPage })));
const AuditPage = lazy(() => import('../features/admin/AuditPage').then((module) => ({ default: module.AuditPage })));
const AccountPage = lazy(() => import('../features/admin/AccountPage').then((module) => ({ default: module.AccountPage })));
const ParticipantDetailPage = lazy(() =>
  import('../features/admin/ParticipantsPage').then((module) => ({ default: module.ParticipantDetailPage })),
);
const AdminLoginPage = lazy(() => import('../features/admin/AdminLoginPage').then((module) => ({ default: module.AdminLoginPage })));
const AdminActivatePage = lazy(() =>
  import('../features/admin/AdminActivatePage').then((module) => ({ default: module.AdminActivatePage })),
);

export function App() {
  return (
    <AppStateProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<WelcomePage />} />
          <Route path="/register" element={<RegistrationPage />} />
          <Route path="/recover" element={<RecoverPage />} />
          <Route path="/code" element={<RecoveryCodePage />} />
          <Route path="/play" element={<QuizPage />} />
          <Route path="/results" element={<ResultsPage />} />
          <Route path="/ranking" element={<RankingBoardPage />} />
          <Route path="/ranking-final" element={<FinalRankingBoardPage />} />
          <Route path="/final" element={<FinalPlayPage />} />
          <Route path="/admin/login" element={<Suspense fallback={<LoadingScreen label="…" />}><AdminLoginPage /></Suspense>} />
          <Route path="/admin/activate" element={<Suspense fallback={<LoadingScreen label="…" />}><AdminActivatePage /></Suspense>} />
          <Route
            path="/admin"
            element={
              <Suspense fallback={<LoadingScreen label="…" />}>
                <AdminLayout />
              </Suspense>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="questions" element={<QuestionsPage />} />
            <Route path="questions/new" element={<QuestionFormPage />} />
            <Route path="questions/:questionId" element={<QuestionFormPage />} />
            <Route path="categories" element={<CategoriesPage />} />
            <Route path="departments" element={<DepartmentsPage />} />
            <Route path="participants" element={<ParticipantsPage />} />
            <Route path="participants/:participantId" element={<ParticipantDetailPage />} />
            <Route path="ranking" element={<RankingPage />} />
            <Route path="events" element={<EventsPage />} />
            <Route path="final" element={<FinalPage />} />
            <Route path="final/control" element={<FinalControlPage />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="audit" element={<AuditPage />} />
            <Route path="account" element={<AccountPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AppStateProvider>
  );
}
