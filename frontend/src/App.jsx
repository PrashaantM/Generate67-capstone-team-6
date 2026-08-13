import React, { lazy } from "react"
import { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Outlet, useParams } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import { NotificationProvider } from './context/NotificationContext'
import NotificationViewport from './components/common/NotificationViewport'
import { setLegalNoticeRequiredHandler, setUnauthorizedHandler } from './api/client'
import { decodeJwtPayload } from './utils/jwt'
import { hasAcceptedCurrentLegalNotice } from './content/legalNotice'
import LoginPage from './pages/LoginPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import ActivateAccountPage from './pages/ActivateAccountPage'
import LegalNoticePage from './pages/LegalNoticePage'
import AcceptLegalNoticePage from './pages/AcceptLegalNoticePage'
import AdminLegalNoticePage from './pages/AdminLegalNoticePage'
import Layout from './components/Layout'

// Everything below is on the authenticated side of the app -- lazy-loaded
// so an unauthenticated visitor (login/forgot-password/activate-account)
// only downloads the shell, not every page in the app.
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'))
const InstructorAccounts = lazy(() => import('./pages/InstructorAccounts'))
const TaAccounts = lazy(() => import('./pages/TaAccounts'))
const AdminAccounts = lazy(() => import('./pages/AdminAccounts'))
const AuditLogs = lazy(() => import('./pages/AuditLogs'))
const AdminRetention = lazy(() => import('./pages/AdminRetention'))
const CoursesDashboard = lazy(() => import('./pages/CoursesDashboard'))
const QuestionBankDetailPage = lazy(() => import('./pages/QuestionBankDetailPage'))
const QuestionBanksOverview = lazy(() => import('./pages/QuestionBanksOverview'))
const LabelManagementPage = lazy(() => import('./pages/LabelManagementPage'))
const OfferingRoster = lazy(() => import('./pages/OfferingRoster'))
const ExamListView = lazy(() => import('./pages/ExamListView'))
const NewExamPage = lazy(() => import('./pages/NewExamPage'))
const ExamDetailPage = lazy(() => import('./pages/ExamDetailPage'))
const ExportsPage = lazy(() => import('./pages/ExportsPage'))
const ExamAnalysisPage = lazy(() => import('./pages/ExamAnalysisPage'))
const ResultsUploadPage = lazy(() => import('./pages/ResultsUploadPage'))
const StudentReportsPage = lazy(() => import('./pages/StudentReportsPage'))
const StudentReportPage = lazy(() => import('./pages/StudentReportPage'))

/* ------------------------------------------------------------------ */
/*                        auth-related helpers                        */
/* ------------------------------------------------------------------ */
function AuthSetup() {
  const { logout, updateUser } = useAuth()

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout()
      window.location.href = '/login'
    })
    setLegalNoticeRequiredHandler(() => {
      // Clear the cached acceptance flag so the SPA gate matches the server.
      updateUser({
        legal_notice_accepted: false,
        legal_notice_version: null,
      })
      window.location.href = '/accept-legal-notice'
    })
    return () => {
      setUnauthorizedHandler(null)
      setLegalNoticeRequiredHandler(null)
    }
  }, [logout, updateUser])

  return null
}

export function ProtectedRoute() {
  const { token, user } = useAuth()
  if (!token) return <Navigate to="/login" replace />
  if (!hasAcceptedCurrentLegalNotice(user)) {
    return <Navigate to="/accept-legal-notice" replace />
  }
  return <Outlet />
}

export function InstructorOnlyRoute() {
  const { role } = useAuth()
  return role === 'instructor' ? <Outlet /> : <Navigate to="/" replace />
}

// The metadata + question-building wizard was consolidated into a single
// Exam Details page. These routes exist only so old links/bookmarks to the
// former /edit and /build steps still land somewhere useful.
function RedirectToExamDetails() {
  const { examId } = useParams()
  return <Navigate to={`/exams/${examId}`} replace />
}

// The standalone Courses list/detail pages were folded into the Courses
// Dashboard at "/". These routes exist only so old links/bookmarks to
// /courses and /courses/:courseId still land somewhere useful.
function RedirectToCourseDashboard() {
  const { courseId } = useParams()
  return <Navigate to={`/?course=${courseId}`} replace />
}

