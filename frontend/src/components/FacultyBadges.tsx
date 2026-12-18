import React from 'react';

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const styles: Record<string, string> = {
    Draft: 'bg-slate-100 text-slate-700 border-slate-200',
    'Under Faculty Review': 'bg-indigo-50 text-[#1E3A8A] border-indigo-200',
    'Under Review': 'bg-indigo-50 text-[#1E3A8A] border-indigo-200',
    'Needs Revision': 'bg-amber-50 text-amber-800 border-amber-200',
    'Revision Requested': 'bg-amber-50 text-amber-800 border-amber-200',
    'Forwarded to Management': 'bg-teal-50 text-[#0F766E] border-teal-200',
    'Management Approved': 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'Management Rejected': 'bg-red-50 text-red-700 border-red-200',
    Rejected: 'bg-red-50 text-red-700 border-red-200',
    Parsed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Processing: 'bg-indigo-50 text-[#1E3A8A] border-indigo-200',
    Uploaded: 'bg-slate-100 text-slate-700 border-slate-200',
    Failed: 'bg-red-50 text-red-700 border-red-200',
    Verified: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Unverified: 'bg-amber-50 text-amber-800 border-amber-200',
    Incorrect: 'bg-red-50 text-red-700 border-red-200',
    Accepted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Pending: 'bg-slate-100 text-slate-700 border-slate-200',
    Deferred: 'bg-amber-50 text-amber-800 border-amber-200',
    'False Positive': 'bg-slate-100 text-slate-600 border-slate-200',
    Open: 'bg-amber-50 text-amber-800 border-amber-200',
    'In Progress': 'bg-indigo-50 text-[#1E3A8A] border-indigo-200',
    Resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Dismissed: 'bg-slate-100 text-slate-600 border-slate-200',
    Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Inactive: 'bg-slate-100 text-slate-600 border-slate-200',
    Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Archived: 'bg-slate-100 text-slate-500 border-slate-200',
    success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    failed: 'bg-red-50 text-red-700 border-red-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
        styles[status] || 'bg-slate-100 text-slate-700 border-slate-200'
      }`}
    >
      {status}
    </span>
  );
};

export const SeverityBadge: React.FC<{ severity: string }> = ({ severity }) => {
  const styles: Record<string, string> = {
    Low: 'bg-slate-100 text-slate-700 border-slate-200',
    Medium: 'bg-amber-50 text-amber-800 border-amber-200',
    High: 'bg-orange-50 text-orange-800 border-orange-200',
    Critical: 'bg-red-50 text-red-700 border-red-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
        styles[severity] || 'bg-slate-100 text-slate-700 border-slate-200'
      }`}
    >
      {severity}
    </span>
  );
};
