import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Clock, History, MessageSquare, Pencil, Plus } from 'lucide-react';
import { format } from 'date-fns';
import { ActivityLog, ScheduledMessage, TelegramAccount } from '../types';
import { formatDuration } from '../lib/campaigns';
import { Card, LogLine, StatusPill } from './ui';

export function AccountsPanel({ accounts, onAdd }: { accounts: TelegramAccount[]; onAdd: () => void }) {
  return (
    <motion.div key="accounts" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-6">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {accounts.map(account => (
          <Card key={account.id} className="group border-transparent p-5 transition-colors hover:border-white/20">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-3 border border-transparent bg-slate-700 text-lg font-bold transition-all group-hover:border-sky-400 group-hover:shadow-[0_0_10px_rgba(56,189,248,0.2)]">{account.name.charAt(0)}</div>
                <div>
                  <h4 className="text-sm font-semibold">{account.name}</h4>
                  <p className="font-mono text-xs text-slate-400">{account.phoneNumber}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {account.isConnected
                      ? 'Connected to Telegram'
                      : account.status === 'session_available'
                        ? 'Session file found, waiting for successful Telegram connection'
                        : account.status === 'missing_session'
                          ? 'Configured in .env, no session file yet'
                          : 'Configured, last connection attempt failed'}
                  </p>
                </div>
              </div>
              {account.isConnected ? (
                <CheckCircle2 size={16} className="text-green-500" />
              ) : (
                <AlertTriangle size={16} className="text-amber-400" />
              )}
            </div>
            {account.connectionError && (
              <p className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                {account.connectionError}
              </p>
            )}
          </Card>
        ))}
        <button onClick={onAdd} className="flex h-40 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-white/10 bg-slate-800 text-slate-400 transition-all hover:border-sky-400 hover:text-sky-400">
          <div className="flex h-12 w-12 items-center justify-center rounded-3 border border-white/10"><Plus size={24} /></div>
          <span className="text-[13px] font-medium tracking-[0.5px]">Add Telegram Account</span>
        </button>
      </div>
    </motion.div>
  );
}

export function SchedulerPanel({
  accounts,
  messages,
  onCreate,
  onEdit,
}: {
  accounts: TelegramAccount[];
  messages: ScheduledMessage[];
  onCreate: () => void;
  onEdit: (message: ScheduledMessage) => void;
}) {
  const accountNameById = new Map(accounts.map(account => [account.id, account.name]));

  return (
    <motion.div key="scheduler" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-4 py-2 text-sm text-slate-200"><Clock size={16} className="text-sky-400" />{messages.length} Active Schedules</div>
        <button onClick={onCreate} className="flex items-center gap-2 rounded-lg bg-sky-400 px-5 py-2.5 text-sm font-bold text-slate-900 shadow-[0_0_10px_rgba(56,189,248,0.2)] transition-all hover:bg-sky-500"><Plus size={18} />Create Campaign</button>
      </div>
      <Card className="overflow-hidden">
        <table className="w-full text-left">
          <thead className="bg-slate-900/50 text-[11px] font-semibold uppercase tracking-[0.5px] text-slate-400">
            <tr>
              <th className="border-b border-white/10 px-6 py-4">Campaign</th>
              <th className="border-b border-white/10 px-6 py-4">Account</th>
              <th className="border-b border-white/10 px-6 py-4">Window</th>
              <th className="border-b border-white/10 px-6 py-4">Next Run</th>
              <th className="border-b border-white/10 px-6 py-4 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {messages.map(message => (
              <tr key={message.id} className="group transition-colors hover:bg-black/20">
                <td className="px-6 py-4">
                  <div className="flex items-start gap-3">
                    <div className="mt-1 flex h-8 w-8 items-center justify-center rounded bg-slate-700/50"><MessageSquare size={14} className="text-slate-400" /></div>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 text-[13px] font-medium text-slate-200">{message.text || 'Untitled Campaign'}</p>
                      <p className="text-[11px] text-slate-500">{message.groupIds.length} groups | template {message.templateId ? 'saved' : 'custom'} | jitter +/- {message.jitterMinutes}m</p>
                    </div>
                    <button onClick={() => onEdit(message)} className="rounded-lg border border-white/10 bg-slate-900/60 p-2 text-slate-400 transition-colors hover:border-sky-400/40 hover:text-sky-300">
                      <Pencil size={14} />
                    </button>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="space-y-1">
                    <span className="block rounded border border-white/5 bg-black/20 px-2.5 py-1 text-[11px] text-slate-300">{accountNameById.get(message.accountId) || message.accountId.substring(0, 6)}</span>
                    <span className="block font-mono text-[10px] text-slate-500">{message.accountId.substring(0, 8)}...</span>
                  </div>
                </td>
                <td className="px-6 py-4 text-[12px] text-slate-300">
                  <div>{formatDuration(message.durationMinutes)}</div>
                  <div className="text-[11px] text-slate-500">every {message.intervalMinutes}m</div>
                </td>
                <td className="px-6 py-4 text-[12px] text-slate-300">
                  <div>{format(new Date(message.scheduledTime), 'MMM d, HH:mm')}</div>
                  {message.lastRun && <div className="text-[11px] text-slate-500">last {format(new Date(message.lastRun), 'MMM d, HH:mm')}</div>}
                </td>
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

export function LogsPanel({ logs, onClear }: { logs: ActivityLog[]; onClear: () => void }) {
  return (
    <motion.div key="logs" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="font-mono text-[12px] text-slate-400">Stream monitor active - Showing latest 500 events</p>
        <button onClick={onClear} className="text-[11px] font-bold uppercase tracking-wider text-slate-400 transition-colors hover:text-slate-200">Clear Terminal</button>
      </div>
      <Card className="overflow-hidden bg-black/30 font-mono text-[11px] text-slate-400 shadow-2xl">
        <div className="flex items-center gap-2 border-b border-white/10 bg-slate-800 px-4 py-3"><div className="h-3 w-3 rounded-full border border-red-500/40 bg-red-500/20" /><div className="h-3 w-3 rounded-full border border-yellow-500/40 bg-yellow-500/20" /><div className="h-3 w-3 rounded-full border border-green-500/40 bg-green-500/20" /><span className="ml-4 font-semibold uppercase tracking-[0.5px] text-slate-400">system_terminal_v1.0.4</span></div>
        <div className="h-150 space-y-1 overflow-y-auto p-4">{logs.map(log => <LogLine key={log.id} log={log} />)}{logs.length === 0 && <span className="px-2 italic text-slate-500">Waiting for incoming signals...</span>}</div>
      </Card>
    </motion.div>
  );
}

export function FilteredPanels({
  active,
  accounts,
  messages,
  logs,
  onAddAccount,
  onCreateCampaign,
  onEditCampaign,
  onClearLogs,
}: {
  active: 'accounts' | 'scheduler' | 'logs';
  accounts: TelegramAccount[];
  messages: ScheduledMessage[];
  logs: ActivityLog[];
  onAddAccount: () => void;
  onCreateCampaign: () => void;
  onEditCampaign: (message: ScheduledMessage) => void;
  onClearLogs: () => void;
}) {
  return (
    <AnimatePresence mode="wait">
      {active === 'accounts' && <AccountsPanel accounts={accounts} onAdd={onAddAccount} />}
      {active === 'scheduler' && <SchedulerPanel accounts={accounts} messages={messages} onCreate={onCreateCampaign} onEdit={onEditCampaign} />}
      {active === 'logs' && <LogsPanel logs={logs} onClear={onClearLogs} />}
    </AnimatePresence>
  );
}