export function AdminRoute() {
  const { token } = useAuth()
  if (!token) return <Navigate to="/login" replace />
  try {
    const { role } = decodeJwtPayload(token)
    return role === 'admin' ? <Outlet /> : <Navigate to="/dashboard" replace />
  } catch {
    return <Navigate to="/login" replace />
  }
}
/* ------------------------------------------------------------------ */
/*                            dashboards                              */
/* ------------------------------------------------------------------ */
// Instructors no longer have a separate /dashboard home — the Courses
// Dashboard at "/" replaced it. This route now only serves admins; an
// instructor landing here (e.g. a stale bookmark) is sent to "/" instead.
function Dashboard() {
  const { role } = useAuth()
  if (role === 'admin') return <AdminDashboard />
  return <Navigate to="/" replace />
}

function HomeRoute() {
  const { role } = useAuth()
  if (role === 'admin') return <Navigate to="/dashboard" replace />
  return <CoursesDashboard />
}

/* ------------------------------------------------------------------ */
/*                             routes                                 */
/* ------------------------------------------------------------------ */
export function AppRoutes() {
  return (
    <Routes>
      {/* public */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/activate-account" element={<ActivateAccountPage />} />
      <Route path="/legal" element={<LegalNoticePage />} />

      {/* authenticated, but may still need to accept the legal notice */}
      <Route path="/accept-legal-notice" element={<AcceptLegalNoticePage />} />

      {/* protected */}
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/" element={<HomeRoute />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route element={<InstructorOnlyRoute />}>
            <Route path="/question-banks" element={<QuestionBanksOverview />} />
            <Route path="/courses/:courseId/labels" element={<LabelManagementPage />} />
            <Route path="/banks/:bankId" element={<QuestionBankDetailPage />} />
            <Route path="/exams/new" element={<NewExamPage />} />
            <Route path="/exports" element={<ExportsPage />} />
            <Route path="/exams/:examId/edit" element={<RedirectToExamDetails />} />
            <Route path="/exams/:examId/build" element={<RedirectToExamDetails />} />
          </Route>

          <Route path="/courses" element={<Navigate to="/" replace />} />
          <Route path="/courses/:courseId" element={<RedirectToCourseDashboard />} />

          {/* NEW EXAM MANAGEMENT ROUTES */}
          <Route path="/exams" element={<ExamListView />} />
          <Route path="/offerings/:offeringId/roster" element={<OfferingRoster />} />
          <Route path="/offerings/:offeringId/reports" element={<StudentReportsPage />} />
          <Route
            path="/offerings/:offeringId/reports/students/:studentId"
            element={<StudentReportPage />}
          />
          <Route path="/exams/:examId" element={<ExamDetailPage />} />
          <Route path="/exams/:examId/analysis" element={<ExamAnalysisPage />} />
          <Route path="/exams/:examId/results/upload" element={<ResultsUploadPage />} />
          <Route path="/results/upload" element={<Navigate to="/exams" replace />} />

          <Route element={<AdminRoute />}>
            <Route path="/admin/instructors" element={<InstructorAccounts />} />
            <Route path="/admin/tas" element={<TaAccounts />} />
            <Route path="/admin/admins" element={<AdminAccounts />} />
            <Route path="/admin/audit-logs" element={<AuditLogs />} />
            <Route path="/admin/retention" element={<AdminRetention />} />
            {/* FR12.2 legal notice lives at /admin/privacy; retention tools stay at /admin/retention. */}
            <Route path="/admin/privacy" element={<AdminLegalNoticePage />} />
            <Route path="/admin/permissions" element={<Navigate to="/dashboard" replace />} />
          </Route>
        </Route>
      </Route>

      {/* catch-all */}
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}
/* ------------------------------------------------------------------ */
/*                              app                                   */
/* ------------------------------------------------------------------ */
export default function App() {
  return (
    // Original line, kept for reference:
    // <BrowserRouter>
    // Replaced with a basename so this also works when served from a
    // non-root path (e.g. the GitHub Pages demo build, which is published
    // under /capstone-team-6/ instead of /). import.meta.env.BASE_URL is
    // "/" for every other build (local dev, Docker, production), so this is
    // a no-op everywhere except that one deploy target -- see
    // vite.config.gh-pages.js and README.md's GitHub Pages section.
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <ThemeProvider>
        <NotificationProvider>
          <AuthProvider>
            <AuthSetup />
            <AppRoutes />
          </AuthProvider>
          <NotificationViewport />
        </NotificationProvider>
      </ThemeProvider>
    </BrowserRouter>
  )
}
/*
Admin:
admin@example.com | password123

Instructor:
instructor@example.com | password123

Inactive:
deactivated@example.com | password123

API login: http://localhost:8000/api/v1/auth/login
*/
