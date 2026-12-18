import React from 'react';
import { AlertCircle, Inbox } from 'lucide-react';

export const LoadingSkeleton: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
    {Array.from({ length: count }).map((_, idx) => (
      <div key={idx} className="card-surface p-5 animate-pulse space-y-4">
        <div className="h-36 bg-slate-200 rounded-xl" />
        <div className="h-4 bg-slate-200 rounded w-3/4" />
        <div className="h-3 bg-slate-200 rounded w-1/2" />
        <div className="h-8 bg-slate-200 rounded-lg w-full" />
      </div>
    ))}
  </div>
);

export const ErrorState: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <div className="card-surface p-8 text-center max-w-md mx-auto my-8">
    <AlertCircle className="h-10 w-10 text-amber-500 mx-auto mb-3" />
    <h3 className="text-base font-semibold text-slate-900">Something went wrong</h3>
    <p className="text-sm text-slate-600 mt-1">{message}</p>
    {onRetry && (
      <button
        onClick={onRetry}
        className="mt-4 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-medium hover:bg-[#1E3A8A] transition"
      >
        Try Again
      </button>
    )}
  </div>
);

export const EmptyState: React.FC<{ title: string; description: string }> = ({ title, description }) => (
  <div className="card-surface p-10 text-center my-6">
    <Inbox className="h-10 w-10 text-slate-400 mx-auto mb-3" />
    <h3 className="text-base font-semibold text-slate-900">{title}</h3>
    <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">{description}</p>
  </div>
);
