import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { format } from 'date-fns';
import { CheckCircle2, Clock, History, MessageSquare, Plus, Search, Send, ShieldCheck, Users } from 'lucide-react';
import { io } from 'socket.io-client';
import { ActivityLog, ScheduledMessage, TelegramAccount, TelegramGroup } from './types';

type Tab = 'accounts' | 'scheduler' | 'logs';

const SidebarItem = ({ icon: Icon, label, active, onClick }: { icon: any; label: string; active: boolean; onClick: () => void }) => (
  <button onClick={onClick} className={`w-full flex items-center gap-3 rounded-lg border px-4 py-3 text-left transition-all ${active ? 'border-sky-400 bg-sky-400/10 text-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.2)]' : 'border-transparent text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'}`}>
    <Icon size={18} />
    <span className="text-[13px] font-medium tracking-wide">{label}</span>
  </button>
);

const Card = ({ children, className = '' }: { children: React.ReactNode; className?: string; key?: React.Key }) => (
  <div className={`rounded-2xl border border-white/10 bg-slate-800 ${className}`}>{children}</div>
);

async function fetchJson<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message = data && typeof data === 'object'
      ? ('detail' in data && typeof data.detail === 'string' ? data.detail : 'error' in data && typeof data.error === 'string' ? data.error : null)
      : null;
    throw new Error(message || `Request failed with status ${response.status}`);
  }

  return data as T;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('accounts');
  const [accounts, setAccounts] = useState<TelegramAccount[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [messages, setMessages] = useState<ScheduledMessage[]>([]);
  const [isAddAccountOpen, setIsAddAccountOpen] = useState(false);
  const [isCreateCampaignOpen, setIsCreateCampaignOpen] = useState(false);
  const [authStep, setAuthStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [tempId, setTempId] = useState('');
  const [phoneCodeHash, setPhoneCodeHash] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [campText, setCampText] = useState('');
  const [campPrefix, setCampPrefix] = useState('');
  const [campSuffix, setCampSuffix] = useState('');
  const [campInterval, setCampInterval] = useState(60);
  const [campSelectedAcc, setCampSelectedAcc] = useState('');
  const [availableGroups, setAvailableGroups] = useState<TelegramGroup[]>([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [groupLoadError, setGroupLoadError] = useState('');

  const effectiveCampaignAccountId = campSelectedAcc || accounts[0]?.id || '';

  const sendCode = async () => {
    setIsLoading(true);
    try {
      const data = await fetchJson<{ tempId: string; phoneCodeHash: string }>('/api/telegram/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber: phone }),
      });
      setTempId(data.tempId);
      setPhoneCodeHash(data.phoneCodeHash);
      setAuthStep('code');
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error sending code');
    }
    setIsLoading(false);
  };

  const signIn = async () => {
    setIsLoading(true);
    try {
      const account = await fetchJson<TelegramAccount>('/api/telegram/auth/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tempId, phoneNumber: phone, phoneCodeHash, code }),
      });
      setAccounts(prev => [...prev.filter(item => item.id !== account.id), account]);
      setIsAddAccountOpen(false);
      setAuthStep('phone');
      setPhone('');
      setCode('');
      setTempId('');
      setPhoneCodeHash('');
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error signing in');
    }
    setIsLoading(false);
  };

  const createCampaign = async () => {
    if (!effectiveCampaignAccountId) return alert('Connect an account before creating a campaign.');
    if (selectedGroupIds.length === 0) return alert('Select at least one destination group.');

    try {
      const message = await fetchJson<ScheduledMessage>('/api/messages/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: effectiveCampaignAccountId,
          groupIds: selectedGroupIds,
          text: campText,
          prefix: campPrefix,
          suffix: campSuffix,
          scheduledTime: new Date().toISOString(),
          intervalMinutes: campInterval,
          jitterMinutes: 30,
        }),
      });
      setMessages(prev => [...prev, message]);
      setIsCreateCampaignOpen(false);
      setSelectedGroupIds([]);
      setCampText('');
      setCampPrefix('');
      setCampSuffix('');
      setCampInterval(60);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error creating campaign');
    }
  };

  useEffect(() => {
    const socket = io();
    socket.on('new_log', (log: ActivityLog) => setLogs(prev => [log, ...prev].slice(0, 500)));
    socket.on('message_updated', (updated: ScheduledMessage) => {
      setMessages(prev => prev.some(message => message.id === updated.id) ? prev.map(message => message.id === updated.id ? updated : message) : [...prev, updated]);
    });

    const load = async () => {
      try {
        const [initialAccounts, initialLogs, initialMessages] = await Promise.all([
          fetchJson<TelegramAccount[]>('/api/accounts'),
          fetchJson<ActivityLog[]>('/api/logs'),
          fetchJson<ScheduledMessage[]>('/api/messages'),
        ]);
        setAccounts(initialAccounts);
        setLogs(initialLogs);
        setMessages(initialMessages);
      } catch (e) {
        alert(e instanceof Error ? e.message : 'Failed to load application data');
      }
    };

    void load();
    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!isCreateCampaignOpen) return;
    if (!effectiveCampaignAccountId) {
      setAvailableGroups([]);
      setSelectedGroupIds([]);
      setGroupLoadError('');
      return;
    }

    let disposed = false;
    const loadGroups = async () => {
      try {
        setGroupLoadError('');
        const groups = await fetchJson<TelegramGroup[]>(`/api/accounts/${effectiveCampaignAccountId}/groups`);
        if (disposed) return;
        setAvailableGroups(groups);
        setSelectedGroupIds(current => current.filter(groupId => groups.some(group => group.id === groupId)));
      } catch (e) {
        if (disposed) return;
        setAvailableGroups([]);
        setSelectedGroupIds([]);
        setGroupLoadError(e instanceof Error ? e.message : 'Failed to load groups');
      }
    };

    void loadGroups();
    return () => {
      disposed = true;
    };
  }, [effectiveCampaignAccountId, isCreateCampaignOpen]);

  const toggleGroup = (groupId: string) => {
    setSelectedGroupIds(current => current.includes(groupId) ? current.filter(id => id !== groupId) : [...current, groupId]);
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-50 flex font-sans selection:bg-slate-700">
      <aside className="w-64 border-r border-white/10 bg-black/20 p-6 backdrop-blur-xl">
        <div className="mb-8 flex items-center gap-3 px-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-400 text-slate-900 shadow-[0_0_10px_rgba(56,189,248,0.2)]"><Send size={20} /></div>
          <div><h1 className="text-lg font-bold tracking-tight">TelePulse</h1><p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">Admin Suite</p></div>
        </div>
        <nav className="space-y-2">
          <SidebarItem icon={Users} label="Accounts" active={activeTab === 'accounts'} onClick={() => setActiveTab('accounts')} />
          <SidebarItem icon={MessageSquare} label="Scheduler" active={activeTab === 'scheduler'} onClick={() => setActiveTab('scheduler')} />
          <SidebarItem icon={History} label="Live Logs" active={activeTab === 'logs'} onClick={() => setActiveTab('logs')} />
        </nav>
        <div className="mt-8 rounded-xl border border-green-500/20 bg-green-500/10 p-4">
          <div className="mb-2 flex items-center gap-2 text-green-500"><ShieldCheck size={14} /><span className="text-[11px] font-bold uppercase tracking-[0.5px]">Simulating: Active</span></div>
          <p className="text-[11px] text-green-500/80">Proxies: 12/12 Live</p>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-slate-900/80 px-8 py-4 backdrop-blur-xl">
          <h2 className="text-[18px] font-semibold capitalize tracking-tight">{activeTab === 'logs' ? 'Real-time Activity' : activeTab}</h2>
          <div className="relative flex items-center">
            <Search className="absolute left-3 text-slate-500" size={14} />
            <input type="text" placeholder="Search..." className="w-48 rounded-lg border border-white/10 bg-black/20 py-1.5 pl-9 pr-4 text-[13px] outline-none transition-all focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
          </div>
        </header>
        <div className="mx-auto max-w-7xl p-8">
          <AnimatePresence mode="wait">
            {activeTab === 'accounts' && <AccountsPanel accounts={accounts} onAdd={() => setIsAddAccountOpen(true)} />}
            {activeTab === 'scheduler' && <SchedulerPanel messages={messages} onCreate={() => setIsCreateCampaignOpen(true)} />}
            {activeTab === 'logs' && <LogsPanel logs={logs} onClear={() => setLogs([])} />}
          </AnimatePresence>
        </div>
      </main>
      <AnimatePresence>
        {isAddAccountOpen && (
          <Modal title="Link Telegram Account" onClose={() => setIsAddAccountOpen(false)}>
            {authStep === 'phone' ? (
              <div className="space-y-4">
                <LabeledField label="Phone Number">
                  <input value={phone} onChange={event => setPhone(event.target.value)} placeholder="Leave blank to use .env, or enter manually" className="w-full rounded-lg border border-white/10 bg-black/20 p-3 text-xs text-slate-50 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
                </LabeledField>
                <PrimaryButton onClick={sendCode} disabled={isLoading}>{isLoading ? 'Sending...' : 'Send Authentication Code'}</PrimaryButton>
              </div>
            ) : (
              <div className="space-y-4">
                <LabeledField label="Verification Code">
                  <input value={code} onChange={event => setCode(event.target.value)} placeholder="12345" className="w-full rounded-lg border border-white/10 bg-black/20 p-3 text-center text-2xl tracking-[0.5em] text-slate-50 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
                </LabeledField>
                <PrimaryButton onClick={signIn} disabled={isLoading}>{isLoading ? 'Authenticating...' : 'Sign In'}</PrimaryButton>
                <button onClick={() => setAuthStep('phone')} className="w-full text-xs text-slate-400 hover:text-slate-200">Back to Phone Number</button>
              </div>
            )}
          </Modal>
        )}
        {isCreateCampaignOpen && (
          <Modal title="Create Messaging Campaign" badge="Bypass Active" onClose={() => setIsCreateCampaignOpen(false)} wide>
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <LabeledField label="Account">
                  <select value={effectiveCampaignAccountId} onChange={event => setCampSelectedAcc(event.target.value)} className="w-full rounded-lg border border-white/10 bg-black/20 p-3 text-[13px] text-slate-50 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400">
                    {accounts.map(account => <option key={account.id} value={account.id}>{account.name} ({account.phoneNumber})</option>)}
                    {accounts.length === 0 && <option value="">No accounts connected</option>}
                  </select>
                </LabeledField>
              </div>
              <div className="col-span-2">
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-[12px] font-medium text-slate-400">Destination Groups</label>
                  <span className="text-[11px] text-slate-500">{selectedGroupIds.length} selected</span>
                </div>
                <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-white/10 bg-black/20 p-2">
                  {groupLoadError && <p className="px-3 py-2 text-[12px] text-red-400">{groupLoadError}</p>}
                  {!groupLoadError && availableGroups.length === 0 && <p className="px-3 py-2 text-[12px] text-slate-500">{effectiveCampaignAccountId ? 'No groups available for this account yet.' : 'Select an account to load groups.'}</p>}
                  {availableGroups.map(group => (
                    <label key={group.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-transparent px-3 py-2 hover:border-white/10 hover:bg-white/5">
                      <input type="checkbox" checked={selectedGroupIds.includes(group.id)} onChange={() => toggleGroup(group.id)} className="mt-0.5 h-4 w-4 rounded border-white/10 bg-slate-900 text-sky-400 focus:ring-sky-400" />
                      <span className="flex-1">
                        <span className="block text-[13px] text-slate-100">{group.title}</span>
                        <span className="block font-mono text-[11px] text-slate-500">{group.id}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="col-span-2">
                <LabeledField label="Message Content">
                  <textarea rows={4} value={campText} onChange={event => setCampText(event.target.value)} placeholder="Type your message here... use {rand} for dynamic words" className="h-[120px] w-full resize-none rounded-lg border border-white/10 bg-black/20 p-3 text-[14px] text-slate-50 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
                </LabeledField>
              </div>
              <LabeledField label="Prefix (Anti-Duplication)">
                <input value={campPrefix} onChange={event => setCampPrefix(event.target.value)} placeholder="e.g. [SYSTEM AD]" className="w-full rounded-lg border border-white/10 bg-black/20 p-3 text-[13px] outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
              </LabeledField>
              <LabeledField label="Suffix (Anti-Duplication)">
                <input value={campSuffix} onChange={event => setCampSuffix(event.target.value)} placeholder="e.g. Sent via TelePulse" className="w-full rounded-lg border border-white/10 bg-black/20 p-3 text-[13px] outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
              </LabeledField>
              <div className="col-span-2 rounded-xl border border-dashed border-sky-400 bg-sky-400/5 p-4">
                <label className="mb-3 block text-[12px] font-medium text-sky-400">Smart Scheduler (Human Simulation)</label>
                <div className="grid grid-cols-2 gap-4">
                  <LabeledField label="Interval (Minutes)">
                    <input type="number" value={campInterval} onChange={event => setCampInterval(Number(event.target.value))} className="w-full rounded-lg border border-white/10 bg-black/20 p-2.5 text-[13px] outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
                  </LabeledField>
                  <LabeledField label="Random Offset (Jitter)">
                    <input type="text" disabled value="+/- 30 mins" className="w-full cursor-not-allowed rounded-lg border border-white/10 bg-black/20 p-2.5 text-[13px] opacity-50" />
                  </LabeledField>
                </div>
              </div>
            </div>
            <div className="mt-6 flex gap-3">
              <PrimaryButton onClick={createCampaign}>Start Campaign</PrimaryButton>
              <button onClick={() => setIsCreateCampaignOpen(false)} className="flex-1 rounded-lg border border-white/10 bg-slate-700/50 py-3 font-bold text-slate-300 transition-all hover:bg-slate-700">Cancel</button>
            </div>
          </Modal>
        )}
      </AnimatePresence>
    </div>
  );
}

function AccountsPanel({ accounts, onAdd }: { accounts: TelegramAccount[]; onAdd: () => void }) {
  return (
    <motion.div key="accounts" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-6">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {accounts.map(account => (
          <Card key={account.id} className="group border-transparent p-5 transition-colors hover:border-white/20">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-[12px] border border-transparent bg-slate-700 text-lg font-bold transition-all group-hover:border-sky-400 group-hover:shadow-[0_0_10px_rgba(56,189,248,0.2)]">{account.name.charAt(0)}</div>
                <div><h4 className="text-sm font-semibold">{account.name}</h4><p className="font-mono text-xs text-slate-400">{account.phoneNumber}</p></div>
              </div>
              <CheckCircle2 size={16} className="text-green-500" />
            </div>
          </Card>
        ))}
        <button onClick={onAdd} className="flex h-[160px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-white/10 bg-slate-800 text-slate-400 transition-all hover:border-sky-400 hover:text-sky-400">
          <div className="flex h-12 w-12 items-center justify-center rounded-[12px] border border-white/10"><Plus size={24} /></div>
          <span className="text-[13px] font-medium tracking-[0.5px]">Add Telegram Account</span>
        </button>
      </div>
    </motion.div>
  );
}

