import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  CheckSquare,
  Download,
  Eye,
  FileText,
  Flame,
  GraduationCap,
  KeyRound,
  Layers,
  ShieldCheck,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import { SupportInboxPanel } from '../components/SupportInboxPanel';
import api from '../services/api';

interface HODDashboardPageProps {
  defaultTab?: 'overview' | 'imports' | 'syllabus' | 'faculty' | 'students' | 'interests' | 'approvals';
}

export const HODDashboardPage: React.FC<HODDashboardPageProps> = ({ defaultTab = 'overview' }) => {
  const [tab, setTab] = useState<'overview' | 'imports' | 'syllabus' | 'faculty' | 'students' | 'interests' | 'approvals'>(defaultTab);
  const [dashboard, setDashboard] = useState<any>(null);
  const [faculty, setFaculty] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [sectionMentors, setSectionMentors] = useState<any[]>([]);
  const [subjectAllocations, setSubjectAllocations] = useState<any[]>([]);
  const [sectionsBySem, setSectionsBySem] = useState<Record<string, string[]>>({});
  const [deptSyllabi, setDeptSyllabi] = useState<any[]>([]);
  const [deptResources, setDeptResources] = useState<any[]>([]);
  const [interestReport, setInterestReport] = useState<any>(null);
  const [trainingRequests, setTrainingRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // Section mentor, syllabus import & subject-faculty allocation state
  const [mentorDraft, setMentorDraft] = useState<Record<string, string>>({});
  const [sylInputMode, setSylInputMode] = useState<'file' | 'paste'>('file');
  const [sylSemester, setSylSemester] = useState(1);
  const [sylAcademicYear, setSylAcademicYear] = useState('2026-2027');
  const [sylVersion, setSylVersion] = useState('v1.0');
  const [sylNotes, setSylNotes] = useState('');
  const [sylAutoConfirm, setSylAutoConfirm] = useState(false);
  const [sylFile, setSylFile] = useState<File | null>(null);
  const [sylPastedText, setSylPastedText] = useState('');
  const [sylUploading, setSylUploading] = useState(false);
  const [sylBundleOut, setSylBundleOut] = useState<any>(null);
  const [sylFilterSem, setSylFilterSem] = useState<string>('all');
  const [allocFilterSem, setAllocFilterSem] = useState<string>('all');
  const [allocDefaultSection, setAllocDefaultSection] = useState<string>('A');
  const [allocFacultyDraft, setAllocFacultyDraft] = useState<Record<number, string>>({});
  const [allocSectionDraft, setAllocSectionDraft] = useState<Record<number, string>>({});
  const [allocSaving, setAllocSaving] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<any>(null);

  // CSV upload state
  const [facultyFile, setFacultyFile] = useState<File | null>(null);
  const [studentFile, setStudentFile] = useState<File | null>(null);
  const [syncResult, setSyncResult] = useState<any>(null);
  const [lastFacultyCreds, setLastFacultyCreds] = useState<any[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem('nexora_hod_fac_creds') || '[]');
    } catch {
      return [];
    }
  });
  const [lastStudentCreds, setLastStudentCreds] = useState<any[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem('nexora_hod_stu_creds') || '[]');
    } catch {
      return [];
    }
  });

  // Batch Year & Section targeting for Student CSV upload
  const [batchYear, setBatchYear] = useState(1);
  const [batchSemester, setBatchSemester] = useState(1);
  const [batchSection, setBatchSection] = useState('A');
  const [batchMentor, setBatchMentor] = useState('');
  const [applyBatchToAll, setApplyBatchToAll] = useState(true);

  // Student list Year & Section filters
  const [filterYear, setFilterYear] = useState<string>('all');
  const [filterSection, setFilterSection] = useState<string>('all');

  // Course assignment state
  const [assignFacultyId, setAssignFacultyId] = useState('');
  const [assignCourseId, setAssignCourseId] = useState('');
  const [assignSection, setAssignSection] = useState('A');
  const [assignSemester, setAssignSemester] = useState('6');

  useEffect(() => {
    setTab(defaultTab);
  }, [defaultTab]);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, fRes, sRes, cRes, trRes, smRes, syRes, resListRes, saRes] = await Promise.all([
        api.get('/hod/dashboard'),
        api.get('/hod/faculty'),
        api.get('/hod/students'),
        api.get('/hod/courses'),
        api.get('/hod/training-approvals'),
        api.get('/hod/section-mentors'),
        api.get('/hod/syllabus'),
        api.get('/hod/resources'),
        api.get('/hod/subject-allocations'),
      ]);
      setDashboard(dRes.data);
      setFaculty(fRes.data);
      setStudents(sRes.data);
      setCourses(cRes.data);
      setTrainingRequests(trRes.data || []);
      setSectionMentors(smRes.data || []);
      setDeptSyllabi(syRes.data || []);
      setDeptResources(resListRes.data || []);
      const allocSubjects = saRes.data?.subjects || [];
      setSubjectAllocations(allocSubjects);
      setSectionsBySem(saRes.data?.sections_by_semester || {});

      const resolvedSecs: Record<number, string> = { ...allocSectionDraft };
      allocSubjects.forEach((subj: any) => {
        if (!resolvedSecs[subj.course_id]) {
          const semSecs = (saRes.data?.sections_by_semester?.[String(subj.semester)] || ['A']) as string[];
          resolvedSecs[subj.course_id] = semSecs.includes(allocDefaultSection)
            ? allocDefaultSection
            : semSecs[0] || 'A';
        }
      });
      setAllocSectionDraft(resolvedSecs);
      setAllocFacultyDraft((prev) => {
        const next: Record<number, string> = { ...prev };
        allocSubjects.forEach((subj: any) => {
          const targetSec = resolvedSecs[subj.course_id] || allocDefaultSection || 'A';
          const existing = (subj.allocations || []).find((a: any) => a.section === targetSec);
          if (!(subj.course_id in next)) {
            next[subj.course_id] = existing ? String(existing.faculty_profile_id) : '';
          }
        });
        return next;
      });

      const drafts: Record<string, string> = {};
      (smRes.data || []).forEach((row: any) => {
        drafts[`${row.semester}-${row.section}`] = row.mentor_faculty_id ? String(row.mentor_faculty_id) : '';
      });
      setMentorDraft(drafts);
      if (defaultTab === 'interests') {
        const iRes = await api.get('/hod/student-interests');
        setInterestReport(iRes.data);
      }
      if (fRes.data?.length && !assignFacultyId) setAssignFacultyId(String(fRes.data[0].id));
      if (cRes.data?.length && !assignCourseId) setAssignCourseId(String(cRes.data[0].id));
    } catch {
      setError('Failed to load HOD department workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [defaultTab]);

  const handleTrainingDecision = async (reqId: number, decision: string) => {
    setMsg(null);
    try {
      await api.post(`/hod/training-approvals/${reqId}/decision`, { decision, comment: `HOD marked as ${decision}` });
      setMsg(`Training request #${reqId} marked as ${decision}.`);
      loadAll();
    } catch {
      setMsg('Failed to update training request status.');
    }
  };

  const handleSyncUpload = async (type: 'faculty' | 'students') => {
    const file = type === 'faculty' ? facultyFile : studentFile;
    if (!file) return;
    setMsg(null);
    setSyncResult(null);
    const fd = new FormData();
    fd.append('file', file);
    if (type === 'students') {
      fd.append('year', String(batchYear));
      fd.append('semester', String(batchSemester));
      fd.append('section', batchSection.trim().toUpperCase() || 'A');
      if (batchMentor) fd.append('default_mentor_identifier', batchMentor);
      fd.append('apply_batch_to_all', String(applyBatchToAll));
    }
    try {
      const res = await api.post(`/hod/import/${type}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setSyncResult({ type, ...res.data });
      if (res.data.generated_credentials?.length) {
        if (type === 'faculty') {
          setLastFacultyCreds(res.data.generated_credentials);
          sessionStorage.setItem('nexora_hod_fac_creds', JSON.stringify(res.data.generated_credentials));
        } else {
          setLastStudentCreds(res.data.generated_credentials);
          sessionStorage.setItem('nexora_hod_stu_creds', JSON.stringify(res.data.generated_credentials));
        }
      }
      setMsg(
        `${type === 'faculty' ? 'Faculty' : `Year ${batchYear} (Sec ${batchSection.toUpperCase()}) Students`} CSV synced: ${res.data.created} created, ${res.data.updated} updated, ${res.data.failed} failed.`
      );
      if (type === 'faculty') setFacultyFile(null);
      else setStudentFile(null);
      loadAll();
    } catch (err: any) {
      setMsg(err?.response?.data?.detail || `Failed to sync ${type} CSV.`);
    }
  };

  const handleDownloadTemplate = async (type: 'faculty' | 'students' = 'students') => {
    const res = await api.get(`/hod/${type}/template`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      type === 'faculty' ? 'faculty_batch_template.csv' : `Year${batchYear}_Sec${batchSection || 'A'}_template.csv`
    );
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleExportCsv = async (type: 'faculty' | 'students') => {
    const params =
      type === 'students'
        ? {
            year: filterYear !== 'all' ? Number(filterYear) : undefined,
            section: filterSection !== 'all' ? filterSection : undefined,
          }
        : undefined;
    const res = await api.get(`/hod/export/${type}`, { params, responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${dashboard?.department?.code || 'dept'}_${type}_sync.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const downloadCredentialsCsv = (creds: any[], fileName = 'new_user_credentials.csv') => {
    const header = 'role,full_name,email,college_id,department,batch_or_designation,temp_password\n';
    const body = creds
      .map(
        (c) =>
          `"${c.role || ''}","${c.full_name}","${c.email}","${c.college_id}","${c.department || ''}","${c.batch || ''}","${c.temp_password}"`
      )
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const downloadCredentialsPdf = async (creds: any[], title: string, fileName: string) => {
    try {
      const res = await api.post('/hod/credentials/pdf', { title, credentials: creds }, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      setMsg('Failed to generate printable credential PDF.');
    }
  };

  const handleResetAndExportCredentials = async (opts: {
    targetRole: 'faculty' | 'students';
    scope: 'pending_only' | 'selected' | 'all_filtered';
    userIds?: number[];
    format: 'csv' | 'pdf';
  }) => {
    setMsg(null);
    try {
      const res = await api.post(
        '/hod/credentials/export',
        {
          target_role: opts.targetRole,
          scope: opts.scope,
          user_ids: opts.userIds || [],
          year: opts.targetRole === 'students' && filterYear !== 'all' ? Number(filterYear) : undefined,
          section: opts.targetRole === 'students' && filterSection !== 'all' ? filterSection : undefined,
          format: opts.format,
        },
        { responseType: 'blob' }
      );
      const mime = opts.format === 'pdf' ? 'application/pdf' : 'text/csv';
      const ext = opts.format === 'pdf' ? 'pdf' : 'csv';
      const url = window.URL.createObjectURL(new Blob([res.data], { type: mime }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${dashboard?.department?.code || 'dept'}_${opts.targetRole}_credentials.${ext}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setMsg(`Fresh temporary credentials issued and downloaded (${opts.format.toUpperCase()}).`);
      loadAll();
    } catch (err: any) {
      let detail = `No ${opts.targetRole} pending first-login setup found.`;
      if (err?.response?.data instanceof Blob) {
        try {
          const txt = await err.response.data.text();
          detail = JSON.parse(txt)?.detail || detail;
        } catch {}
      }
      setMsg(detail);
    }
  };

  const handleAssignCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await api.post('/hod/course-assignments', {
        faculty_profile_id: Number(assignFacultyId),
        course_id: Number(assignCourseId),
        section: assignSection,
        semester: Number(assignSemester),
      });
      setMsg('Subject In-Charge assigned and matching students enrolled.');
      loadAll();
    } catch (err: any) {
      setMsg(err?.response?.data?.detail || 'Failed to assign subject in-charge.');
    }
  };

  const handleAssignSectionMentor = async (sem: number, sec: string) => {
    const chosenId = mentorDraft[`${sem}-${sec}`];
    if (!chosenId) {
      setMsg(`Select a faculty member first for Sem ${sem} Sec ${sec}.`);
      return;
    }
    setMsg(null);
    try {
      const res = await api.post('/hod/section-mentors', {
        faculty_profile_id: Number(chosenId),
        semester: sem,
        section: sec,
      });
      setMsg(`Assigned ${res.data.mentor_name} as Mentor for Sem ${sem} Sec ${sec} (${res.data.updated_students} students).`);
      loadAll();
    } catch (err: any) {
      setMsg(err?.response?.data?.detail || 'Failed to assign section mentor.');
    }
  };

  const handleHodSemesterUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sylInputMode === 'file' && !sylFile) {
      setMsg('Please choose a PDF, DOCX, DOC, TXT, or syllabus photo file.');
      return;
    }
    if (sylInputMode === 'paste' && sylPastedText.trim().length < 20) {
      setMsg('Please paste at least 20 characters of semester syllabus subjects and topics.');
      return;
    }
    setSylUploading(true);
    setMsg(null);
    setSylBundleOut(null);
    try {
      const res =
        sylInputMode === 'paste'
          ? await api.post(
              '/hod/syllabus/semester-paste',
              {
                semester: sylSemester,
                academic_year: sylAcademicYear,
                version_label: sylVersion,
                notes: sylNotes,
                auto_confirm: sylAutoConfirm,
                syllabus_text: sylPastedText.trim(),
              },
              { timeout: 360000 }
            )
          : await (async () => {
              const fd = new FormData();
              fd.append('semester', String(sylSemester));
              fd.append('academic_year', sylAcademicYear);
              fd.append('version_label', sylVersion);
              fd.append('notes', sylNotes);
              fd.append('auto_confirm', String(sylAutoConfirm));
              fd.append('file', sylFile!);
              return api.post('/hod/syllabus/semester-upload', fd, {
                headers: { 'Content-Type': 'multipart/form-data' },
                timeout: 360000,
              });
            })();

      setSylBundleOut(res.data);
      setAllocFilterSem(String(res.data.semester));
      setSylFilterSem(String(res.data.semester));
      setMsg(
        `Semester ${res.data.semester} syllabus extracted (${res.data.subjects_count} subject(s)). Allocate faculty to each subject in Section 3 below.`
      );
      setSylFile(null);
      setSylPastedText('');
      setSylNotes('');
      loadAll();
    } catch (err: any) {
      if (err?.code === 'ECONNABORTED') {
        setMsg('Extraction is still finishing in the background. Refreshing department syllabi...');
        loadAll();
      } else {
        setMsg(err?.response?.data?.detail || 'Semester syllabus extraction failed.');
      }
    } finally {
      setSylUploading(false);
    }
  };

  const handleAllocateSubject = async (subj: any) => {
    const facId = allocFacultyDraft[subj.course_id];
    const sec = allocSectionDraft[subj.course_id] || allocDefaultSection || 'A';
    if (!facId) {
      setMsg(`Select a faculty member first for "${subj.course_title}".`);
      return;
    }
    setAllocSaving(true);
    setMsg(null);
    try {
      const res = await api.post('/hod/course-assignments', {
        faculty_profile_id: Number(facId),
        course_id: subj.course_id,
        section: sec,
        semester: subj.semester,
        academic_year: sylAcademicYear,
        replace_existing: true,
      });
      setMsg(
        `Allocated ${res.data.faculty_name} to "${subj.course_title}" (Sem ${subj.semester} • ${
          sec === 'ALL' ? 'All Sections' : `Sec ${sec}`
        }).`
      );
      loadAll();
    } catch (err: any) {
      setMsg(err?.response?.data?.detail || 'Failed to allocate faculty to subject.');
    } finally {
      setAllocSaving(false);
    }
  };

  const handleBulkAllocateSubjects = async (rowsToAllocate: any[]) => {
    const items = rowsToAllocate
      .map((subj) => {
        const facId = allocFacultyDraft[subj.course_id];
        if (!facId) return null;
        const sec = allocSectionDraft[subj.course_id] || allocDefaultSection || 'A';
        const existingForSec = (subj.allocations || []).find((a: any) => a.section === sec);
        if (sec !== 'ALL' && existingForSec && String(existingForSec.faculty_profile_id) === facId) {
          return null;
        }
        return {
          faculty_profile_id: Number(facId),
          course_id: subj.course_id,
          section: sec,
          semester: subj.semester,
          academic_year: sylAcademicYear,
          replace_existing: true,
        };
      })
      .filter(Boolean);

    if (items.length === 0) {
      setMsg('Choose or change at least one faculty member in the Subject Allocation table first.');
      return;
    }
    setAllocSaving(true);
    setMsg(null);
    try {
      const res = await api.post('/hod/course-assignments/bulk', { items });
      setMsg(`Successfully updated ${res.data.allocated_count} subject-section faculty allocation(s).`);
      loadAll();
    } catch (err: any) {
      setMsg(err?.response?.data?.detail || 'Bulk subject allocation failed.');
    } finally {
      setAllocSaving(false);
    }
  };

  const handleRemoveSubjectAllocation = async (assignmentId: number, label: string, courseId?: number) => {
    setMsg(null);
    try {
      await api.delete(`/hod/course-assignments/${assignmentId}`);
      if (courseId !== undefined) {
        setAllocFacultyDraft((prev) => {
          const next = { ...prev };
          delete next[courseId];
          return next;
        });
      }
      setMsg(`Removed faculty allocation: ${label}.`);
      loadAll();
    } catch (err: any) {
      setMsg(err?.response?.data?.detail || 'Failed to remove allocation.');
    }
  };

  const handleViewSyllabusDetail = async (docId: number) => {
    try {
      const res = await api.get(`/hod/syllabus/${docId}`);
      setPreviewDoc(res.data);
    } catch {
      setMsg('Could not load parsed syllabus details.');
    }
  };

  const handleConfirmHodSyllabus = async (docId: number) => {
    try {
      await api.post(`/hod/syllabus/${docId}/confirm`);
      setMsg('Department syllabus marked as Confirmed.');
      if (previewDoc?.document?.id === docId) {
        setPreviewDoc({ ...previewDoc, document: { ...previewDoc.document, is_confirmed: true } });
      }
      loadAll();
    } catch {
      setMsg('Failed to confirm syllabus document.');
    }
  };

  const handleArchiveHodSyllabus = async (docId: number) => {
    if (!window.confirm('Archive this department syllabus version?')) return;
    try {
      await api.delete(`/hod/syllabus/${docId}`);
      setMsg('Syllabus document archived.');
      loadAll();
    } catch {
      setMsg('Failed to archive syllabus document.');
    }
  };

  if (loading) return <LoadingSkeleton count={3} />;
  if (error) return <ErrorState message={error} onRetry={loadAll} />;

  return (
    <div className="space-y-6">
      {msg && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm font-medium text-[#0F766E]">
          {msg}
        </div>
      )}

      {/* Overview Executive Summary & Quick Actions */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card-surface p-5 flex items-center gap-4">
              <div className="h-11 w-11 rounded-xl bg-indigo-50 text-[#1E3A8A] flex items-center justify-center">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <div className="text-2xl font-extrabold text-[#0B1F3A]">{dashboard?.kpis?.faculty_count || 0}</div>
                <div className="text-xs text-slate-500">Department Faculty</div>
              </div>
            </div>
            <div className="card-surface p-5 flex items-center gap-4">
              <div className="h-11 w-11 rounded-xl bg-teal-50 text-[#0F766E] flex items-center justify-center">
                <GraduationCap className="h-5 w-5" />
              </div>
              <div>
                <div className="text-2xl font-extrabold text-[#0B1F3A]">{dashboard?.kpis?.student_count || 0}</div>
                <div className="text-xs text-slate-500">Department Students</div>
              </div>
            </div>
            <div className="card-surface p-5 flex items-center gap-4">
              <div className="h-11 w-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <BookOpen className="h-5 w-5" />
              </div>
              <div>
                <div className="text-2xl font-extrabold text-[#0B1F3A]">{dashboard?.kpis?.course_assignments || 0}</div>
                <div className="text-xs text-slate-500">Subject In-Charge Links</div>
              </div>
            </div>
            <div className="card-surface p-5 flex items-center gap-4">
              <div className="h-11 w-11 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
                <CheckSquare className="h-5 w-5" />
              </div>
              <div>
                <div className="text-2xl font-extrabold text-[#0B1F3A]">
                  {trainingRequests.filter((r) => (r.status || '').toLowerCase() === 'pending').length}
                </div>
                <div className="text-xs text-slate-500">Pending Training Approvals</div>
              </div>
            </div>
          </div>

          <div className="card-surface p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">Department Quick Actions</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Jump directly to any departmental workflow without duplicate forms.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <Link to="/hod/imports" className="p-4 rounded-xl border border-slate-200 hover:border-[#0F766E] hover:bg-slate-50/70 transition flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                    <UploadCloud className="h-4 w-4 text-[#0F766E]" /> CSV Sync &amp; Assignments
                  </div>
                  <p className="text-xs text-slate-500">Bulk sync faculty/student batches and assign subject in-charges.</p>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
              </Link>
              <Link to="/hod/syllabus" className="p-4 rounded-xl border border-slate-200 hover:border-[#0F766E] hover:bg-slate-50/70 transition flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-[#1E3A8A]" /> Semester Syllabi &amp; Mentors
                  </div>
                  <p className="text-xs text-slate-500">{deptSyllabi.length} syllabus document(s) and {sectionMentors.length} mentor mapping(s).</p>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
              </Link>
              <Link to="/hod/approvals" className="p-4 rounded-xl border border-slate-200 hover:border-[#0F766E] hover:bg-slate-50/70 transition flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                    <CheckSquare className="h-4 w-4 text-amber-600" /> Training Approvals
                  </div>
                  <p className="text-xs text-slate-500">Review {trainingRequests.length} faculty/student training request(s).</p>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
              </Link>
              <Link to="/hod/interests" className="p-4 rounded-xl border border-slate-200 hover:border-[#0F766E] hover:bg-slate-50/70 transition flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                    <Flame className="h-4 w-4 text-rose-600" /> Student Interests
                  </div>
                  <p className="text-xs text-slate-500">Inspect department-wide skill demand &amp; student career trends.</p>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
              </Link>
              <Link to="/hod/faculty" className="p-4 rounded-xl border border-slate-200 hover:border-[#0F766E] hover:bg-slate-50/70 transition flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                    <Users className="h-4 w-4 text-[#1E3A8A]" /> Department Faculty
                  </div>
                  <p className="text-xs text-slate-500">View {faculty.length} faculty members, assignments, and exports.</p>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
              </Link>
              <Link to="/hod/students" className="p-4 rounded-xl border border-slate-200 hover:border-[#0F766E] hover:bg-slate-50/70 transition flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                    <GraduationCap className="h-4 w-4 text-[#0F766E]" /> Department Students
                  </div>
                  <p className="text-xs text-slate-500">Filter {students.length} students by year/section and export rosters.</p>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
              </Link>
            </div>
          </div>

          <SupportInboxPanel
            compact
            roleOptions={['student', 'faculty']}
            title="Department Academic, Course & Faculty Queries"
            subtitle="Course feedback, syllabus queries, and mentor/roster requests from students and faculty in your department."
          />
        </div>
      )}

      {/* Semester Syllabi & Section Mentors Tab */}
      {tab === 'syllabus' && (() => {
        const filteredSyllabi = deptSyllabi.filter((d) =>
          sylFilterSem === 'all' ? true : String(d.semester) === sylFilterSem
        );
        const filteredAllocSubjects = subjectAllocations.filter((s) =>
          allocFilterSem === 'all' ? true : String(s.semester) === allocFilterSem
        );
        const latestExtractedCourseIds = new Set<number>(
          (sylBundleOut?.documents || []).map((doc: any) => Number(doc.course_id))
        );
        const pendingBulkCount = filteredAllocSubjects.filter((subj) => {
          const facId = allocFacultyDraft[subj.course_id];
          if (!facId) return false;
          const sec = allocSectionDraft[subj.course_id] || allocDefaultSection || 'A';
          if (sec === 'ALL') return true;
          const existing = (subj.allocations || []).find((a: any) => a.section === sec);
          return !existing || String(existing.faculty_profile_id) !== facId;
        }).length;
        return (
          <div className="space-y-6">
            {/* 1. Section Mentor Stewardship Table */}
            <div className="card-surface p-6 space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#0B1F3A]">
                  1. Section Mentor Stewardship (Batch Advisors per Year &amp; Section)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Assign one Faculty Mentor to each Year/Section cohort. Mentors track student readiness and can upload shared Semester syllabi for all sections (`A, B, C`) without duplicating across sections.
                </p>
              </div>
              {sectionMentors.length === 0 ? (
                <p className="text-xs text-slate-500">No student cohorts imported yet. Upload a Student CSV first to assign Section Mentors.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-500 uppercase border-b border-slate-200">
                      <tr>
                        <th className="py-2 pr-3">Cohort</th>
                        <th className="py-2 pr-3">Students</th>
                        <th className="py-2 pr-3">Sem Syllabus Status</th>
                        <th className="py-2 pr-3">Student Doubts</th>
                        <th className="py-2 pr-3">Assigned Mentor</th>
                        <th className="py-2 text-right">Assign / Update Mentor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sectionMentors.map((row) => {
                        const key = `${row.semester}-${row.section}`;
                        return (
                          <tr key={key}>
                            <td className="py-2.5 pr-3 font-bold text-[#0B1F3A]">
                              Year {row.year} • Sem {row.semester} • Sec {row.section}
                            </td>
                            <td className="py-2.5 pr-3">{row.student_count}</td>
                            <td className="py-2.5 pr-3">
                              {row.semester_syllabus_count > 0 ? (
                                <span className="px-2 py-0.5 rounded-md bg-teal-50 text-[#0F766E] font-semibold">
                                  {row.semester_syllabus_count} Subject(s) • {row.confirmed_syllabus_count} Confirmed
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 font-semibold">
                                  No Sem {row.semester} Syllabus Yet
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 text-slate-600">
                              {row.doubt_count ? `${row.doubt_count} (Top: ${row.top_doubt_topic})` : '0'}
                            </td>
                            <td className="py-2.5 pr-3">
                              {row.mentor_name ? `${row.mentor_name} (${row.mentor_college_id})` : 'Unassigned'}
                            </td>
                            <td className="py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <select
                                  value={mentorDraft[key] || ''}
                                  onChange={(e) => setMentorDraft({ ...mentorDraft, [key]: e.target.value })}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                                >
                                  <option value="">Select Mentor...</option>
                                  {faculty.map((f) => (
                                    <option key={f.id} value={f.id}>
                                      {f.full_name} ({f.college_id})
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => handleAssignSectionMentor(row.semester, row.section)}
                                  className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#1E3A8A]"
                                >
                                  Save Mentor
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 2. Semester-by-Semester Multimodal Syllabus Importer */}
            <form onSubmit={handleHodSemesterUpload} className="card-surface p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
                    <Layers className="h-4 w-4 text-[#0F766E]" />
                    2. Semester-by-Semester Shared Syllabus Importer (Upload File or Paste Text)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Upload a semester booklet (PDF, scanned/handwritten, DOCX/DOC, PNG/JPG) or paste syllabus subjects directly. AI extracts every subject, unit, lesson, and topic once across all sections (`A, B, C`) for instant faculty allocation below.
                  </p>
                </div>
                <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs font-semibold shrink-0">
                  <button
                    type="button"
                    onClick={() => setSylInputMode('file')}
                    className={`px-3 py-1.5 rounded-lg transition ${
                      sylInputMode === 'file' ? 'bg-[#0B1F3A] text-white shadow-sm' : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    Upload File
                  </button>
                  <button
                    type="button"
                    onClick={() => setSylInputMode('paste')}
                    className={`px-3 py-1.5 rounded-lg transition ${
                      sylInputMode === 'paste' ? 'bg-[#0B1F3A] text-white shadow-sm' : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    Paste Syllabus Text
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Semester</label>
                  <select
                    value={sylSemester}
                    onChange={(e) => setSylSemester(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                      <option key={s} value={s}>Semester {s} (Year {Math.ceil(s / 2)})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Academic Year</label>
                  <input
                    type="text"
                    value={sylAcademicYear}
                    onChange={(e) => setSylAcademicYear(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Regulation / Version</label>
                  <input
                    type="text"
                    value={sylVersion}
                    onChange={(e) => setSylVersion(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Notes</label>
                  <input
                    type="text"
                    value={sylNotes}
                    onChange={(e) => setSylNotes(e.target.value)}
                    placeholder="e.g. R22 CSE Sem 3 Official"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sylAutoConfirm}
                  onChange={(e) => setSylAutoConfirm(e.target.checked)}
                  className="rounded border-slate-300 text-[#0F766E]"
                />
                <span>Mark extracted subjects as Regulation-Confirmed immediately (Subject In-Charges can still edit &amp; run Gap Analysis)</span>
              </label>

              {sylInputMode === 'file' ? (
                <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-2xl p-5 cursor-pointer hover:border-[#0F766E] hover:bg-slate-50 transition">
                  <UploadCloud className="h-7 w-7 text-[#0F766E] mb-1.5" />
                  <span className="text-sm font-semibold text-[#0B1F3A]">
                    {sylFile ? sylFile.name : `Choose Semester ${sylSemester} Syllabus (PDF / DOCX / DOC / Handwritten Image / TXT)`}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.doc,.rtf,.txt,.md,.png,.jpg,.jpeg,.webp,.bmp"
                    className="hidden"
                    onChange={(e) => setSylFile(e.target.files?.[0] || null)}
                  />
                </label>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                    <span>Paste Full Semester Syllabus or Subject List</span>
                    <span className={sylPastedText.trim().length >= 20 ? 'text-[#0F766E]' : 'text-slate-400'}>
                      {sylPastedText.trim().length} characters
                    </span>
                  </div>
                  <textarea
                    rows={7}
                    value={sylPastedText}
                    onChange={(e) => setSylPastedText(e.target.value)}
                    placeholder={
                      'Paste subjects, units, lessons, and topics for this semester...\nExample:\nCS301 Data Structures: Unit 1 Arrays, Stacks & Queues; Unit 2 Linked Lists, Trees & Graphs...\nCS302 Database Management Systems: Unit 1 ER Modeling & SQL; Unit 2 Normalization & Transactions...'
                    }
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E] bg-slate-50 focus:bg-white"
                  />
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={
                    sylUploading ||
                    (sylInputMode === 'file' ? !sylFile : sylPastedText.trim().length < 20)
                  }
                  className="px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50"
                >
                  {sylUploading
                    ? 'Extracting Subjects, Lessons & Topics...'
                    : sylInputMode === 'paste'
                    ? `Extract Pasted Semester ${sylSemester} Subjects`
                    : `Upload & Extract Semester ${sylSemester} Syllabus`}
                </button>
              </div>

              {sylBundleOut && sylBundleOut.documents?.length > 0 && (
                <div className="p-4 rounded-xl bg-teal-50 border border-teal-200 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-[#0F766E]" />
                      Extracted {sylBundleOut.subjects_count} Subject(s) ({sylBundleOut.extraction_method})
                      {sylBundleOut.vision_pages_used > 0 ? ` • ${sylBundleOut.vision_pages_used} page(s) read via Vision AI` : ''}
                    </div>
                    <a
                      href="#hod-subject-allocation"
                      className="font-bold text-[#0F766E] hover:underline"
                    >
                      Allocate Faculty Below ↓
                    </a>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {sylBundleOut.documents.map((doc: any) => (
                      <button
                        type="button"
                        key={doc.document_id}
                        onClick={() => handleViewSyllabusDetail(doc.document_id)}
                        className="text-left p-2.5 rounded-lg bg-white border border-teal-200 hover:border-[#0B1F3A]"
                      >
                        <div className="font-bold text-[#0B1F3A]">{doc.course_title}</div>
                        <div className="text-slate-500">{doc.units_count} Units • {doc.lessons_count} Lessons • {doc.topics_count} Topics</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </form>

            {/* 3. Subject-Faculty Allocation Matrix (From Pasted / Uploaded Syllabus Subjects) */}
            <div id="hod-subject-allocation" className="card-surface p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#0B1F3A]">
                    3. Subject–Faculty Allocation (By Pasted / Uploaded Syllabus Subjects)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Assign a Faculty Subject In-Charge directly per extracted syllabus subject and section (matching Section Mentor Stewardship above). Matching students in that semester and section are enrolled automatically.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter allocation semester"
                    value={allocFilterSem}
                    onChange={(e) => setAllocFilterSem(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    <option value="all">All Semesters</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                      <option key={s} value={String(s)}>Semester {s}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Default target section"
                    value={allocDefaultSection}
                    onChange={(e) => {
                      const nextSec = e.target.value;
                      setAllocDefaultSection(nextSec);
                      const updatedSecs: Record<number, string> = {};
                      const updatedFacs: Record<number, string> = { ...allocFacultyDraft };
                      filteredAllocSubjects.forEach((subj) => {
                        updatedSecs[subj.course_id] = nextSec;
                        const match = (subj.allocations || []).find((a: any) => a.section === nextSec);
                        updatedFacs[subj.course_id] = match ? String(match.faculty_profile_id) : '';
                      });
                      setAllocSectionDraft((prev) => ({ ...prev, ...updatedSecs }));
                      setAllocFacultyDraft(updatedFacs);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    <option value="A">Target: Sec A</option>
                    <option value="B">Target: Sec B</option>
                    <option value="C">Target: Sec C</option>
                    <option value="ALL">Target: All Cohort Sections</option>
                  </select>
                  {pendingBulkCount > 0 && faculty.length > 0 && (
                    <button
                      type="button"
                      disabled={allocSaving}
                      onClick={() => handleBulkAllocateSubjects(filteredAllocSubjects)}
                      className="px-3.5 py-1.5 rounded-xl bg-[#0F766E] hover:bg-teal-700 text-white text-xs font-bold disabled:opacity-50"
                    >
                      {allocSaving ? 'Allocating...' : `Allocate All Selected (${pendingBulkCount})`}
                    </button>
                  )}
                </div>
              </div>

              {filteredAllocSubjects.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No syllabus subjects found for this filter. Paste syllabus text or upload a semester file in Section 2 above to extract subjects for faculty allocation.
                </p>
              ) : faculty.length === 0 ? (
                <p className="text-xs text-amber-700 font-medium">
                  Import or onboard department faculty members in CSV Sync first before allocating subjects.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-500 uppercase border-b border-slate-200">
                      <tr>
                        <th className="py-2 pr-3">Syllabus Subject</th>
                        <th className="py-2 pr-3">Sem &amp; Coverage</th>
                        <th className="py-2 pr-3">Allocated Faculty (Sections)</th>
                        <th className="py-2 pr-3">Target Section</th>
                        <th className="py-2 text-right">Assign Subject In-Charge</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredAllocSubjects.map((subj) => {
                        const rowSec = allocSectionDraft[subj.course_id] || allocDefaultSection || 'A';
                        const semSections = Array.from(
                          new Set([...(sectionsBySem[String(subj.semester)] || []), 'A', 'B', 'C'])
                        ).sort();
                        const isJustExtracted = latestExtractedCourseIds.has(Number(subj.course_id));
                        return (
                          <tr key={`${subj.course_id}-${subj.semester}`}>
                            <td className="py-2.5 pr-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-[#0B1F3A]">{subj.course_title}</span>
                                {isJustExtracted && (
                                  <span className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-[#0F766E] text-[10px] font-bold">
                                    Just Extracted
                                  </span>
                                )}
                                {subj.is_pasted && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                                    Pasted
                                  </span>
                                )}
                              </div>
                              <div className="text-slate-500 mt-0.5">{subj.domain}</div>
                            </td>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              <span className="font-semibold text-[#0B1F3A]">Sem {subj.semester}</span>
                              {subj.units_count > 0 && (
                                <span className="block text-slate-500">
                                  {subj.units_count}U • {subj.lessons_count}L • {subj.topics_count}T
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 pr-3">
                              {(subj.allocations || []).length === 0 ? (
                                <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 font-semibold">
                                  Unassigned
                                </span>
                              ) : (
                                <div className="flex flex-wrap gap-1.5">
                                  {(subj.allocations || []).map((al: any) => (
                                    <span
                                      key={al.assignment_id}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 border border-teal-200 text-[#0F766E] font-semibold"
                                    >
                                      Sec {al.section}: {al.faculty_name}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleRemoveSubjectAllocation(
                                            al.assignment_id,
                                            `${subj.course_title} Sec ${al.section}`,
                                            subj.course_id
                                          )
                                        }
                                        className="ml-0.5 text-teal-700 hover:text-rose-700"
                                        title="Remove allocation"
                                        aria-label={`Remove ${al.faculty_name} from Sec ${al.section}`}
                                      >
                                        <X className="h-3 w-3" />
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              <select
                                aria-label={`Section for ${subj.course_title}`}
                                value={rowSec}
                                onChange={(e) => {
                                  const nextSec = e.target.value;
                                  setAllocSectionDraft({ ...allocSectionDraft, [subj.course_id]: nextSec });
                                  const match = (subj.allocations || []).find((a: any) => a.section === nextSec);
                                  setAllocFacultyDraft({
                                    ...allocFacultyDraft,
                                    [subj.course_id]: match ? String(match.faculty_profile_id) : '',
                                  });
                                }}
                                className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                              >
                                {semSections.map((s) => (
                                  <option key={s} value={s}>Sec {s}</option>
                                ))}
                                <option value="ALL">All Cohort Sections</option>
                              </select>
                            </td>
                            <td className="py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <select
                                  aria-label={`Faculty for ${subj.course_title}`}
                                  value={allocFacultyDraft[subj.course_id] || ''}
                                  onChange={(e) =>
                                    setAllocFacultyDraft({
                                      ...allocFacultyDraft,
                                      [subj.course_id]: e.target.value,
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs max-w-[210px]"
                                >
                                  <option value="">Select Faculty...</option>
                                  {faculty.map((f) => (
                                    <option key={f.id} value={f.id}>
                                      {f.full_name} ({f.college_id})
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={allocSaving}
                                  onClick={() => handleAllocateSubject(subj)}
                                  className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#1E3A8A] disabled:opacity-50"
                                >
                                  Allocate
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 4. Department Shared Syllabus Inventory */}
            <div className="card-surface p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-[#0B1F3A]">
                  4. Department Shared Curriculum Pool ({filteredSyllabi.length})
                </h2>
                <select
                  value={sylFilterSem}
                  onChange={(e) => setSylFilterSem(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="all">All Semesters</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                    <option key={s} value={String(s)}>Semester {s}</option>
                  ))}
                </select>
              </div>
              {filteredSyllabi.length === 0 ? (
                <p className="text-xs text-slate-500">No semester syllabi uploaded in this department yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-500 uppercase border-b border-slate-200">
                      <tr>
                        <th className="py-2 pr-3">Subject &amp; File</th>
                        <th className="py-2 pr-3">Sem / Scope</th>
                        <th className="py-2 pr-3">Units / Lessons / Topics</th>
                        <th className="py-2 pr-3">Uploaded By</th>
                        <th className="py-2 pr-3">Confirmation</th>
                        <th className="py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredSyllabi.map((d) => (
                        <tr key={d.id} className={!d.is_active ? 'opacity-55' : ''}>
                          <td className="py-2.5 pr-3">
                            <div className="font-bold text-[#0B1F3A]">{d.course_title}</div>
                            <div className="text-slate-500">{d.file_name} ({d.version_label})</div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <span className="font-semibold">Sem {d.semester}</span>
                            <span className="block text-[10px] text-[#0F766E]">{d.scope}</span>
                          </td>
                          <td className="py-2.5 pr-3 text-slate-600">
                            {d.units_count}U • {d.lessons_count}L • {d.topics_count}T
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="font-medium text-slate-700">{d.uploaded_by}</div>
                            <span className="uppercase text-[10px] text-slate-400">{d.uploaded_by_role}</span>
                          </td>
                          <td className="py-2.5 pr-3">
                            {d.is_confirmed ? (
                              <span className="text-[#0F766E] font-semibold">Confirmed</span>
                            ) : (
                              <span className="text-amber-700">Pending Review</span>
                            )}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              onClick={() => handleViewSyllabusDetail(d.id)}
                              className="px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-white font-semibold inline-flex items-center gap-1"
                            >
                              <Eye className="h-3 w-3" /> Lessons
                            </button>
                            {!d.is_confirmed && d.is_active && (
                              <button
                                type="button"
                                onClick={() => handleConfirmHodSyllabus(d.id)}
                                className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white font-semibold inline-flex items-center gap-1"
                              >
                                <ShieldCheck className="h-3 w-3" /> Confirm
                              </button>
                            )}
                            {d.is_active && (
                              <button
                                type="button"
                                onClick={() => handleArchiveHodSyllabus(d.id)}
                                className="p-1.5 rounded-lg border border-slate-300 text-rose-600 hover:bg-rose-50 inline-flex items-center"
                                title="Archive"
                              >
                                <Archive className="h-3 w-3" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 5. Department Curated & Peer-Shared Resources */}
            {deptResources.length > 0 && (
              <div className="card-surface p-6 space-y-3">
                <h2 className="text-base font-bold text-[#0B1F3A]">
                  5. Faculty &amp; Peer-Shared Learning Resources ({deptResources.length})
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {deptResources.slice(0, 8).map((r) => (
                    <div key={r.id} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <a href={r.url} target="_blank" rel="noreferrer" className="font-bold text-[#0B1F3A] hover:underline truncate block">
                          {r.title}
                        </a>
                        <div className="text-slate-500">
                          {r.domain} • {r.resource_type} • {r.upvotes} upvotes ({r.source_scope})
                        </div>
                      </div>
                      {r.source_scope !== 'curated' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.post(`/hod/resources/${r.id}/promote`);
                            setMsg(`Promoted "${r.title}" to official Department Curated resource.`);
                            loadAll();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white font-semibold shrink-0"
                        >
                          Promote
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Preview Modal for Extracted Units -> Lessons -> Topics */}
            {previewDoc && (
              <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4 shadow-xl">
                  <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
                    <div>
                      <div className="text-xs font-semibold text-[#0F766E]">
                        Sem {previewDoc.document.semester} • {previewDoc.document.scope} • Uploaded by {previewDoc.document.uploaded_by}
                      </div>
                      <h3 className="text-lg font-bold text-[#0B1F3A]">
                        {previewDoc.parsed.course_code}: {previewDoc.parsed.course_title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(null)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="space-y-3 text-xs">
                    <div className="font-bold text-[#0B1F3A]">Units, Lessons &amp; Topics</div>
                    {(previewDoc.parsed.units || []).map((u: any, idx: number) => (
                      <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        <div className="font-bold text-[#0B1F3A]">{u.unit}</div>
                        {(u.lessons && u.lessons.length > 0 ? u.lessons : [{ lesson_title: u.unit, topics: u.topics || [] }]).map(
                          (l: any, lIdx: number) => (
                            <div key={lIdx} className="pl-3 border-l-2 border-teal-300 space-y-0.5">
                              <div className="font-semibold text-slate-800">
                                {l.lesson_title} {l.hours ? `(${l.hours})` : ''}
                              </div>
                              <div className="text-slate-600">{(l.topics || []).join(' • ')}</div>
                            </div>
                          )
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                    {!previewDoc.document.is_confirmed && (
                      <button
                        type="button"
                        onClick={() => handleConfirmHodSyllabus(previewDoc.document.id)}
                        className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
                      >
                        Confirm Syllabus
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(null)}
                      className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Sync & Assignment Section */}
      {tab === 'imports' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Faculty CSV Sync */}
          <div className="card-surface p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#0B1F3A]">1. Faculty CSV Sync (Auto-linked to You)</h2>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate('faculty')}
                  className="text-xs font-semibold text-[#1E3A8A] inline-flex items-center gap-1 hover:underline"
                >
                  <Download className="h-3.5 w-3.5" /> Template CSV
                </button>
                <button
                  type="button"
                  onClick={() => handleExportCsv('faculty')}
                  className="text-xs font-semibold text-[#0F766E] inline-flex items-center gap-1 hover:underline"
                >
                  <Download className="h-3.5 w-3.5" /> Export Current CSV
                </button>
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Columns: <code>full_name, email, college_id, designation, status, temp_password</code>. Re-upload anytime to add or update faculty.
            </p>
            <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-slate-300 cursor-pointer hover:border-[#0F766E] text-sm">
              <UploadCloud className="h-4 w-4 text-[#0F766E]" />
              <span>{facultyFile ? facultyFile.name : 'Choose Faculty CSV...'}</span>
              <input type="file" accept=".csv" className="hidden" onChange={(e) => setFacultyFile(e.target.files?.[0] || null)} />
            </label>
            <button
              onClick={() => handleSyncUpload('faculty')}
              disabled={!facultyFile}
              className="w-full py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold disabled:opacity-50"
            >
              Sync Faculty CSV
            </button>
          </div>

          {/* Student CSV Sync (By Year & Section) */}
          <div className="card-surface p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#0B1F3A]">2. Student CSV Sync (By Year &amp; Section)</h2>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate('students')}
                  className="text-xs font-semibold text-[#1E3A8A] inline-flex items-center gap-1 hover:underline"
                >
                  <Download className="h-3.5 w-3.5" /> Template CSV
                </button>
                <button
                  type="button"
                  onClick={() => handleExportCsv('students')}
                  className="text-xs font-semibold text-[#0F766E] inline-flex items-center gap-1 hover:underline"
                >
                  <Download className="h-3.5 w-3.5" /> Export Current
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Year</label>
                <select
                  value={batchYear}
                  onChange={(e) => {
                    const y = Number(e.target.value);
                    setBatchYear(y);
                    setBatchSemester(y * 2 - 1);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value={1}>1st Year</option>
                  <option value={2}>2nd Year</option>
                  <option value={3}>3rd Year</option>
                  <option value={4}>4th Year</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Semester</label>
                <select
                  value={batchSemester}
                  onChange={(e) => {
                    const s = Number(e.target.value);
                    setBatchSemester(s);
                    setBatchYear(Math.ceil(s / 2));
                  }}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                    <option key={s} value={s}>Sem {s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Section</label>
                <input
                  type="text"
                  maxLength={4}
                  value={batchSection}
                  onChange={(e) => setBatchSection(e.target.value.toUpperCase())}
                  placeholder="A"
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs uppercase"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Default Mentor</label>
                <select
                  value={batchMentor}
                  onChange={(e) => setBatchMentor(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="">From CSV / None</option>
                  {faculty.map((f) => (
                    <option key={f.id} value={f.college_id}>
                      {f.full_name} ({f.college_id})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={applyBatchToAll}
                onChange={(e) => setApplyBatchToAll(e.target.checked)}
                className="rounded border-slate-300 text-[#0F766E]"
              />
              <span>Apply Year {batchYear} (Sem {batchSemester}) &amp; Section {batchSection || 'A'} to all rows in this CSV</span>
            </label>

            <p className="text-[11px] text-slate-500">
              Minimum CSV columns: <code>full_name, email, college_id</code> (optional: <code>degree, graduation_year, mentor_faculty_identifier, status, temp_password</code>).
            </p>
            <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-slate-300 cursor-pointer hover:border-[#0F766E] text-sm">
              <UploadCloud className="h-4 w-4 text-[#0F766E]" />
              <span>{studentFile ? studentFile.name : `Choose Year ${batchYear} Sec ${batchSection || 'A'} CSV...`}</span>
              <input type="file" accept=".csv" className="hidden" onChange={(e) => setStudentFile(e.target.files?.[0] || null)} />
            </label>
            <button
              onClick={() => handleSyncUpload('students')}
              disabled={!studentFile}
              className="w-full py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold disabled:opacity-50"
            >
              Sync Year {batchYear} • Sec {batchSection || 'A'} CSV
            </button>
          </div>
        </div>
      )}

      {/* Saved Newly Provisioned Faculty & Student Credentials */}
      {(syncResult || lastFacultyCreds.length > 0 || lastStudentCreds.length > 0) && (
        <div className="space-y-4">
          {syncResult?.errors?.length > 0 && (
            <div className="card-surface p-4 bg-red-50 border border-red-200 text-xs text-red-700 space-y-1">
              <div className="font-bold">Last Sync Errors ({syncResult.errors.length})</div>
              {syncResult.errors.map((e: any, idx: number) => (
                <div key={idx}>Row {e.row}: {e.error}</div>
              ))}
            </div>
          )}

          {[
            { label: 'Newly Provisioned Faculty Credentials', creds: lastFacultyCreds, filePrefix: 'new_faculty_credentials' },
            { label: 'Newly Provisioned Student Credentials', creds: lastStudentCreds, filePrefix: 'new_student_credentials' },
          ]
            .filter((grp) => grp.creds.length > 0)
            .map((grp) => (
              <div key={grp.filePrefix} className="card-surface p-5 space-y-3 border border-teal-200">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-[#0F766E]" /> {grp.label} ({grp.creds.length})
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Share these temporary passwords securely; users will set a personal password on first login.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => downloadCredentialsCsv(grp.creds, `${grp.filePrefix}.csv`)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Download className="h-3.5 w-3.5" /> Download CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadCredentialsPdf(grp.creds, grp.label, `${grp.filePrefix}.pdf`)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <FileText className="h-3.5 w-3.5" /> Download PDF Slip
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto max-h-56 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-500 uppercase border-b border-slate-200">
                      <tr>
                        <th className="py-1.5 pr-3">Name</th>
                        <th className="py-1.5 pr-3">College ID</th>
                        <th className="py-1.5 pr-3">Email</th>
                        <th className="py-1.5 pr-3">Batch / Designation</th>
                        <th className="py-1.5">Temp Password</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {grp.creds.map((c: any, idx: number) => (
                        <tr key={idx}>
                          <td className="py-1.5 pr-3 font-semibold text-[#0B1F3A]">{c.full_name}</td>
                          <td className="py-1.5 pr-3">{c.college_id}</td>
                          <td className="py-1.5 pr-3 text-slate-600">{c.email}</td>
                          <td className="py-1.5 pr-3 text-slate-600">{c.batch || '—'}</td>
                          <td className="py-1.5 font-mono font-bold text-[#0F766E]">{c.temp_password}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
        </div>
      )}

      {/* Subject In-Charge Assignment */}
      {tab === 'imports' && faculty.length > 0 && courses.length > 0 && (
        <form onSubmit={handleAssignCourse} className="card-surface p-6 space-y-4">
          <h2 className="text-base font-bold text-[#0B1F3A]">3. Assign Subject In-Charge (Auto-Enrolls Matching Students)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select value={assignFacultyId} onChange={(e) => setAssignFacultyId(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
              {faculty.map((f) => (
                <option key={f.id} value={f.id}>{f.full_name} ({f.college_id})</option>
              ))}
            </select>
            <select value={assignCourseId} onChange={(e) => setAssignCourseId(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
            <input type="text" placeholder="Section (e.g. A)" value={assignSection} onChange={(e) => setAssignSection(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
            <input type="number" min={1} max={12} placeholder="Semester" value={assignSemester} onChange={(e) => setAssignSemester(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          </div>
          <button type="submit" className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold">
            Assign Subject In-Charge
          </button>
        </form>
      )}

      {/* Faculty List */}
      {tab === 'faculty' && (
        <div className="card-surface p-6 overflow-x-auto space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#0B1F3A]">Department Faculty ({faculty.length})</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleResetAndExportCredentials({ targetRole: 'faculty', scope: 'pending_only', format: 'csv' })}
                className="px-3 py-1.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <KeyRound className="h-3.5 w-3.5" /> Pending Faculty Creds (CSV)
              </button>
              <button
                type="button"
                onClick={() => handleResetAndExportCredentials({ targetRole: 'faculty', scope: 'pending_only', format: 'pdf' })}
                className="px-3 py-1.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <FileText className="h-3.5 w-3.5" /> Pending Faculty Creds (PDF)
              </button>
            </div>
          </div>
          <table className="w-full text-xs text-left">
            <thead className="text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Email / ID</th>
                <th className="py-2 pr-3">Designation</th>
                <th className="py-2 pr-3">Mentees</th>
                <th className="py-2 pr-3">Subjects</th>
                <th className="py-2 pr-3">Account</th>
                <th className="py-2 text-right">Credentials</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {faculty.map((f) => (
                <tr key={f.id}>
                  <td className="py-2.5 pr-3 font-semibold text-[#0B1F3A]">{f.full_name}</td>
                  <td className="py-2.5 pr-3 text-slate-600">{f.email} ({f.college_id})</td>
                  <td className="py-2.5 pr-3">{f.designation}</td>
                  <td className="py-2.5 pr-3">{f.mentee_count}</td>
                  <td className="py-2.5 pr-3">
                    {f.assignments?.map((a: any) => `${a.course_title} (Sem ${a.semester}-${a.section})`).join(', ') || '—'}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`px-2 py-0.5 rounded-md font-semibold ${
                        f.must_change_password ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {f.must_change_password ? 'Pending Setup' : f.status}
                    </span>
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        handleResetAndExportCredentials({
                          targetRole: 'faculty',
                          scope: 'selected',
                          userIds: [f.user_id],
                          format: 'csv',
                        })
                      }
                      className="px-2.5 py-1 rounded-lg border border-slate-300 hover:bg-slate-50 text-[11px] font-semibold text-[#0B1F3A]"
                    >
                      Reset &amp; Download
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Students List */}
      {tab === 'students' && (() => {
        const availableSections = Array.from(new Set(students.map((s) => s.section || 'A'))).sort();
        const filteredStudents = students.filter((s) => {
          const stuYear = s.year || Math.ceil((s.semester || 1) / 2);
          if (filterYear !== 'all' && stuYear !== Number(filterYear)) return false;
          if (filterSection !== 'all' && (s.section || 'A') !== filterSection) return false;
          return true;
        });
        return (
          <div className="card-surface p-6 overflow-x-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[#0B1F3A]">
                Department Students ({filteredStudents.length} / {students.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter students by year"
                  value={filterYear}
                  onChange={(e) => setFilterYear(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="all">All Years</option>
                  <option value="1">1st Year</option>
                  <option value="2">2nd Year</option>
                  <option value="3">3rd Year</option>
                  <option value="4">4th Year</option>
                </select>
                <select
                  aria-label="Filter students by section"
                  value={filterSection}
                  onChange={(e) => setFilterSection(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="all">All Sections</option>
                  {availableSections.map((sec) => (
                    <option key={sec} value={sec}>Section {sec}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleExportCsv('students')}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-[#0F766E] hover:bg-slate-50 inline-flex items-center gap-1"
                >
                  <Download className="h-3.5 w-3.5" /> Export Roster
                </button>
                <button
                  type="button"
                  onClick={() => handleResetAndExportCredentials({ targetRole: 'students', scope: 'pending_only', format: 'csv' })}
                  className="px-3 py-1.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <KeyRound className="h-3.5 w-3.5" /> Pending Creds (CSV)
                </button>
                <button
                  type="button"
                  onClick={() => handleResetAndExportCredentials({ targetRole: 'students', scope: 'pending_only', format: 'pdf' })}
                  className="px-3 py-1.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <FileText className="h-3.5 w-3.5" /> Pending Creds (PDF)
                </button>
              </div>
            </div>
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Roll / Email</th>
                  <th className="py-2 pr-3">Year / Sem / Sec</th>
                  <th className="py-2 pr-3">Faculty Mentor</th>
                  <th className="py-2 pr-3">Subjects Enrolled</th>
                  <th className="py-2 pr-3">Account</th>
                  <th className="py-2 text-right">Credentials</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-3 font-semibold text-[#0B1F3A]">{s.full_name}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{s.college_id} • {s.email}</td>
                    <td className="py-2.5 pr-3">
                      Year {s.year || Math.ceil((s.semester || 1) / 2)} • Sem {s.semester} - {s.section}
                    </td>
                    <td className="py-2.5 pr-3">{s.mentor_faculty_name ? `${s.mentor_faculty_name} (${s.mentor_faculty_college_id})` : '—'}</td>
                    <td className="py-2.5 pr-3">{s.enrolled_courses_count}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded-md font-semibold ${
                          s.must_change_password ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {s.must_change_password ? 'Pending Setup' : s.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          handleResetAndExportCredentials({
                            targetRole: 'students',
                            scope: 'selected',
                            userIds: [s.user_id],
                            format: 'csv',
                          })
                        }
                        className="px-2.5 py-1 rounded-lg border border-slate-300 hover:bg-slate-50 text-[11px] font-semibold text-[#0B1F3A]"
                      >
                        Reset &amp; Download
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })()}

      {/* HOD Student Interest Report */}
      {tab === 'interests' && (
        <div className="card-surface p-6 space-y-4">
          <h2 className="text-base font-bold text-[#0B1F3A]">Department Student Interest &amp; Demand Report</h2>
          {!interestReport ? (
            <p className="text-xs text-slate-500">Loading student interest report...</p>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#0B1F3A] text-white text-sm space-y-1">
                <p>{interestReport.executive_summary}</p>
                <p className="text-xs text-teal-300">{interestReport.cross_year_bridge_insight}</p>
              </div>
              {interestReport.majority_clusters?.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {interestReport.majority_clusters.map((c: any, idx: number) => (
                    <div key={idx} className="p-4 rounded-xl border border-slate-200 space-y-1 text-xs">
                      <div className="flex justify-between font-bold text-[#0B1F3A]">
                        <span>{c.topic_cluster}</span>
                        <span className="text-amber-700">{c.student_count} Requests</span>
                      </div>
                      <p className="text-slate-600">{c.domain} • {c.syllabus_coverage_status} • Avg Readiness: {c.avg_readiness_score}%</p>
                      <p className="text-[#0F766E]">{c.recommended_action}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No student learning interest logs recorded in this department yet.</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* HOD Training & Session Approvals */}
      {tab === 'approvals' && (
        <div className="card-surface p-6 space-y-4">
          <h2 className="text-base font-bold text-[#0B1F3A]">
            Department Training &amp; Student Session Approvals ({trainingRequests.length})
          </h2>
          {trainingRequests.length === 0 ? (
            <p className="text-xs text-slate-500">No faculty training or student session requests submitted yet.</p>
          ) : (
            <div className="space-y-3">
              {trainingRequests.map((tr: any) => (
                <div key={tr.id} className="p-4 rounded-xl border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-[#0F766E]">
                      {tr.request_type} • {tr.domain} • By {tr.faculty_name} ({tr.student_demand_count} Student Requests)
                    </div>
                    <div className="font-bold text-sm text-[#0B1F3A]">{tr.title}</div>
                    <p className="text-xs text-slate-600">{tr.justification}</p>
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold">
                      Status: {tr.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      onClick={() => handleTrainingDecision(tr.id, 'Approved')}
                      className="px-3 py-1.5 rounded-lg bg-[#0F766E] text-white text-xs font-semibold"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => handleTrainingDecision(tr.id, 'Scheduled')}
                      className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold"
                    >
                      Schedule
                    </button>
                    <button
                      onClick={() => handleTrainingDecision(tr.id, 'Rejected')}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
