import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  BookOpen,
  CheckCircle2,
  Eye,
  FileText,
  Layers,
  RefreshCw,
  UploadCloud,
} from 'lucide-react';
import { StatusBadge } from '../components/FacultyBadges';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface AssignedCourse {
  id: number;
  title: string;
  section: string;
  academic_year: string;
  semester: number;
}

interface MentorBatch {
  year: number;
  semester: number;
  section: string;
  student_count: number;
}

interface SyllabusDoc {
  id: number;
  course_id: number;
  course_title: string;
  document_type: string;
  file_name: string;
  version_label: string;
  academic_year: string;
  semester: number;
  section: string;
  scope?: string;
  parsing_status: string;
  parsing_error?: string | null;
  is_active: boolean;
  is_confirmed: boolean;
  uploaded_by: string;
  uploaded_by_role?: string;
  units_count?: number;
  lessons_count?: number;
  topics_count?: number;
  created_at: string;
}

interface BundleCreatedDoc {
  document_id: number;
  course_code: string;
  course_title: string;
  domain: string;
  credits: number;
  units_count: number;
  lessons_count: number;
  topics_count: number;
}

export const FacultySyllabusPage: React.FC = () => {
  const [courses, setCourses] = useState<AssignedCourse[]>([]);
  const [docs, setDocs] = useState<SyllabusDoc[]>([]);
  const [isMentor, setIsMentor] = useState(false);
  const [mentorBatches, setMentorBatches] = useState<MentorBatch[]>([]);
  const [uploadMode, setUploadMode] = useState<'semester' | 'single'>('semester');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Shared upload metadata
  const [courseId, setCourseId] = useState<number | ''>('');
  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [semester, setSemester] = useState(1);
  const [section, setSection] = useState('ALL');
  const [docType, setDocType] = useState('Syllabus');
  const [versionLabel, setVersionLabel] = useState('v1.0');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [errBanner, setErrBanner] = useState<string | null>(null);
  const [bundleResult, setBundleResult] = useState<{
    extraction_method: string;
    vision_pages_used: number;
    subjects_count: number;
    documents: BundleCreatedDoc[];
  } | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, dRes, pRes] = await Promise.all([
        api.get<AssignedCourse[]>('/faculty/courses'),
        api.get<SyllabusDoc[]>('/faculty/syllabus'),
        api.get<{ is_mentor?: boolean; mentor_batches?: MentorBatch[] }>('/faculty/profile'),
      ]);
      setCourses(cRes.data);
      if (cRes.data.length > 0 && !courseId) {
        setCourseId(cRes.data[0].id);
      }
      setDocs(dRes.data);
      const mb = pRes.data.mentor_batches || [];
      setIsMentor(Boolean(pRes.data.is_mentor));
      setMentorBatches(mb);
      if (mb.length > 0) {
        setSemester(mb[0].semester);
        setUploadMode('semester');
      } else if (cRes.data.length > 0) {
        setSemester(cRes.data[0].semester || 6);
      }
    } catch {
      setError('Unable to load syllabus documents.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSemesterBundleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setErrBanner('Please choose a PDF, DOCX, DOC, TXT, or syllabus image file.');
      return;
    }
    setUploading(true);
    setBanner(null);
    setErrBanner(null);
    setBundleResult(null);
    try {
      const fd = new FormData();
      fd.append('semester', String(semester));
      fd.append('academic_year', academicYear);
      fd.append('version_label', versionLabel);
      fd.append('notes', notes);
      fd.append('file', file);

      const res = await api.post('/faculty/syllabus/semester-upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 360000,
      });
      setBundleResult(res.data);
      setBanner(
        `Extracted ${res.data.subjects_count} subject(s) for Semester ${res.data.semester} (shared across all sections via ${res.data.extraction_method}).`
      );
      setFile(null);
      setNotes('');
      loadData();
    } catch (err: any) {
      if (err?.code === 'ECONNABORTED') {
        setErrBanner('Extraction is still finishing in the background. Refreshing your syllabus list...');
        loadData();
      } else {
        setErrBanner(err?.response?.data?.detail || 'Semester syllabus extraction failed.');
      }
    } finally {
      setUploading(false);
    }
  };

  const handleSingleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !courseId) {
      setErrBanner('Please select an assigned course and choose a syllabus file.');
      return;
    }
    setUploading(true);
    setBanner(null);
    setErrBanner(null);
    setBundleResult(null);
    try {
      const fd = new FormData();
      fd.append('course_id', String(courseId));
      fd.append('academic_year', academicYear);
      fd.append('semester', String(semester));
      fd.append('section', section);
      fd.append('document_type', docType);
      fd.append('version_label', versionLabel);
      fd.append('notes', notes);
      fd.append('file', file);

      const res = await api.post<{ file_name: string; parsing_status: string; warning?: string }>(
        '/faculty/syllabus/upload',
        fd,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
          timeout: 360000,
        }
      );
      setBanner(
        `Uploaded "${res.data.file_name}" (${res.data.parsing_status}).${
          res.data.warning ? ` Note: ${res.data.warning}` : ''
        }`
      );
      setFile(null);
      setNotes('');
      loadData();
    } catch (err: any) {
      if (err?.code === 'ECONNABORTED') {
        setErrBanner('Upload is still finishing in the background. Refreshing your syllabus list...');
        loadData();
      } else {
        setErrBanner(err?.response?.data?.detail || 'Upload failed. Ensure this course or mentor semester is assigned to you.');
      }
    } finally {
      setUploading(false);
    }
  };

  const handleReprocess = async (docId: number) => {
    await api.post(`/faculty/syllabus/${docId}/reprocess`);
    loadData();
  };

  const handleArchive = async (docId: number) => {
    if (!window.confirm('Archive this document version?')) return;
    await api.delete(`/faculty/syllabus/${docId}`);
    loadData();
  };

  if (loading) return <LoadingSkeleton count={3} />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  return (
    <div className="space-y-6">
      {/* Mentor Stewardship Notice */}
      {isMentor && mentorBatches.length > 0 && (
        <div className="card-surface p-4 border-l-4 border-[#0F766E] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">
              Section Mentor Access Enabled
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Mentoring:{' '}
              {mentorBatches
                .map((b) => `Year ${b.year} • Sem ${b.semester} • Sec ${b.section} (${b.student_count} students)`)
                .join(' | ')}
              . Upload one Semester syllabus below to share subjects, lessons, and topics across all sections; Subject In-Charges can then confirm and run Gap Analysis.
            </p>
          </div>
        </div>
      )}

      {/* Upload Form */}
      <form
        onSubmit={uploadMode === 'semester' ? handleSemesterBundleUpload : handleSingleUpload}
        className="card-surface p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">Upload Syllabus or Academic Document</h2>
            <p className="text-xs text-slate-500">
              Supports digital PDFs, scanned/handwritten PDFs, Word (.docx / .doc), handwritten syllabus photos (.png / .jpg), and TXT.
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setUploadMode('semester')}
              className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition ${
                uploadMode === 'semester' ? 'bg-[#0B1F3A] text-white' : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" /> Full Semester Bundle
            </button>
            <button
              type="button"
              onClick={() => setUploadMode('single')}
              className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition ${
                uploadMode === 'single' ? 'bg-[#0B1F3A] text-white' : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" /> Single Course Doc
            </button>
          </div>
        </div>

        {banner && (
          <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs font-medium text-[#0F766E] flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> {banner}
          </div>
        )}
        {errBanner && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {errBanner}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {uploadMode === 'single' ? (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Assigned Course</label>
                <select
                  value={courseId}
                  onChange={(e) => setCourseId(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {courses.length === 0 ? (
                    <option value="">No direct subject assigned — use Full Semester Bundle</option>
                  ) : (
                    courses.map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Document Type</label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="Syllabus">Syllabus</option>
                  <option value="Lab Manual">Lab Manual</option>
                  <option value="Course Outcomes">Course Outcomes</option>
                  <option value="Previous Question Paper">Previous Question Paper</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Target Semester (Shared All Sections)</label>
              <select
                value={semester}
                onChange={(e) => setSemester(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                  <option key={s} value={s}>
                    Semester {s} (Year {Math.ceil(s / 2)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Version Label</label>
            <input
              type="text"
              value={versionLabel}
              onChange={(e) => setVersionLabel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Academic Year</label>
            <input
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          {uploadMode === 'single' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Semester</label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={semester}
                  onChange={(e) => setSemester(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Section Scope</label>
                <input
                  type="text"
                  value={section}
                  onChange={(e) => setSection(e.target.value.toUpperCase())}
                  placeholder="ALL or A"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm uppercase"
                />
              </div>
            </div>
          )}

          <div className={uploadMode === 'semester' ? 'sm:col-span-2 lg:col-span-3' : ''}>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                uploadMode === 'semester'
                  ? 'e.g. R22 Regulation Sem 1 Syllabus Booklet (auto-shared with Sections A, B, C)'
                  : 'Optional revision notes'
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
        </div>

        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-2xl p-6 cursor-pointer hover:border-[#0F766E] hover:bg-slate-50 transition">
          <UploadCloud className="h-8 w-8 text-[#0F766E] mb-2" />
          <span className="text-sm font-semibold text-[#0B1F3A]">
            {file ? file.name : 'Drag & drop or click to select PDF / DOCX / DOC / Handwritten Image / TXT'}
          </span>
          <span className="text-xs text-slate-500 mt-1 text-center">
            {uploadMode === 'semester'
              ? 'SemesterSyllabusBundleAgent + Multimodal Vision OCR will extract every subject, unit, lesson, and topic at once'
              : 'DocumentProcessingAgent + Multimodal Vision OCR will extract units, lessons, topics, outcomes, and labs'}
          </span>
          <input
            type="file"
            accept=".pdf,.docx,.doc,.rtf,.txt,.md,.png,.jpg,.jpeg,.webp,.bmp"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </label>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={uploading || (uploadMode === 'single' && !courseId)}
            className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] disabled:opacity-60"
          >
            {uploading
              ? 'Extracting via AI & Vision OCR...'
              : uploadMode === 'semester'
              ? `Extract & Share Semester ${semester} Syllabus`
              : 'Upload & Parse Document'}
          </button>
        </div>

        {bundleResult && bundleResult.documents?.length > 0 && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="text-xs font-bold text-[#0B1F3A]">
              Extracted {bundleResult.subjects_count} Subject(s) • Method: {bundleResult.extraction_method}
              {bundleResult.vision_pages_used > 0 ? ` (${bundleResult.vision_pages_used} handwritten/scanned page(s) read via Vision AI)` : ''}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {bundleResult.documents.map((d) => (
                <Link
                  key={d.document_id}
                  to={`/faculty/syllabus/${d.document_id}`}
                  className="p-3 rounded-lg bg-white border border-slate-200 hover:border-[#0F766E] flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-bold text-[#0B1F3A]">{d.course_title}</div>
                    <div className="text-slate-500">
                      {d.units_count} Units • {d.lessons_count} Lessons • {d.topics_count} Topics
                    </div>
                  </div>
                  <span className="text-[#0F766E] font-semibold">Review →</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </form>

      {/* Documents Table */}
      <div className="card-surface p-6">
        <h3 className="text-base font-bold text-[#0B1F3A] mb-4">
          Shared Department &amp; Assigned Course Syllabi ({docs.length})
        </h3>
        {docs.length === 0 ? (
          <EmptyState
            title="No syllabus documents visible yet"
            description="Upload a Full Semester Bundle or individual course syllabus above to begin AI extraction."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pr-3">Subject &amp; File</th>
                  <th className="py-2.5 pr-3">Sem / Scope</th>
                  <th className="py-2.5 pr-3">Structure</th>
                  <th className="py-2.5 pr-3">Uploaded By</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 pr-3">Review</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {docs.map((doc) => (
                  <tr key={doc.id} className={!doc.is_active ? 'opacity-60 bg-slate-50/50' : ''}>
                    <td className="py-3 pr-3">
                      <div className="font-bold text-[#0B1F3A] text-xs">{doc.course_title}</div>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                        <FileText className="h-3.5 w-3.5 text-[#1E3A8A] shrink-0" />
                        <span>{doc.file_name}</span>
                        <span className="font-semibold">({doc.version_label})</span>
                      </div>
                      {doc.parsing_error && (
                        <p className="text-xs text-red-600 flex items-center gap-1 mt-1">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {doc.parsing_error}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-xs">
                      <div className="font-semibold text-[#0B1F3A]">Sem {doc.semester}</div>
                      <span className="inline-block px-2 py-0.5 rounded-md bg-teal-50 text-[#0F766E] text-[10px] font-semibold mt-0.5">
                        {doc.scope || (doc.section === 'ALL' ? 'Shared Dept (All Sections)' : `Section ${doc.section}`)}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-600">
                      {doc.units_count ?? 0} units • {doc.lessons_count ?? 0} lessons • {doc.topics_count ?? 0} topics
                    </td>
                    <td className="py-3 pr-3 text-xs">
                      <div className="font-medium text-slate-700">{doc.uploaded_by}</div>
                      <span className="uppercase text-[10px] font-bold text-slate-400">
                        {doc.uploaded_by_role || 'faculty'}
                      </span>
                    </td>
                    <td className="py-3 pr-3"><StatusBadge status={doc.parsing_status} /></td>
                    <td className="py-3 pr-3 text-xs">
                      {doc.is_confirmed ? (
                        <span className="text-[#0F766E] font-semibold">Confirmed</span>
                      ) : (
                        <span className="text-amber-700 font-medium">Pending Subject Confirm</span>
                      )}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap space-x-2">
                      <Link
                        to={`/faculty/syllabus/${doc.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#1E3A8A]"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </Link>
                      <button
                        onClick={() => handleReprocess(doc.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        title="Reprocess parsing"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                      {doc.is_active && (
                        <button
                          onClick={() => handleArchive(doc.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-red-600 hover:bg-red-50"
                          title="Archive version"
                        >
                          <Archive className="h-3.5 w-3.5" />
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
    </div>
  );
};
