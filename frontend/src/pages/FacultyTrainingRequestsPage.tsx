import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck, Loader2, Send, Sparkles } from 'lucide-react';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface AgendaModule {
  module_number: number;
  duration: string;
  topic: string;
  hands_on_activity: string;
}

interface TrainingRequestRow {
  id: number;
  request_type: string;
  title: string;
  domain: string;
  target_audience: string;
  student_demand_count: number;
  agenda: AgendaModule[];
  required_resources: string;
  preferred_dates: string;
  justification: string;
  status: string;
  review_comment: string;
  created_at: string;
}

export const FacultyTrainingRequestsPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [requests, setRequests] = useState<TrainingRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [requestType, setRequestType] = useState('Conduct Student Session');
  const [domain, setDomain] = useState(searchParams.get('domain') || 'Artificial Intelligence');
  const [topic, setTopic] = useState(searchParams.get('topic') || '');
  const [title, setTitle] = useState('');
  const [targetAudience, setTargetAudience] = useState('Year 1 & Year 2 Students');
  const [studentDemandCount, setStudentDemandCount] = useState(Number(searchParams.get('count') || 0));
  const [preferredDates, setPreferredDates] = useState('');
  const [requiredResources, setRequiredResources] = useState('');
  const [justification, setJustification] = useState('');
  const [agenda, setAgenda] = useState<AgendaModule[]>([]);
  const [drafting, setDrafting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadRequests = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<TrainingRequestRow[]>('/faculty/training-requests');
      setRequests(res.data);
    } catch {
      setError('Failed to load training & session requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const handleAiDraft = async () => {
    setDrafting(true);
    setMsg(null);
    try {
      const res = await api.post<{
        title: string;
        target_audience: string;
        agenda: AgendaModule[];
        required_resources: string;
        justification: string;
      }>('/faculty/training-requests/draft', {
        topic: topic || title || domain,
        domain,
        request_type: requestType,
        student_demand_count: studentDemandCount,
        target_audience: targetAudience,
      });
      setTitle(res.data.title);
      setTargetAudience(res.data.target_audience);
      setAgenda(res.data.agenda || []);
      setRequiredResources(res.data.required_resources);
      setJustification(res.data.justification);
      setMsg('AI Session Planner drafted the agenda, resource requirements, and justification.');
    } catch {
      setMsg('Unable to generate AI draft right now.');
    } finally {
      setDrafting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !justification.trim()) {
      setMsg('Please enter a title and justification.');
      return;
    }
    setSubmitting(true);
    setMsg(null);
    try {
      await api.post('/faculty/training-requests', {
        request_type: requestType,
        title,
        domain,
        target_audience: targetAudience,
        student_demand_count: studentDemandCount,
        agenda,
        required_resources: requiredResources,
        preferred_dates: preferredDates,
        justification,
      });
      setTitle('');
      setTopic('');
      setJustification('');
      setRequiredResources('');
      setAgenda([]);
      setMsg('Request submitted for HOD & University approval.');
      loadRequests();
    } catch {
      setMsg('Failed to submit training/session request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* New Request Builder */}
      <div className="card-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0B1F3A]">
              Plan Student Session or Request Faculty Training (FDP)
            </h2>
            <p className="text-xs text-slate-500">
              Submit requests to conduct workshops/bootcamps for majority student demand or request faculty upskilling.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAiDraft}
            disabled={drafting}
            className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 transition"
          >
            {drafting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Auto-Draft Plan with AI
          </button>
        </div>

        {msg && (
          <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs font-medium text-[#0F766E]">
            {msg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Request Type</label>
            <select
              value={requestType}
              onChange={(e) => setRequestType(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="Conduct Student Session">Conduct Student Session</option>
              <option value="Workshop / Bootcamp">Workshop / Bootcamp</option>
              <option value="Faculty Upskilling / FDP">Faculty Upskilling / FDP</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Domain</label>
            <input
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Focus Topic / Cluster</label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., PyTorch & RAG Bootcamp"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">Session / Training Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Hands-on Generative AI & PyTorch Bootcamp for 1st/2nd Year"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Student Demand Count</label>
            <input
              type="number"
              min={0}
              value={studentDemandCount}
              onChange={(e) => setStudentDemandCount(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Target Audience</label>
            <input
              type="text"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Preferred Dates / Schedule</label>
            <input
              type="text"
              value={preferredDates}
              onChange={(e) => setPreferredDates(e.target.value)}
              placeholder="e.g., Next Saturday, 10 AM – 4 PM"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Required Lab / Budget / Resources</label>
            <input
              type="text"
              value={requiredResources}
              onChange={(e) => setRequiredResources(e.target.value)}
              placeholder="e.g., AI Lab-2, Projector, Cloud Credits"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div className="md:col-span-2 lg:col-span-3">
            <label className="block text-xs font-semibold text-slate-600 mb-1">Justification &amp; Expected Outcome</label>
            <textarea
              rows={3}
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              placeholder="Explain why this session or training is needed based on student demand and syllabus gaps..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          {agenda.length > 0 && (
            <div className="md:col-span-2 lg:col-span-3 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="text-xs font-bold text-[#0B1F3A] uppercase">AI-Drafted Session Agenda</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {agenda.map((mod) => (
                  <div key={mod.module_number} className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs">
                    <div className="font-bold text-[#0B1F3A]">
                      Module {mod.module_number}: {mod.topic} ({mod.duration})
                    </div>
                    <div className="text-slate-600 mt-0.5">{mod.hands_on_activity}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="md:col-span-2 lg:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#1E3A8A] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <Send className="h-4 w-4" /> {submitting ? 'Submitting...' : 'Submit Request for Approval'}
            </button>
          </div>
        </form>
      </div>

      {/* Request History */}
      <div className="card-surface p-6 space-y-4">
        <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
          <CalendarCheck className="h-5 w-5 text-[#0F766E]" /> My Submitted Training &amp; Session Requests
        </h3>
        {loading ? (
          <LoadingSkeleton count={2} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadRequests} />
        ) : requests.length === 0 ? (
          <EmptyState
            title="No training or session requests submitted yet"
            description="Use the planner above to request a workshop for student demand or faculty upskilling."
          />
        ) : (
          <div className="space-y-3">
            {requests.map((r) => (
              <div key={r.id} className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-[#1E3A8A] font-semibold">
                      {r.request_type}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                      {r.domain}
                    </span>
                    {r.student_demand_count > 0 && (
                      <span className="text-amber-700 font-semibold">{r.student_demand_count} Student Requests</span>
                    )}
                  </div>
                  <div className="font-bold text-[#0B1F3A] text-sm">{r.title}</div>
                  <p className="text-xs text-slate-600">{r.justification}</p>
                  {r.review_comment && (
                    <p className="text-xs text-[#0F766E] font-medium">Reviewer Note: {r.review_comment}</p>
                  )}
                </div>
                <span
                  className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold ${
                    r.status === 'Approved' || r.status === 'Scheduled'
                      ? 'bg-emerald-50 text-emerald-700'
                      : r.status === 'Rejected'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {r.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
