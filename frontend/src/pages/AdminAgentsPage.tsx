import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  Play,
  Power,
  RefreshCw,
  Server,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { StatusBadge } from '../components/FacultyBadges';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

type OpsTab = 'registry' | 'logs' | 'apis' | 'maintenance';

export const AdminAgentsPage: React.FC = () => {
  const [tab, setTab] = useState<OpsTab>('registry');
  const [health, setHealth] = useState<any>(null);
  const [registry, setRegistry] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [agentFilter, setAgentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [drawer, setDrawer] = useState<any>(null);

  // API monitoring
  const [apiHealth, setApiHealth] = useState<any>(null);
  const [apiLogs, setApiLogs] = useState<any[]>([]);
  const [apiPrefix, setApiPrefix] = useState('all');
  const [apiStatusGroup, setApiStatusGroup] = useState('all');
  const [probeChecks, setProbeChecks] = useState<any[]>([]);

  // Maintenance & AI Quotas
  const [maintStats, setMaintStats] = useState<any>(null);
  const [aiLimits, setAiLimits] = useState<any>(null);
  const [limitDraft, setLimitDraft] = useState<Record<string, number>>({});
  const [savingLimits, setSavingLimits] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [hRes, rRes, lRes, ahRes, alRes, mRes, limRes] = await Promise.all([
        api.get('/admin/agents/health'),
        api.get('/admin/agents/registry'),
        api.get('/admin/agents/logs', {
          params: { agent_name: agentFilter, status_filter: statusFilter },
        }),
        api.get('/admin/apis/health'),
        api.get('/admin/apis/logs', {
          params: { prefix: apiPrefix, status_group: apiStatusGroup },
        }),
        api.get('/admin/maintenance/stats'),
        api.get('/admin/agents/ai-limits'),
      ]);
      setHealth(hRes.data);
      setRegistry(rRes.data);
      setLogs(lRes.data);
      setApiHealth(ahRes.data);
      setApiLogs(alRes.data);
      setMaintStats(mRes.data);
      setAiLimits(limRes.data);
      setLimitDraft(limRes.data?.limits || {});
    } catch {
      setError('Failed to load Agents & API Operations telemetry.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveLimits = async () => {
    setSavingLimits(true);
    try {
      await api.patch('/admin/agents/ai-limits', { limits: limitDraft });
      setMsg('Updated per-student daily AI quota limits.');
      loadAll();
    } catch {
      setMsg('Failed to update AI quota limits.');
    } finally {
      setSavingLimits(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [agentFilter, statusFilter, apiPrefix, apiStatusGroup]);

  const toggleAgent = async (agentName: string) => {
    const res = await api.patch(`/admin/agents/${agentName}/toggle`);
    setMsg(`Agent '${agentName}' is now ${res.data.is_enabled ? 'Enabled' : 'Paused'}.`);
    loadAll();
  };

  const testAgent = async (agentName: string) => {
    const res = await api.post(`/admin/agents/${agentName}/test`);
    setMsg(`Smoke test for '${agentName}' succeeded in ${res.data.latency_ms} ms.`);
    loadAll();
  };

  const markReviewed = async (id: number) => {
    await api.patch(`/admin/agents/logs/${id}/review`);
    setDrawer(null);
    loadAll();
  };

  const runProbe = async () => {
    const res = await api.post('/admin/apis/probe');
    setProbeChecks(res.data.checks || []);
    setMsg('Live dependency health probe completed.');
  };

  const toggleMaintenance = async () => {
    const res = await api.patch('/admin/maintenance/mode');
    setMsg(`Platform Maintenance Mode turned ${res.data.maintenance_mode ? 'ON' : 'OFF'}.`);
    loadAll();
  };

  const purgeLogs = async (days: number) => {
    if (!window.confirm(`Purge API & Agent telemetry logs older than ${days} day(s)? Audit logs are never deleted.`)) return;
    const res = await api.post('/admin/maintenance/purge-logs', null, { params: { days } });
    setMsg(`Purged ${res.data.deleted_api_logs} API logs and ${res.data.deleted_agent_logs} Agent logs.`);
    loadAll();
  };

  if (loading) return <LoadingSkeleton count={3} />;
  if (error || !health) return <ErrorState message={error || 'No data'} onRetry={loadAll} />;

  return (
    <div className="space-y-6">
      {msg && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm font-medium text-[#0F766E] flex items-center justify-between">
          <span>{msg}</span>
          <button onClick={() => setMsg(null)} className="text-xs underline">Dismiss</button>
        </div>
      )}

      {/* Top Navigation Tabs + Refresh */}
      <div className="card-surface p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'registry', label: 'Agent Registry & Maintenance', icon: Activity },
            { id: 'logs', label: `Agent Run Logs (${logs.length})`, icon: Server },
            { id: 'apis', label: 'API Telemetry & Probes', icon: RefreshCw },
            { id: 'maintenance', label: 'System & DB Maintenance', icon: Database },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id as OpsTab)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                  tab === t.id ? 'bg-[#0B1F3A] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <button
          onClick={loadAll}
          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {/* TAB 1: Agent Registry & Maintenance */}
      {tab === 'registry' && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { label: 'Total Runs', val: health.total_runs },
              { label: 'Successful', val: health.successful_runs },
              { label: 'Failed', val: health.failed_runs },
              { label: 'Avg Latency', val: `${health.average_latency_ms} ms` },
              { label: 'Slowest Agent', val: health.slowest_agent },
              { label: 'Registered Agents', val: registry.length },
            ].map((k) => (
              <div key={k.label} className="card-surface p-4">
                <div className="text-xs font-semibold text-slate-500">{k.label}</div>
                <div className="text-sm font-extrabold text-[#0B1F3A] mt-1 truncate">{k.val}</div>
              </div>
            ))}
          </div>

          {/* AI Rate Limit, Token Telemetry & Per-Student Quotas */}
          {aiLimits && (
            <div className="card-surface p-6 space-y-4 border-l-4 border-[#0F766E]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#0B1F3A]">AI Quota, Cooldown Pool &amp; Cache Telemetry</h2>
                  <p className="text-xs text-slate-500">
                    Groq Key Pool: <strong>{aiLimits.key_pool?.groq_pool_size}</strong> • Cooling (429):{' '}
                    <strong>{aiLimits.key_pool?.cooling_keys_count}</strong> • Fast Tier:{' '}
                    <code>{aiLimits.key_pool?.fast_model}</code> • Heavy Tier: <code>{aiLimits.key_pool?.heavy_model}</code>
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 text-xs">
                  <span className="px-3 py-1 rounded-lg bg-teal-50 text-[#0F766E] font-bold">
                    Today Tokens: {aiLimits.today?.total_tokens ?? 0}
                  </span>
                  <span className="px-3 py-1 rounded-lg bg-indigo-50 text-[#1E3A8A] font-bold">
                    Cache Savings: {aiLimits.today?.cache_savings_pct ?? 0}% ({aiLimits.today?.cache_hits ?? 0} hits)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {Object.entries(limitDraft).map(([key, val]) => (
                  <div key={key}>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {key.replace(/_/g, ' ')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={val}
                      onChange={(e) => setLimitDraft({ ...limitDraft, [key]: Number(e.target.value) })}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={handleSaveLimits}
                disabled={savingLimits}
                className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
              >
                {savingLimits ? 'Saving Quotas...' : 'Save Per-Student Daily Quotas'}
              </button>
            </div>
          )}

          <div className="card-surface p-6 overflow-x-auto">
            <h2 className="text-base font-bold text-[#0B1F3A] mb-4">AI Agent Registry &amp; Maintenance Controls</h2>
            <table className="w-full text-xs text-left">
              <thead className="uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-3">Agent</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Runs / Success %</th>
                  <th className="py-2 pr-3">Avg Latency</th>
                  <th className="py-2 text-right">Maintenance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {registry.map((a) => (
                  <tr key={a.agent_name} className="hover:bg-slate-50">
                    <td className="py-3 pr-3">
                      <div className="font-bold text-[#0B1F3A]">{a.display_name}</div>
                      <div className="text-slate-400">{a.agent_name}</div>
                    </td>
                    <td className="py-3 pr-3">{a.category}</td>
                    <td className="py-3 pr-3">
                      <StatusBadge status={a.is_enabled ? 'Active' : 'Paused'} />
                    </td>
                    <td className="py-3 pr-3">
                      {a.total_runs} runs • <strong>{a.success_rate}%</strong>
                    </td>
                    <td className="py-3 pr-3">{a.avg_latency_ms} ms</td>
                    <td className="py-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        onClick={() => testAgent(a.agent_name)}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100 inline-flex items-center gap-1"
                      >
                        <Play className="h-3 w-3" /> Ping
                      </button>
                      <button
                        onClick={() => toggleAgent(a.agent_name)}
                        className={`px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1 ${
                          a.is_enabled ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-[#0F766E] text-white'
                        }`}
                      >
                        <Power className="h-3 w-3" /> {a.is_enabled ? 'Pause' : 'Resume'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB 2: Agent Run Logs */}
      {tab === 'logs' && (
        <>
          <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#0B1F3A]">Sanitized Agent Run Logs</h2>
            <div className="flex gap-2">
              <select value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white">
                <option value="all">All Agents</option>
                {registry.map((a) => (
                  <option key={a.agent_name} value={a.agent_name}>{a.agent_name}</option>
                ))}
              </select>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white">
                <option value="all">All Statuses</option>
                <option value="success">Success</option>
                <option value="failed">Failed</option>
              </select>
            </div>
          </div>

          {/* AI Rate Limit, Token Telemetry & Per-Student Quotas */}
          {aiLimits && (
            <div className="card-surface p-6 space-y-4 border-l-4 border-[#0F766E]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#0B1F3A]">AI Quota, Cooldown Pool &amp; Cache Telemetry</h2>
                  <p className="text-xs text-slate-500">
                    Groq Key Pool: <strong>{aiLimits.key_pool?.groq_pool_size}</strong> • Cooling (429):{' '}
                    <strong>{aiLimits.key_pool?.cooling_keys_count}</strong> • Fast Tier:{' '}
                    <code>{aiLimits.key_pool?.fast_model}</code> • Heavy Tier: <code>{aiLimits.key_pool?.heavy_model}</code>
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 text-xs">
                  <span className="px-3 py-1 rounded-lg bg-teal-50 text-[#0F766E] font-bold">
                    Today Tokens: {aiLimits.today?.total_tokens ?? 0}
                  </span>
                  <span className="px-3 py-1 rounded-lg bg-indigo-50 text-[#1E3A8A] font-bold">
                    Cache Savings: {aiLimits.today?.cache_savings_pct ?? 0}% ({aiLimits.today?.cache_hits ?? 0} hits)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {Object.entries(limitDraft).map(([key, val]) => (
                  <div key={key}>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {key.replace(/_/g, ' ')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={val}
                      onChange={(e) => setLimitDraft({ ...limitDraft, [key]: Number(e.target.value) })}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={handleSaveLimits}
                disabled={savingLimits}
                className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
              >
                {savingLimits ? 'Saving Quotas...' : 'Save Per-Student Daily Quotas'}
              </button>
            </div>
          )}

          <div className="card-surface p-6 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-3">Agent</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Latency</th>
                  <th className="py-2 pr-3">Error</th>
                  <th className="py-2 pr-3">Timestamp</th>
                  <th className="py-2 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-bold text-[#0B1F3A]">{l.agent_name}</td>
                    <td className="py-2.5 pr-3"><StatusBadge status={l.status} /></td>
                    <td className="py-2.5 pr-3">{l.latency_ms} ms</td>
                    <td className="py-2.5 pr-3 text-red-600 max-w-xs truncate">{l.error_message || '—'}</td>
                    <td className="py-2.5 pr-3 text-slate-500">{new Date(l.created_at).toLocaleString()}</td>
                    <td className="py-2.5 text-right">
                      <button onClick={() => setDrawer(l)} className="px-3 py-1 rounded-lg bg-[#0B1F3A] text-white font-semibold">
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB 3: API Telemetry & Live Probe */}
      {tab === 'apis' && apiHealth && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { label: 'Tracked Requests', val: apiHealth.total_requests },
              { label: '2xx Success', val: apiHealth.status_2xx },
              { label: '4xx Client', val: apiHealth.status_4xx },
              { label: '5xx Server', val: apiHealth.status_5xx },
              { label: 'Error Rate', val: `${apiHealth.error_rate_percent}%` },
              { label: 'Avg Latency', val: `${apiHealth.avg_latency_ms} ms` },
            ].map((k) => (
              <div key={k.label} className="card-surface p-4">
                <div className="text-xs font-semibold text-slate-500">{k.label}</div>
                <div className="text-sm font-extrabold text-[#0B1F3A] mt-1">{k.val}</div>
              </div>
            ))}
          </div>

          <div className="card-surface p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0B1F3A]">Live Dependency &amp; Integration Health Probe</h2>
                <p className="text-xs text-slate-500">Slowest endpoint observed: {apiHealth.slowest_endpoint}</p>
              </div>
              <button onClick={runProbe} className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1.5">
                <Play className="h-3.5 w-3.5" /> Run Live Health Check
              </button>
            </div>
            {probeChecks.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {probeChecks.map((c) => (
                  <div key={c.service} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <strong className="text-[#0B1F3A]">{c.service}</strong>
                      <StatusBadge status={c.status} />
                    </div>
                    <div className="text-slate-600">{c.detail}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card-surface p-6 space-y-4 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-bold text-[#0B1F3A]">Recent API Requests</h3>
              <div className="flex gap-2">
                <select value={apiPrefix} onChange={(e) => setApiPrefix(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white">
                  <option value="all">All Endpoints</option>
                  <option value="/api/auth">/api/auth</option>
                  <option value="/api/admin">/api/admin</option>
                  <option value="/api/university">/api/university</option>
                  <option value="/api/hod">/api/hod</option>
                  <option value="/api/faculty">/api/faculty</option>
                  <option value="/api/student">/api/student</option>
                </select>
                <select value={apiStatusGroup} onChange={(e) => setApiStatusGroup(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white">
                  <option value="all">All Statuses</option>
                  <option value="2xx">2xx</option>
                  <option value="4xx">4xx</option>
                  <option value="5xx">5xx</option>
                </select>
              </div>
            </div>
            <table className="w-full text-xs text-left">
              <thead className="uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-3">Method</th>
                  <th className="py-2 pr-3">Path</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Latency</th>
                  <th className="py-2">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {apiLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="py-2 pr-3 font-bold text-[#1E3A8A]">{l.method}</td>
                    <td className="py-2 pr-3 font-mono">{l.path}</td>
                    <td className="py-2 pr-3">
                      <span className={`px-2 py-0.5 rounded-full font-bold ${l.status_code >= 500 ? 'bg-red-100 text-red-700' : l.status_code >= 400 ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                        {l.status_code}
                      </span>
                    </td>
                    <td className="py-2 pr-3">{l.latency_ms} ms</td>
                    <td className="py-2 text-slate-500">{new Date(l.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB 4: System & SQLite Maintenance */}
      {tab === 'maintenance' && maintStats && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="card-surface p-6 space-y-4">
            <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <Database className="h-4 w-4 text-[#0F766E]" /> SQLite Database Diagnostics (nexora.db)
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-slate-500">DB File Size</div>
                <div className="text-base font-extrabold text-[#0B1F3A]">{maintStats.db_file_size_kb} KB</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-slate-500">PRAGMA foreign_keys</div>
                <div className="text-base font-extrabold text-[#0F766E]">{maintStats.sqlite_foreign_keys ? 'ON' : 'OFF'}</div>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {Object.entries(maintStats.table_counts || {}).map(([tbl, count]: [string, any]) => (
                <div key={tbl} className="p-2.5 rounded-xl bg-slate-50 text-center">
                  <div className="font-extrabold text-[#0B1F3A]">{count}</div>
                  <div className="text-slate-500 truncate">{tbl}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="card-surface p-6 space-y-4">
            <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-600" /> Maintenance &amp; Log Cleanup
            </h2>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-bold text-[#0B1F3A]">Platform Maintenance Mode</div>
                <div className="text-xs text-slate-500">Returns HTTP 503 for non-admin API routes while keeping Admin online.</div>
              </div>
              <button
                onClick={toggleMaintenance}
                className={`px-4 py-2 rounded-xl text-xs font-bold ${
                  maintStats.maintenance_mode ? 'bg-red-600 text-white' : 'bg-[#0B1F3A] text-white'
                }`}
              >
                {maintStats.maintenance_mode ? 'Turn OFF' : 'Turn ON'}
              </button>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => purgeLogs(30)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5"
              >
                <Trash2 className="h-3.5 w-3.5" /> Purge Telemetry &gt; 30 Days
              </button>
              <button
                onClick={() => purgeLogs(0)}
                className="px-4 py-2 rounded-xl border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 inline-flex items-center gap-1.5"
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear All Telemetry Logs
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inspector Drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="bg-white w-full max-w-lg h-full p-6 overflow-y-auto shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-bold text-[#0B1F3A]">{drawer.agent_name}</h3>
              <button onClick={() => setDrawer(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            <StatusBadge status={drawer.status} />
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div className="font-bold text-slate-500 uppercase mb-1">Sanitized Input</div>
              <pre className="whitespace-pre-wrap break-all text-slate-700">{drawer.input_summary}</pre>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div className="font-bold text-slate-500 uppercase mb-1">Sanitized Output (Read-Only)</div>
              <pre className="whitespace-pre-wrap break-all text-slate-700">{drawer.output_summary}</pre>
            </div>
            {drawer.error_message && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                <strong>Error:</strong> {drawer.error_message}
              </div>
            )}
            {!drawer.reviewed_at && (
              <button onClick={() => markReviewed(drawer.id)} className="w-full py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold inline-flex items-center justify-center gap-2">
                <CheckCircle2 className="h-4 w-4" /> Mark Run Reviewed
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
