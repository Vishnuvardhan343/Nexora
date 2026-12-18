import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider } from './hooks/useAuth';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';

function lazyNamed<P = Record<string, any>>(
  loader: () => Promise<Record<string, any>>,
  exportName: string
): React.LazyExoticComponent<React.ComponentType<P>> {
  return lazy(() => loader().then((m) => ({ default: m[exportName] as React.ComponentType<P> })));
}

// Lazy-loaded Role Layouts
const StudentLayout = lazyNamed(() => import('./layouts/StudentLayout'), 'StudentLayout');
const FacultyLayout = lazyNamed(() => import('./layouts/FacultyLayout'), 'FacultyLayout');
const HODLayout = lazyNamed(() => import('./layouts/HODLayout'), 'HODLayout');
const UniversityLayout = lazyNamed(() => import('./layouts/UniversityLayout'), 'UniversityLayout');
const AdminLayout = lazyNamed(() => import('./layouts/AdminLayout'), 'AdminLayout');

// Public Auth Utilities
const ForgotPasswordPage = lazyNamed(() => import('./pages/ForgotPasswordPage'), 'ForgotPasswordPage');
const ResetPasswordPage = lazyNamed(() => import('./pages/ResetPasswordPage'), 'ResetPasswordPage');
const SetupCredentialsPage = lazyNamed(() => import('./pages/SetupCredentialsPage'), 'SetupCredentialsPage');

// Student Pages
const StudentDashboardPage = lazyNamed(() => import('./pages/StudentDashboardPage'), 'StudentDashboardPage');
const LearningPathPage = lazyNamed(() => import('./pages/LearningPathPage'), 'LearningPathPage');
const CourseAgentPage = lazyNamed(() => import('./pages/CourseAgentPage'), 'CourseAgentPage');
const AiCoursePlayerPage = lazyNamed(() => import('./pages/AiCoursePlayerPage'), 'AiCoursePlayerPage');
const CertificationsPage = lazyNamed(() => import('./pages/CertificationsPage'), 'CertificationsPage');
const SkillAnalysisPage = lazyNamed(() => import('./pages/SkillAnalysisPage'), 'SkillAnalysisPage');
const ResumeBuilderPage = lazyNamed(() => import('./pages/ResumeBuilderPage'), 'ResumeBuilderPage');
const JobRecommendationsPage = lazyNamed(() => import('./pages/JobRecommendationsPage'), 'JobRecommendationsPage');
const ProfilePage = lazyNamed(() => import('./pages/ProfilePage'), 'ProfilePage');

// Faculty Pages
const FacultyOverviewPage = lazyNamed(() => import('./pages/FacultyOverviewPage'), 'FacultyOverviewPage');
const FacultyStudentInterestsPage = lazyNamed(() => import('./pages/FacultyStudentInterestsPage'), 'FacultyStudentInterestsPage');
const FacultyTrainingRequestsPage = lazyNamed(() => import('./pages/FacultyTrainingRequestsPage'), 'FacultyTrainingRequestsPage');
const FacultySyllabusPage = lazyNamed(() => import('./pages/FacultySyllabusPage'), 'FacultySyllabusPage');
const FacultyParsedSyllabusPage = lazyNamed(() => import('./pages/FacultyParsedSyllabusPage'), 'FacultyParsedSyllabusPage');
const FacultyGapAnalysisPage = lazyNamed(() => import('./pages/FacultyGapAnalysisPage'), 'FacultyGapAnalysisPage');
const FacultyRecommendationsPage = lazyNamed(() => import('./pages/FacultyRecommendationsPage'), 'FacultyRecommendationsPage');
const FacultyCourseSkillMappingPage = lazyNamed(() => import('./pages/FacultyCourseSkillMappingPage'), 'FacultyCourseSkillMappingPage');
const FacultyImpactSimulationPage = lazyNamed(() => import('./pages/FacultyImpactSimulationPage'), 'FacultyImpactSimulationPage');
const FacultyPerformancePage = lazyNamed(() => import('./pages/FacultyPerformancePage'), 'FacultyPerformancePage');
const FacultyIndustryTrendsPage = lazyNamed(() => import('./pages/FacultyIndustryTrendsPage'), 'FacultyIndustryTrendsPage');
const FacultyReportsPage = lazyNamed(() => import('./pages/FacultyReportsPage'), 'FacultyReportsPage');
const FacultyProfilePage = lazyNamed(() => import('./pages/FacultyProfilePage'), 'FacultyProfilePage');

