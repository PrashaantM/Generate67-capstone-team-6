import React from "react"
import { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { setUnauthorizedHandler } from './api/client'
import LoginPage from './pages/LoginPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import ActivateAccountPage from './pages/ActivateAccountPage'
import Layout from './components/Layout'
import AdminDashboard from './pages/AdminDashboard'
import InstructorDashboard from './pages/InstructorDashboard'
import InstructorAccounts from './pages/InstructorAccounts'
import Permissions from './pages/Permissions'
import Courses from './pages/Courses'
import QuestionBanks from './pages/QuestionBanks'
import QuestionBankDetailPage from './pages/QuestionBankDetailPage'
import QuestionBanksOverview from './pages/QuestionBanksOverview'
import OfferingRoster from './pages/OfferingRoster'
import ExamBuilderPage from './pages/ExamBuilderPage'
import ExamCreatePage from './pages/ExamCreatePage'
import ExamListView from './pages/ExamListView'
import ExamEditorView from './pages/ExamEditorView'
import ExamDetailPage from './pages/ExamDetailPage'
import ExportsPage from './pages/ExportsPage'
import CourseDetail from './pages/CourseDetail'
import CourseOfferingDetail from './pages/CourseOfferingDetail'
import ExamAnalysisPage from "./pages/ExamAnalysisPage";
import ResultsUploadPage from "./pages/ResultsUploadPage";

/* ------------------------------------------------------------------ */
/*                        auth-related helpers                        */
/* ------------------------------------------------------------------ */
function AuthSetup() {
  const { logout } = useAuth()

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout()
      window.location.href = '/login'
    })
    return () => setUnauthorizedHandler(null)
  }, [logout])

  return null
}

export function ProtectedRoute() {
  const { token } = useAuth()
  return token ? <Outlet /> : <Navigate to="/login" replace />
}

export function AdminRoute() {
  const { token } = useAuth()
  if (!token) return <Navigate to="/login" replace />
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const { role } = JSON.parse(atob(part))
    return role === 'admin' ? <Outlet /> : <Navigate to="/dashboard" replace />
  } catch {
    return <Navigate to="/login" replace />
  }
}
/* ------------------------------------------------------------------ */
/*                            dashboards                              */
/* ------------------------------------------------------------------ */
function Dashboard() {
  const { role } = useAuth()
  if (role === 'admin') return <AdminDashboard />
  return <InstructorDashboard />
}

/* placeholder pages (not yet implemented) */
function Pair2() {
  return <h1>Pair 2</h1>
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

      {/* protected */}
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/pair2" element={<Pair2 />} />
          <Route path="/question-banks" element={<QuestionBanksOverview />} />
          <Route path="/exports" element={<ExportsPage />} />

          <Route path="/courses" element={<Courses />} />
          <Route path="/courses/:courseId/banks" element={<QuestionBanks />} />
          <Route path="/courses/:courseId" element={<CourseDetail />} />
          <Route path="/courses/:courseId/offerings/:offeringId" element={<CourseOfferingDetail />} />
          <Route
            path="/banks/:bankId"
            element={<QuestionBankDetailPage />} />

          {/* NEW EXAM MANAGEMENT ROUTES */}
          <Route path="/exams" element={<ExamListView />} />
          <Route path="/exams/new" element={<ExamCreatePage mode="create" />} />
          <Route path="/exams/:examId/edit" element={<ExamCreatePage mode="edit" />} />
          <Route path="/offerings/:offeringId/roster" element={<OfferingRoster />} />
          <Route path="/exams/:examId" element={<ExamDetailPage />} />
          <Route path="/exams/:examId/build" element={<ExamBuilderPage />} />
          <Route path="/exams/:examId/analysis" element={<ExamAnalysisPage />} />
          <Route path="/results/upload" element={<ResultsUploadPage />} />

          <Route element={<AdminRoute />}>
            <Route path="/admin/instructors" element={<InstructorAccounts />} />
            <Route path="/admin/permissions" element={<Permissions />} />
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
    <BrowserRouter>
      <AuthProvider>
        <AuthSetup />
        <AppRoutes />
      </AuthProvider>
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