function SchedulerPanel({ messages, onCreate }: { messages: ScheduledMessage[]; onCreate: () => void }) {
  return (
    <motion.div key="scheduler" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-4 py-2 text-sm text-slate-200"><Clock size={16} className="text-sky-400" />{messages.length} Active Schedules</div>
        <button onClick={onCreate} className="flex items-center gap-2 rounded-lg bg-sky-400 px-5 py-2.5 text-sm font-bold text-slate-900 shadow-[0_0_10px_rgba(56,189,248,0.2)] transition-all hover:bg-sky-500"><Plus size={18} />Create Campaign</button>
      </div>
      <Card className="overflow-hidden">
        <table className="w-full text-left">
          <thead className="bg-slate-900/50 text-[11px] font-semibold uppercase tracking-[0.5px] text-slate-400"><tr><th className="border-b border-white/10 px-6 py-4">Campaign</th><th className="border-b border-white/10 px-6 py-4">Account</th><th className="border-b border-white/10 px-6 py-4">Groups</th><th className="border-b border-white/10 px-6 py-4">Next Run</th><th className="border-b border-white/10 px-6 py-4 text-right">Status</th></tr></thead>
          <tbody className="divide-y divide-white/5">
            {messages.map(message => (
              <tr key={message.id} className="group cursor-pointer transition-colors hover:bg-black/20">
                <td className="px-6 py-4"><div className="flex items-center gap-3"><div className="flex h-8 w-8 items-center justify-center rounded bg-slate-700/50"><MessageSquare size={14} className="text-slate-400" /></div><div><p className="line-clamp-1 text-[13px] font-medium text-slate-200">{message.text || 'Untitled Campaign'}</p><p className="text-[11px] text-slate-500">Prefix: {message.prefix || 'None'}</p></div></div></td>
                <td className="px-6 py-4"><span className="rounded border border-white/5 bg-black/20 px-2.5 py-1 font-mono text-[11px] text-slate-300">{message.accountId.substring(0, 6)}...</span></td>
                <td className="px-6 py-4 font-mono text-[11px] text-slate-400">{message.groupIds.length} Groups</td>
                <td className="px-6 py-4 text-[12px] text-slate-300">{format(new Date(message.scheduledTime), 'MMM d, HH:mm')}</td>
                <td className="px-6 py-4 text-right"><StatusPill status={message.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {messages.length === 0 && <div className="py-20 text-center text-[13px] italic text-slate-500">No campaigns scheduled yet.</div>}
      </Card>
    </motion.div>
  );
}

function LogsPanel({ logs, onClear }: { logs: ActivityLog[]; onClear: () => void }) {
  return (
    <motion.div key="logs" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="font-mono text-[12px] text-slate-400">Stream monitor active - Showing latest 500 events</p>
        <button onClick={onClear} className="text-[11px] font-bold uppercase tracking-wider text-slate-400 transition-colors hover:text-slate-200">Clear Terminal</button>
      </div>
      <Card className="overflow-hidden bg-black/30 font-mono text-[11px] text-slate-400 shadow-2xl">
        <div className="flex items-center gap-2 border-b border-white/10 bg-slate-800 px-4 py-3"><div className="h-3 w-3 rounded-full border border-red-500/40 bg-red-500/20" /><div className="h-3 w-3 rounded-full border border-yellow-500/40 bg-yellow-500/20" /><div className="h-3 w-3 rounded-full border border-green-500/40 bg-green-500/20" /><span className="ml-4 font-semibold uppercase tracking-[0.5px] text-slate-400">system_terminal_v1.0.4</span></div>
        <div className="h-[600px] space-y-1 overflow-y-auto p-4">{logs.map(log => <LogLine key={log.id} log={log} />)}{logs.length === 0 && <span className="px-2 italic text-slate-500">Waiting for incoming signals...</span>}</div>
      </Card>
    </motion.div>
  );
}

function Modal({ children, title, badge, onClose, wide }: { children: React.ReactNode; title: string; badge?: string; onClose: () => void; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-slate-900/80 backdrop-blur-sm" />
      <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className={`relative w-full rounded-2xl border border-white/10 bg-slate-800 p-6 shadow-[0_0_40px_rgba(0,0,0,0.5)] ${wide ? 'max-w-2xl max-h-[90vh] overflow-y-auto' : 'max-w-md'}`}>
        <h2 className="mb-6 flex items-center justify-between text-[18px] font-semibold"><span>{title}</span>{badge && <span className="text-[12px] font-semibold uppercase tracking-[0.5px] text-sky-400">{badge}</span>}</h2>
        {children}
      </motion.div>
    </div>
  );
}

function LabeledField({ children, label }: { children: React.ReactNode; label: string }) {
  return <label className="block space-y-2 text-[12px] font-medium text-slate-400">{label}{children}</label>;
}

function PrimaryButton({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return <button onClick={onClick} disabled={disabled} className="w-full rounded-lg bg-sky-400 py-3 font-bold text-slate-900 transition-all hover:bg-sky-500 disabled:opacity-50">{children}</button>;
}

function StatusPill({ status }: { status: ScheduledMessage['status'] }) {
  const styles = status === 'running' ? 'bg-sky-400/10 text-sky-400 border-sky-400/20' : status === 'completed' ? 'bg-green-500/10 text-green-500 border-green-500/20' : status === 'failed' ? 'bg-red-500/10 text-red-500 border-red-500/20' : 'bg-slate-500/10 text-slate-400 border-slate-500/20';
  const dot = status === 'running' ? 'bg-sky-400 animate-pulse' : status === 'completed' ? 'bg-green-500' : status === 'failed' ? 'bg-red-500' : 'bg-slate-400';
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.5px] ${styles}`}><span className={`h-1.5 w-1.5 rounded-full ${dot}`} />{status}</span>;
}

function LogLine({ log }: { log: ActivityLog; key?: React.Key }) {
  const typeClass = log.type === 'success' ? 'text-green-500' : log.type === 'error' ? 'text-red-500' : log.type === 'warning' ? 'text-yellow-500' : 'text-sky-400';
  const messageClass = log.type === 'error' ? 'text-red-400' : log.type === 'success' ? 'text-slate-300' : 'text-slate-400';
  const label = log.type === 'info' ? 'INFO' : log.type === 'success' ? 'SUCCESS' : log.type === 'error' ? 'ERROR' : log.type === 'warning' ? 'WARN' : log.type;
  return <div className="flex gap-3 rounded px-2 py-[2px] transition-colors hover:bg-white/5"><span className="flex-shrink-0 text-sky-400">[{format(new Date(log.timestamp), 'HH:mm:ss')}]</span><span className={`w-16 flex-shrink-0 font-bold uppercase ${typeClass}`}>{label}</span><span className="flex-shrink-0 text-slate-500">@acc_{log.accountId.substring(0, 4)}</span><span className={messageClass}>{log.message}{log.details && <span className="ml-2 italic text-slate-500">({log.details})</span>}</span></div>;
}