// HOD Pages
const HODDashboardPage = lazyNamed<{
  defaultTab?: 'overview' | 'imports' | 'syllabus' | 'faculty' | 'students' | 'interests' | 'approvals';
}>(() => import('./pages/HODDashboardPage'), 'HODDashboardPage');

// University Pages
const UniversityOverviewPage = lazyNamed(() => import('./pages/UniversityOverviewPage'), 'UniversityOverviewPage');
const UniversityDepartmentsPage = lazyNamed(() => import('./pages/UniversityDepartmentsPage'), 'UniversityDepartmentsPage');
const UniversityCurriculumAlignmentPage = lazyNamed(() => import('./pages/UniversityCurriculumAlignmentPage'), 'UniversityCurriculumAlignmentPage');
const UniversityGapOversightPage = lazyNamed(() => import('./pages/UniversityGapOversightPage'), 'UniversityGapOversightPage');
const UniversityApprovalsPage = lazyNamed(() => import('./pages/UniversityApprovalsPage'), 'UniversityApprovalsPage');
const UniversityStudentReadinessPage = lazyNamed(() => import('./pages/UniversityStudentReadinessPage'), 'UniversityStudentReadinessPage');
const UniversityFacultyActivityPage = lazyNamed(() => import('./pages/UniversityFacultyActivityPage'), 'UniversityFacultyActivityPage');
const UniversityIndustryTrendsPage = lazyNamed(() => import('./pages/UniversityIndustryTrendsPage'), 'UniversityIndustryTrendsPage');
const UniversityReportsPage = lazyNamed(() => import('./pages/UniversityReportsPage'), 'UniversityReportsPage');
const UniversityProfilePage = lazyNamed(() => import('./pages/UniversityProfilePage'), 'UniversityProfilePage');

// Admin Pages
const AdminOverviewPage = lazyNamed(() => import('./pages/AdminOverviewPage'), 'AdminOverviewPage');
const AdminUsersPage = lazyNamed(() => import('./pages/AdminUsersPage'), 'AdminUsersPage');
const AdminInstitutionsPage = lazyNamed(() => import('./pages/AdminInstitutionsPage'), 'AdminInstitutionsPage');
const AdminCoursesPage = lazyNamed(() => import('./pages/AdminCatalogPages'), 'AdminCoursesPage');
const AdminCertificationsPage = lazyNamed(() => import('./pages/AdminCatalogPages'), 'AdminCertificationsPage');
const AdminJobsPage = lazyNamed(() => import('./pages/AdminCatalogPages'), 'AdminJobsPage');
const AdminExamsPage = lazyNamed(() => import('./pages/AdminExamsPage'), 'AdminExamsPage');
const AdminAgentsPage = lazyNamed(() => import('./pages/AdminAgentsPage'), 'AdminAgentsPage');
const AdminImportsPage = lazyNamed(() => import('./pages/AdminImportsPage'), 'AdminImportsPage');
const AdminSettingsPage = lazyNamed(() => import('./pages/AdminSettingsPage'), 'AdminSettingsPage');
const AdminAuditLogsPage = lazyNamed(() => import('./pages/AdminAuditLogsPage'), 'AdminAuditLogsPage');
const AdminReportsPage = lazyNamed(() => import('./pages/AdminReportsPage'), 'AdminReportsPage');
const AdminSupportPage = lazyNamed(() => import('./pages/AdminSupportPage'), 'AdminSupportPage');
const AdminProfilePage = lazyNamed(() => import('./pages/AdminProfilePage'), 'AdminProfilePage');

