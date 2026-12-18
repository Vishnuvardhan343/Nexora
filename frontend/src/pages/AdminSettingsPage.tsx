import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Plus, RefreshCw, Save, Shield, Trash2 } from 'lucide-react';
import { LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface ManagedApiKey {
  id: number;
  label: string;
  provider: string;
  masked_key: string;
  model_override: string;
  is_active: boolean;
  created_at?: string | null;
}

interface ApiKeyData {
  pool_status: {
    groq_pool_size: number;
    db_keys_active?: number;
    cooling_keys_count: number;
    cooling_fingerprints: string[];
    fast_model: string;
    heavy_model: string;
  };
  env_summary: { env_var: string; provider: string; count: number; masked_previews: string[] }[];
  managed_keys: ManagedApiKey[];
}

export const AdminSettingsPage: React.FC = () => {
  const [settings, setSettings] = useState<{ key: string; value: string; type: string }[]>([]);
  const [flags, setFlags] = useState<{ key: string; value: boolean; description: string }[]>([]);
  const [apiKeyData, setApiKeyData] = useState<ApiKeyData | null>(null);
  const [keyLabel, setKeyLabel] = useState('');
  const [keyProvider, setKeyProvider] = useState<'groq' | 'openrouter' | 'openai'>('groq');
  const [keyValue, setKeyValue] = useState('');
  const [keyModel, setKeyModel] = useState('');
  const [confirmSave, setConfirmSave] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const [sRes, fRes, kRes] = await Promise.all([
      api.get('/admin/settings'),
      api.get('/admin/feature-flags'),
      api.get<ApiKeyData>('/admin/api-keys'),
    ]);
    setSettings(sRes.data);
    setFlags(fRes.data);
    setApiKeyData(kRes.data);
    setLoading(false);
  };

  const refreshKeys = async () => {
    const kRes = await api.get<ApiKeyData>('/admin/api-keys');
    setApiKeyData(kRes.data);
  };

  const handleAddKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await api.post('/admin/api-keys', {
        label: keyLabel,
        provider: keyProvider,
        api_key: keyValue,
        model_override: keyModel || undefined,
      });
      setKeyLabel('');
      setKeyValue('');
      setKeyModel('');
      setMsg('API key added and synced to active agent pool.');
      refreshKeys();
    } catch (err: any) {
      setMsg(err?.response?.data?.detail || 'Failed to add API key.');
    }
  };

  const handleToggleKey = async (k: ManagedApiKey) => {
    await api.patch(`/admin/api-keys/${k.id}/status`, { status: k.is_active ? 'Inactive' : 'Active' });
    refreshKeys();
  };

  const handleDeleteKey = async (k: ManagedApiKey) => {
    if (!window.confirm(`Delete API key "${k.label}"?`)) return;
    await api.delete(`/admin/api-keys/${k.id}`);
    setMsg(`Deleted API key "${k.label}".`);
    refreshKeys();
  };

  const handleClearCooldowns = async () => {
    const res = await api.post<{ cleared: number }>('/admin/api-keys/clear-cooldowns');
    setMsg(`Cleared ${res.data.cleared} rate-limit cooldown(s).`);
    refreshKeys();
  };

  useEffect(() => {
    load();
  }, []);

  const handleSaveAll = async () => {
    const settingsObj: Record<string, string> = {};
    settings.forEach((s) => (settingsObj[s.key] = s.value));
    const flagsObj: Record<string, boolean> = {};
    flags.forEach((f) => (flagsObj[f.key] = f.value));

    await Promise.all([
      api.put('/admin/settings', { settings: settingsObj }),
      api.put('/admin/feature-flags', { flags: flagsObj }),
    ]);
    setConfirmSave(false);
    setMsg('System settings and feature flags saved to SQLite.');
  };

  if (loading) return <LoadingSkeleton count={2} />;

  return (
    <div className="max-w-4xl space-y-6">
      {msg && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm text-[#0F766E] flex items-center gap-2 font-medium">
          <CheckCircle2 className="h-4 w-4" /> {msg}
        </div>
      )}

      <div className="card-surface p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#0B1F3A]">General, AI &amp; Security Settings</h2>
          <span className="text-xs text-slate-500 flex items-center gap-1">
            <Shield className="h-3.5 w-3.5 text-[#0F766E]" /> Secrets remain in .env only
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {settings.map((s, idx) => (
            <div key={s.key}>
              <label className="block text-xs font-semibold text-slate-600 mb-1 uppercase">{s.key.replace(/_/g, ' ')}</label>
              <input
                type="text"
                value={s.value}
                onChange={(e) => {
                  const next = [...settings];
                  next[idx] = { ...s, value: e.target.value };
                  setSettings(next);
                }}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          ))}
        </div>
      </div>

      <div className="card-surface p-6 space-y-3">
        <h3 className="text-base font-bold text-[#0B1F3A]">Feature Flags</h3>
        <div className="space-y-2.5">
          {flags.map((f, idx) => (
            <label key={f.key} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-[#0B1F3A]">{f.key}</div>
                <div className="text-xs text-slate-500">{f.description}</div>
              </div>
              <input
                type="checkbox"
                checked={f.value}
                onChange={(e) => {
                  const next = [...flags];
                  next[idx] = { ...f, value: e.target.checked };
                  setFlags(next);
                }}
                className="h-4 w-4 accent-[#0F766E]"
              />
            </label>
          ))}
        </div>
      </div>

      <div className="flex justify-end">
        <button onClick={() => setConfirmSave(true)} className="px-6 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold inline-flex items-center gap-2">
          <Save className="h-4 w-4" /> Save Configuration
        </button>
      </div>

      {/* LLM API Keys & Provider Pool Management */}
      {apiKeyData && (
        <div className="card-surface p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#0F766E]" /> LLM API Keys &amp; Provider Pool
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Keys are masked after saving and synced live into the agent round-robin pool.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClearCooldowns}
              className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Clear 429 Cooldowns ({apiKeyData.pool_status.cooling_keys_count})
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] uppercase font-semibold text-slate-500">Groq Pool Size</div>
              <div className="text-lg font-bold text-[#0B1F3A]">{apiKeyData.pool_status.groq_pool_size}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] uppercase font-semibold text-slate-500">Admin DB Keys</div>
              <div className="text-lg font-bold text-[#0F766E]">{apiKeyData.pool_status.db_keys_active ?? 0}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] uppercase font-semibold text-slate-500">Fast Model</div>
              <div className="text-xs font-mono font-semibold text-[#0B1F3A] truncate mt-1">{apiKeyData.pool_status.fast_model}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] uppercase font-semibold text-slate-500">Heavy Model</div>
              <div className="text-xs font-mono font-semibold text-[#0B1F3A] truncate mt-1">{apiKeyData.pool_status.heavy_model}</div>
            </div>
          </div>

          {/* .env Baseline */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {apiKeyData.env_summary.map((ev) => (
              <div key={ev.env_var} className="p-3 rounded-xl bg-slate-50/70 border border-slate-200 text-xs">
                <div className="font-mono font-bold text-[#0B1F3A]">{ev.env_var}</div>
                <div className="text-slate-500 mt-0.5">
                  {ev.count > 0 ? `${ev.count} key(s): ${ev.masked_previews.join(', ')}` : 'Not set in .env'}
                </div>
              </div>
            ))}
          </div>

          {/* Add Key Form */}
          <form onSubmit={handleAddKey} className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
            <input
              required
              placeholder="Label (e.g. Groq Backup 1)"
              value={keyLabel}
              onChange={(e) => setKeyLabel(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <select
              value={keyProvider}
              onChange={(e) => setKeyProvider(e.target.value as 'groq' | 'openrouter' | 'openai')}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="groq">Groq</option>
              <option value="openrouter">OpenRouter</option>
              <option value="openai">OpenAI</option>
            </select>
            <input
              required
              type="password"
              placeholder="API Key (stored masked)"
              value={keyValue}
              onChange={(e) => setKeyValue(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <div className="flex gap-2">
              <input
                placeholder="Model override (opt.)"
                value={keyModel}
                onChange={(e) => setKeyModel(e.target.value)}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <Plus className="h-4 w-4" /> Add
              </button>
            </div>
          </form>

          {/* Managed Keys Table */}
          {apiKeyData.managed_keys.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 pr-3">Label</th>
                    <th className="py-2 pr-3">Provider</th>
                    <th className="py-2 pr-3">Masked Key</th>
                    <th className="py-2 pr-3">Model Override</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {apiKeyData.managed_keys.map((k) => (
                    <tr key={k.id}>
                      <td className="py-2.5 pr-3 font-semibold text-[#0B1F3A]">{k.label}</td>
                      <td className="py-2.5 pr-3 text-xs uppercase font-semibold text-[#1E3A8A]">{k.provider}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs text-slate-600">{k.masked_key}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs text-slate-500">{k.model_override || 'Default'}</td>
                      <td className="py-2.5 pr-3">
                        <button
                          type="button"
                          onClick={() => handleToggleKey(k)}
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            k.is_active ? 'bg-teal-50 text-[#0F766E]' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {k.is_active ? 'Active' : 'Disabled'}
                        </button>
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteKey(k)}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 text-red-600"
                          title="Delete API key"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {confirmSave && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="card-surface p-6 max-w-md w-full space-y-4">
            <h3 className="text-lg font-bold text-[#0B1F3A]">Confirm Settings Update?</h3>
            <p className="text-sm text-slate-600">Apply updated platform settings and feature flags?</p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setConfirmSave(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">Cancel</button>
              <button onClick={handleSaveAll} className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold">Confirm</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
