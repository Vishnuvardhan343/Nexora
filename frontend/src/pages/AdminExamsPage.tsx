import React, { useEffect, useState } from 'react';
import { Archive, Plus, RotateCcw } from 'lucide-react';
import { StatusBadge } from '../components/FacultyBadges';
import { LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

export const AdminExamsPage: React.FC = () => {
  const [exams, setExams] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [examFilter, setExamFilter] = useState<string>('all');
  const [showAddQ, setShowAddQ] = useState(false);
  const [qForm, setQForm] = useState({
    exam_id: 1,
    question_text: '',
    option_a: '',
    option_b: '',
    option_c: '',
    option_d: '',
    correct_option: 'A',
    skill_tag: '',
    difficulty: 'Intermediate',
    explanation: '',
  });
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const [eRes, qRes] = await Promise.all([
      api.get('/admin/exams'),
      api.get('/admin/questions', { params: { exam_id: examFilter === 'all' ? undefined : Number(examFilter) } }),
    ]);
    setExams(eRes.data);
    if (eRes.data.length > 0) setQForm((prev) => ({ ...prev, exam_id: eRes.data[0].id }));
    setQuestions(qRes.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [examFilter]);

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post('/admin/questions', qForm);
    setShowAddQ(false);
    load();
  };

  const toggleQStatus = async (id: number, current: string) => {
    const next = current === 'Active' ? 'Archived' : 'Active';
    if (next === 'Archived' && !window.confirm('Archive this question?')) return;
    await api.patch(`/admin/questions/${id}/status`, { status: next });
    load();
  };

  if (loading) return <LoadingSkeleton count={2} />;

  return (
    <div className="space-y-6">
      <div className="card-surface p-6 overflow-x-auto">
        <h2 className="text-base font-bold text-[#0B1F3A] mb-4">Mock Exams</h2>
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2 pr-3">Title</th>
              <th className="py-2 pr-3">Domain</th>
              <th className="py-2 pr-3">Difficulty</th>
              <th className="py-2 pr-3">Duration</th>
              <th className="py-2 pr-3">Questions (Actual / Declared)</th>
              <th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {exams.map((ex) => (
              <tr key={ex.id}>
                <td className="py-2.5 pr-3 font-semibold text-[#0B1F3A]">{ex.title}</td>
                <td className="py-2.5 pr-3 text-xs">{ex.domain}</td>
                <td className="py-2.5 pr-3 text-xs">{ex.difficulty}</td>
                <td className="py-2.5 pr-3 text-xs">{ex.duration_minutes} min</td>
                <td className="py-2.5 pr-3 text-xs font-bold">
                  {ex.actual_questions} / {ex.total_questions}
                  {ex.actual_questions !== ex.total_questions && (
                    <span className="ml-2 text-amber-700">(Mismatch)</span>
                  )}
                </td>
                <td className="py-2.5"><StatusBadge status={ex.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h3 className="text-base font-bold text-[#0B1F3A]">Question Bank</h3>
            <select value={examFilter} onChange={(e) => setExamFilter(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white">
              <option value="all">All Exams</option>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.title}</option>
              ))}
            </select>
          </div>
          <button onClick={() => setShowAddQ(!showAddQ)} className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold inline-flex items-center gap-1">
            <Plus className="h-4 w-4" /> Add Question
          </button>
        </div>

        {showAddQ && (
          <form onSubmit={handleAddQuestion} className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input required placeholder="Question Text" value={qForm.question_text} onChange={(e) => setQForm({ ...qForm, question_text: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
            <input required placeholder="Option A" value={qForm.option_a} onChange={(e) => setQForm({ ...qForm, option_a: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
            <input required placeholder="Option B" value={qForm.option_b} onChange={(e) => setQForm({ ...qForm, option_b: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
            <input required placeholder="Option C" value={qForm.option_c} onChange={(e) => setQForm({ ...qForm, option_c: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
            <input required placeholder="Option D" value={qForm.option_d} onChange={(e) => setQForm({ ...qForm, option_d: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
            <select value={qForm.correct_option} onChange={(e) => setQForm({ ...qForm, correct_option: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
              <option value="A">Correct: A</option>
              <option value="B">Correct: B</option>
              <option value="C">Correct: C</option>
              <option value="D">Correct: D</option>
            </select>
            <input required placeholder="Skill Tag" value={qForm.skill_tag} onChange={(e) => setQForm({ ...qForm, skill_tag: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
            <button type="submit" className="sm:col-span-2 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold">Save Question</button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2 pr-3">Question</th>
                <th className="py-2 pr-3">Skill Tag</th>
                <th className="py-2 pr-3">Answer</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {questions.map((q) => (
                <tr key={q.id}>
                  <td className="py-2.5 pr-3 font-medium text-[#0B1F3A] max-w-md">{q.question_text}</td>
                  <td className="py-2.5 pr-3 font-semibold text-[#1E3A8A]">{q.skill_tag}</td>
                  <td className="py-2.5 pr-3 font-bold">{q.correct_option}</td>
                  <td className="py-2.5 pr-3"><StatusBadge status={q.status} /></td>
                  <td className="py-2.5 text-right">
                    <button onClick={() => toggleQStatus(q.id, q.status)} className="p-1.5 rounded-lg border border-slate-200">
                      {q.status === 'Active' ? <Archive className="h-3.5 w-3.5 text-slate-500" /> : <RotateCcw className="h-3.5 w-3.5 text-[#0F766E]" />}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