const RouteFallback: React.FC = () => (
  <div className="min-h-[50vh] flex items-center justify-center p-8">
    <div className="flex items-center gap-3 text-sm font-semibold text-slate-600">
      <span className="h-5 w-5 rounded-full border-2 border-[#0F766E] border-t-transparent animate-spin" />
      Loading workspace...
    </div>
  </div>
);

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/setup-credentials" element={<SetupCredentialsPage />} />

            {/* Student Protected Routes */}
            <Route
              path="/student"
              element={
                <ProtectedRoute allowedRoles={['student']}>
                  <StudentLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="/student/dashboard" replace />} />
              <Route path="dashboard" element={<StudentDashboardPage />} />
              <Route path="learning-path" element={<LearningPathPage />} />
              <Route path="courses" element={<CourseAgentPage />} />
              <Route path="courses/built/:courseId" element={<AiCoursePlayerPage />} />
              <Route path="certifications" element={<CertificationsPage />} />
              <Route path="skill-analysis" element={<SkillAnalysisPage />} />
              <Route path="resume" element={<ResumeBuilderPage />} />
              <Route path="jobs" element={<JobRecommendationsPage />} />
              <Route path="profile" element={<ProfilePage />} />
            </Route>

            {/* Faculty Protected Routes */}
            <Route
              path="/faculty"
              element={
                <ProtectedRoute allowedRoles={['faculty']}>
                  <FacultyLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="/faculty/dashboard" replace />} />
              <Route path="dashboard" element={<FacultyOverviewPage />} />
              <Route path="student-interests" element={<FacultyStudentInterestsPage />} />
              <Route path="training-requests" element={<FacultyTrainingRequestsPage />} />
              <Route path="syllabus" element={<FacultySyllabusPage />} />
              <Route path="syllabus/:documentId" element={<FacultyParsedSyllabusPage />} />
              <Route path="gap-analysis" element={<FacultyGapAnalysisPage />} />
              <Route path="recommendations" element={<FacultyRecommendationsPage />} />
              <Route path="course-skill-mapping" element={<FacultyCourseSkillMappingPage />} />
              <Route path="impact-simulation" element={<FacultyImpactSimulationPage />} />
              <Route path="student-performance" element={<FacultyPerformancePage />} />
              <Route path="industry-trends" element={<FacultyIndustryTrendsPage />} />
              <Route path="reports" element={<FacultyReportsPage />} />
              <Route path="profile" element={<FacultyProfilePage />} />
            </Route>

            {/* HOD Protected Routes */}
            <Route
              path="/hod"
              element={
                <ProtectedRoute allowedRoles={['hod']}>
                  <HODLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="/hod/dashboard" replace />} />
              <Route path="dashboard" element={<HODDashboardPage defaultTab="overview" />} />
              <Route path="syllabus" element={<HODDashboardPage defaultTab="syllabus" />} />
              <Route path="interests" element={<HODDashboardPage defaultTab="interests" />} />
              <Route path="approvals" element={<HODDashboardPage defaultTab="approvals" />} />
              <Route path="imports" element={<HODDashboardPage defaultTab="imports" />} />
              <Route path="faculty" element={<HODDashboardPage defaultTab="faculty" />} />
              <Route path="students" element={<HODDashboardPage defaultTab="students" />} />
            </Route>

            {/* University Protected Routes */}
            <Route
              path="/university"
              element={
                <ProtectedRoute allowedRoles={['university']}>
                  <UniversityLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="/university/dashboard" replace />} />
              <Route path="dashboard" element={<UniversityOverviewPage />} />
              <Route path="departments" element={<UniversityDepartmentsPage />} />
              <Route path="curriculum-alignment" element={<UniversityCurriculumAlignmentPage />} />
              <Route path="gap-analysis" element={<UniversityGapOversightPage />} />
              <Route path="approvals" element={<UniversityApprovalsPage />} />
              <Route path="student-readiness" element={<UniversityStudentReadinessPage />} />
              <Route path="faculty-activity" element={<UniversityFacultyActivityPage />} />
              <Route path="industry-trends" element={<UniversityIndustryTrendsPage />} />
              <Route path="reports" element={<UniversityReportsPage />} />
              <Route path="profile" element={<UniversityProfilePage />} />
            </Route>

            {/* Admin Protected Routes */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="/admin/dashboard" replace />} />
              <Route path="dashboard" element={<AdminOverviewPage />} />
              <Route path="users" element={<AdminUsersPage />} />
              <Route path="institutions" element={<AdminInstitutionsPage />} />
              <Route path="courses" element={<AdminCoursesPage />} />
              <Route path="certifications" element={<AdminCertificationsPage />} />
              <Route path="jobs" element={<AdminJobsPage />} />
              <Route path="exams" element={<AdminExamsPage />} />
              <Route path="agents" element={<AdminAgentsPage />} />
              <Route path="imports" element={<AdminImportsPage />} />
              <Route path="settings" element={<AdminSettingsPage />} />
              <Route path="audit-logs" element={<AdminAuditLogsPage />} />
              <Route path="reports" element={<AdminReportsPage />} />
              <Route path="support" element={<AdminSupportPage />} />
              <Route path="profile" element={<AdminProfilePage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;
