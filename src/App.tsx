import React, { useState, useEffect } from 'react';
import { 
  Users, 
  Send, 
  History, 
  Plus, 
  LogOut, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  MessageSquare,
  Settings,
  ChevronRight,
  ShieldCheck,
  Search,
  ExternalLink
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format } from 'date-fns';
import { io, Socket } from 'socket.io-client';
import { 
  TelegramAccount, 
  TelegramGroup, 
  ScheduledMessage, 
  ActivityLog 
} from './types';

// Components
const SidebarItem = ({ icon: Icon, label, active, onClick }: { icon: any, label: string, active: boolean, onClick: () => void }) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center space-x-3 px-4 py-3 rounded-lg transition-all duration-200 border ${
      active 
        ? 'bg-sky-400/10 text-sky-400 border-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.2)]' 
        : 'border-transparent text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
    }`}
  >
    <Icon size={18} />
    <span className="font-medium text-[13px] tracking-wide">{label}</span>
  </button>
);

const Card = ({ children, title, className = "", key }: { children: React.ReactNode, title?: string, className?: string, key?: string }) => (
  <div className={`bg-slate-800 border border-white/10 rounded-2xl overflow-hidden ${className}`}>
    {title && (
      <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
        <h3 className="text-[13px] font-semibold text-slate-400 uppercase tracking-[0.5px]">{title}</h3>
      </div>
    )}
    <div className="p-5">{children}</div>
  </div>
);

export default function App() {
  const [activeTab, setActiveTab] = useState<'accounts' | 'scheduler' | 'logs'>('accounts');
  const [accounts, setAccounts] = useState<TelegramAccount[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [messages, setMessages] = useState<ScheduledMessage[]>([]);
  const [socket, setSocket] = useState<Socket | null>(null);

  // Modal states
  const [isAddAccountOpen, setIsAddAccountOpen] = useState(false);
  const [isCreateCampaignOpen, setIsCreateCampaignOpen] = useState(false);
  
  // Auth state
  const [authStep, setAuthStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [tempId, setTempId] = useState('');
  const [phoneCodeHash, setPhoneCodeHash] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Campaign state
  const [campText, setCampText] = useState('');
  const [campPrefix, setCampPrefix] = useState('');
  const [campSuffix, setCampSuffix] = useState('');
  const [campInterval, setCampInterval] = useState(60);
  const [campSelectedAcc, setCampSelectedAcc] = useState('');

  const sendCode = async () => {
    setIsLoading(true);
    try {
      const resp = await fetch('/api/telegram/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber: phone }),
      });
      const data = await resp.json();
      setTempId(data.tempId);
      setPhoneCodeHash(data.phoneCodeHash);
      setAuthStep('code');
    } catch (e) {
      alert('Error sending code');
    }
    setIsLoading(false);
  };

  const signIn = async () => {
    setIsLoading(true);
    try {
      const resp = await fetch('/api/telegram/auth/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tempId, phoneNumber: phone, phoneCodeHash, code }),
      });
      const acc = await resp.json();
      setAccounts(prev => [...prev, acc]);
      setIsAddAccountOpen(false);
      setAuthStep('phone');
      setPhone('');
      setCode('');
    } catch (e) {
      alert('Error signing in');
    }
    setIsLoading(false);
  };

  const createCampaign = async () => {
    const campaign = {
      accountId: campSelectedAcc || accounts[0]?.id,
      groupIds: ['-100123456789'], // Mocking a group ID for demo
      text: campText,
      prefix: campPrefix,
      suffix: campSuffix,
      scheduledTime: new Date().toISOString(),
      intervalMinutes: campInterval,
      jitterMinutes: 30,
    };

    const resp = await fetch('/api/messages/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(campaign),
    });
    const newMsg = await resp.json();
    setMessages(prev => [...prev, newMsg]);
    setIsCreateCampaignOpen(false);
  };

  useEffect(() => {
    const s = io();
    setSocket(s);

    s.on('new_log', (log: ActivityLog) => {
      setLogs(prev => [log, ...prev].slice(0, 500));
    });

    s.on('message_updated', (updated: ScheduledMessage) => {
      setMessages(prev => prev.map(m => m.id === updated.id ? updated : m));
    });

    // Initial data
    fetch('/api/accounts').then(r => r.json()).then(setAccounts);
    fetch('/api/logs').then(r => r.json()).then(setLogs);
    fetch('/api/messages').then(r => r.json()).then(setMessages);

    return () => { s.disconnect(); };
  }, []);

  return (
    <div className="min-h-screen bg-slate-900 text-slate-50 flex font-sans selection:bg-slate-700">
      {/* Sidebar */}
      <aside className="w-64 border-r border-white/10 p-6 flex flex-col space-y-8 bg-black/20 backdrop-blur-xl">
        <div className="flex items-center space-x-3 px-2">
          <div className="w-10 h-10 bg-sky-400 rounded-xl flex items-center justify-center shadow-[0_0_10px_rgba(56,189,248,0.2)]">
            <Send className="text-slate-900" size={20} />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight">TelePulse</h1>
            <p className="text-[10px] text-slate-500 font-mono tracking-widest uppercase">Admin Suite</p>
          </div>
        </div>

        <nav className="flex-1 space-y-2">
          <SidebarItem 
            icon={Users} 
            label="Accounts" 
            active={activeTab === 'accounts'} 
            onClick={() => setActiveTab('accounts')} 
          />
          <SidebarItem 
            icon={MessageSquare} 
            label="Scheduler" 
            active={activeTab === 'scheduler'} 
            onClick={() => setActiveTab('scheduler')} 
          />
          <SidebarItem 
            icon={History} 
            label="Live Logs" 
            active={activeTab === 'logs'} 
            onClick={() => setActiveTab('logs')} 
          />
        </nav>

        <div className="pt-6 border-t border-white/10">
          <div className="p-4 bg-green-500/10 rounded-xl border border-green-500/20">
            <div className="flex items-center space-x-2 text-green-500 mb-2">
              <ShieldCheck size={14} className="text-green-500" />
              <span className="text-[11px] font-bold uppercase tracking-[0.5px]">Simulating: Active</span>
            </div>
            <p className="text-[11px] text-green-500/80 mt-1">Proxies: 12/12 Live</p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto relative">
        <header className="sticky top-0 z-10 bg-slate-900/80 backdrop-blur-xl border-b border-white/10 px-8 py-4 flex items-center justify-between">
          <h2 className="text-[18px] font-semibold capitalize tracking-tight flex items-center gap-3">
            {activeTab === 'logs' ? 'Real-time Activity' : activeTab}
          </h2>
          <div className="flex items-center space-x-4">
            <div className="relative flex items-center">
              <Search className="absolute left-3 text-slate-500" size={14} />
              <input 
                type="text" 
                placeholder="Search..." 
                className="bg-black/20 border border-white/10 rounded-lg py-1.5 pl-9 pr-4 text-[13px] focus:border-sky-400 focus:ring-1 focus:ring-sky-400 outline-none w-48 transition-all"
              />
            </div>
          </div>
        </header>

        <div className="p-8 max-w-7xl mx-auto">
          <AnimatePresence mode="wait">
            {activeTab === 'accounts' && (
              <motion.div
                key="accounts"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-6"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {accounts.map(acc => (
                    <Card key={acc.id} className="group transition-colors border-transparent hover:border-white/20">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center space-x-4">
                          <div className="w-12 h-12 bg-slate-700 rounded-[12px] flex items-center justify-center text-lg font-bold border border-transparent group-hover:border-sky-400 group-hover:shadow-[0_0_10px_rgba(56,189,248,0.2)] transition-all">
                            {acc.name.charAt(0)}
                          </div>
                          <div>
                            <h4 className="font-semibold text-sm">{acc.name}</h4>
                            <p className="text-xs text-slate-400 font-mono">{acc.phoneNumber}</p>
                          </div>
                        </div>
                        <CheckCircle2 size={16} className="text-green-500" />
                      </div>
                      <div className="mt-5 pt-5 border-t border-white/10 flex justify-end space-x-3">
                        <button className="text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-white transition-colors">Manage Groups</button>
                        <button className="text-[11px] font-bold uppercase tracking-wider text-red-500 hover:text-red-400 transition-colors">Disconnect</button>
                      </div>
                    </Card>
                  ))}
                  <button 
                    onClick={() => setIsAddAccountOpen(true)}
                    className="h-[160px] bg-slate-800 border-2 border-dashed border-white/10 rounded-2xl flex flex-col items-center justify-center space-y-3 text-slate-400 hover:border-sky-400 hover:text-sky-400 transition-all group"
                  >
                    <div className="w-12 h-12 rounded-[12px] border border-white/10 flex items-center justify-center group-hover:border-sky-400">
                      <Plus size={24} />
                    </div>
                    <span className="text-[13px] font-medium tracking-[0.5px]">Add Telegram Account</span>
                  </button>
                </div>
              </motion.div>
            )}

            {activeTab === 'scheduler' && (
              <motion.div
                key="scheduler"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-6"
              >
                <div className="flex items-center justify-between">
                  <div className="flex space-x-4">
                    <div className="px-4 py-2 bg-black/20 border border-white/10 rounded-lg flex items-center space-x-2">
                      <Clock size={16} className="text-sky-400" />
                      <span className="text-sm text-slate-200">{messages.length} Active Schedules</span>
                    </div>
                  </div>
                  <button 
                    onClick={() => setIsCreateCampaignOpen(true)}
                    className="flex items-center space-x-2 bg-sky-400 hover:bg-sky-500 text-slate-900 px-5 py-2.5 rounded-lg text-sm font-bold transition-all shadow-[0_0_10px_rgba(56,189,248,0.2)] active:scale-95"
                  >
                    <Plus size={18} />
                    <span>Create Campaign</span>
                  </button>
                </div>

                <div className="bg-slate-800 border border-white/10 rounded-2xl overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-slate-900/50 text-[11px] font-semibold uppercase tracking-[0.5px] text-slate-400">
                      <tr>
                        <th className="px-6 py-4 border-b border-white/10">Campaign / Message</th>
                        <th className="px-6 py-4 border-b border-white/10">Account</th>
                        <th className="px-6 py-4 border-b border-white/10">Groups</th>
                        <th className="px-6 py-4 border-b border-white/10">Next Run</th>
                        <th className="px-6 py-4 border-b border-white/10 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {messages.map(msg => (
                        <tr key={msg.id} className="hover:bg-black/20 transition-colors cursor-pointer group">
                          <td className="px-6 py-4">
                            <div className="flex items-center space-x-3">
                              <div className="w-8 h-8 rounded bg-slate-700/50 flex items-center justify-center">
                                <MessageSquare size={14} className="text-slate-400" />
                              </div>
                              <div>
                                <p className="text-[13px] font-medium text-slate-200 line-clamp-1">{msg.text || 'Untitled Campaign'}</p>
                                <p className="text-[11px] text-slate-500">Prefix: {msg.prefix || 'None'}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <span className="text-[11px] font-mono bg-black/20 px-2.5 py-1 rounded border border-white/5 text-slate-300">{msg.accountId.substring(0,6)}...</span>
                          </td>
                          <td className="px-6 py-4 font-mono text-[11px] text-slate-400">
                            {msg.groupIds.length} Groups
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex items-center space-x-2 text-[12px] text-slate-300">
                              <Clock size={12} className="text-slate-500" />
                              <span>{format(new Date(msg.scheduledTime), 'MMM d, HH:mm')}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4 text-right">
                             <span className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-[0.5px] border ${
                               msg.status === 'running' ? 'bg-sky-400/10 text-sky-400 border-sky-400/20' :
                               msg.status === 'completed' ? 'bg-green-500/10 text-green-500 border-green-500/20' :
                               msg.status === 'failed' ? 'bg-red-500/10 text-red-500 border-red-500/20' :
                               'bg-slate-500/10 text-slate-400 border-slate-500/20'
                             }`}>
                               <div className={`w-1.5 h-1.5 rounded-full ${
                                 msg.status === 'running' ? 'bg-sky-400 animate-pulse' :
                                 msg.status === 'completed' ? 'bg-green-500' :
                                 msg.status === 'failed' ? 'bg-red-500' :
                                 'bg-slate-400'
                               }`} />
                               {msg.status}
                             </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {messages.length === 0 && (
                    <div className="py-20 text-center text-slate-500">
                      <p className="text-[13px] italic">No campaigns scheduled yet.</p>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {activeTab === 'logs' && (
              <motion.div
                key="logs"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[12px] text-slate-400 font-mono">Stream monitor active - Showing latest 500 events</p>
                  <button 
                    onClick={() => setLogs([])}
                    className="text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-200 transition-colors"
                  >
                    Clear Terminal
                  </button>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-2xl overflow-hidden font-mono text-[11px] text-slate-400 flex flex-col shadow-2xl">
                  <div className="bg-slate-800 px-4 py-3 border-b border-white/10 flex items-center space-x-2">
                    <div className="w-3 h-3 rounded-full bg-red-500/20 border border-red-500/40" />
                    <div className="w-3 h-3 rounded-full bg-yellow-500/20 border border-yellow-500/40" />
                    <div className="w-3 h-3 rounded-full bg-green-500/20 border border-green-500/40" />
                    <span className="ml-4 text-[11px] text-slate-400 font-semibold uppercase tracking-[0.5px]">system_terminal_v1.0.4</span>
                  </div>
                  <div className="p-4 h-[600px] overflow-y-auto space-y-1 custom-scrollbar">
                    {logs.map((log, idx) => (
                      <div key={log.id} className="flex space-x-3 py-[2px] group relative hover:bg-white/5 rounded px-2 transition-colors">
                        <span className="text-sky-400 flex-shrink-0">[{format(new Date(log.timestamp), 'HH:mm:ss')}]</span>
                        <span className={`flex-shrink-0 w-16 text-[11px] uppercase font-bold text-slate-400 ${
                          log.type === 'success' ? 'text-green-500' :
                          log.type === 'error' ? 'text-red-500' :
                          log.type === 'warning' ? 'text-yellow-500' :
                          'text-sky-400'
                        }`}>
                          {log.type === 'info' ? 'INFO' : log.type === 'success' ? 'SUCCESS' : log.type === 'error' ? 'ERROR' : log.type === 'warning' ? 'WARN' : log.type}
                        </span>
                        <span className="text-slate-500 flex-shrink-0">@acc_{log.accountId.substring(0, 4)}</span>
                        <span className={`${log.type === 'error' ? 'text-red-400' : log.type === 'success' ? 'text-slate-300' : 'text-slate-400'}`}>
                          {log.message}
                          {log.details && <span className="text-slate-500 italic ml-2">({log.details})</span>}
                        </span>
                      </div>
                    ))}
                    {logs.length === 0 && <span className="text-slate-500 italic px-2">Waiting for incoming signals...</span>}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 5px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #27272a;
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: #3f3f46;
        }
      `}</style>

      {/* Modals */}
      <AnimatePresence>
        {isAddAccountOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              onClick={() => setIsAddAccountOpen(false)}
              className="absolute inset-0 bg-slate-900/80 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }} 
              animate={{ scale: 1, opacity: 1 }} 
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative w-full max-w-md bg-slate-800 border border-white/10 rounded-2xl p-6 shadow-[0_0_40px_rgba(0,0,0,0.5)]"
            >
              <h2 className="text-[18px] font-semibold mb-6 text-slate-50">Link Telegram Account</h2>
              
              {authStep === 'phone' ? (
                <div className="space-y-4">
                  <div className="flex flex-col gap-2">
                    <label className="text-[12px] font-medium text-slate-400">Phone Number</label>
                    <input 
                      type="text" 
                      placeholder="Leave blank to use .env, or enter manually" 
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      className="w-full bg-black/20 border border-white/10 rounded-lg p-3 outline-none focus:ring-1 focus:ring-sky-400 focus:border-sky-400 text-xs text-slate-50"
                    />
                  </div>
                  <button 
                    onClick={sendCode}
                    disabled={isLoading}
                    className="w-full bg-sky-400 hover:bg-sky-500 text-slate-900 py-3 rounded-lg font-bold transition-all disabled:opacity-50 mt-2"
                  >
                    {isLoading ? 'Sending...' : 'Send Authentication Code'}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-col gap-2">
                    <label className="text-[12px] font-medium text-slate-400">Verification Code</label>
                    <input 
                      type="text" 
                      placeholder="12345" 
                      value={code}
                      onChange={e => setCode(e.target.value)}
                      className="w-full bg-black/20 border border-white/10 rounded-lg p-3 outline-none focus:ring-1 focus:ring-sky-400 focus:border-sky-400 text-center text-2xl tracking-[0.5em] text-slate-50"
                    />
                  </div>
                  <button 
                    onClick={signIn}
                    disabled={isLoading}
                    className="w-full bg-sky-400 hover:bg-sky-500 text-slate-900 py-3 rounded-lg font-bold transition-all disabled:opacity-50 mt-2"
                  >
                    {isLoading ? 'Authenticating...' : 'Sign In'}
                  </button>
                  <button onClick={() => setAuthStep('phone')} className="w-full text-xs text-slate-400 hover:text-slate-200">Back to Phone Number</button>
                </div>
              )}
            </motion.div>
          </div>
        )}

        {isCreateCampaignOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              onClick={() => setIsCreateCampaignOpen(false)}
              className="absolute inset-0 bg-slate-900/80 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }} 
              animate={{ scale: 1, opacity: 1 }} 
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative w-full max-w-2xl bg-slate-800 border border-white/10 rounded-2xl p-6 shadow-[0_0_40px_rgba(0,0,0,0.5)] overflow-y-auto max-h-[90vh]"
            >
              <h2 className="text-[18px] font-semibold mb-6 flex items-center justify-between">
                <span>Create Messaging Campaign</span>
                <span className="text-[12px] font-semibold text-sky-400 uppercase tracking-[0.5px]">Bypass Active</span>
              </h2>
              
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 flex flex-col gap-2">
                  <label className="text-[12px] font-medium text-slate-400">Account</label>
                  <select 
                    value={campSelectedAcc}
                    onChange={e => setCampSelectedAcc(e.target.value)}
                    className="w-full bg-black/20 border border-white/10 rounded-lg p-3 outline-none text-[13px] text-slate-50 focus:border-sky-400 focus:ring-1 focus:ring-sky-400"
                  >
                    {accounts.map(acc => <option key={acc.id} value={acc.id}>{acc.name} ({acc.phoneNumber})</option>)}
                    {accounts.length === 0 && <option>No accounts connected</option>}
                  </select>
                </div>
                <div className="col-span-2 flex flex-col gap-2">
                  <label className="text-[12px] font-medium text-slate-400">Message Content</label>
                  <textarea 
                    rows={4}
                    value={campText}
                    onChange={e => setCampText(e.target.value)}
                    className="w-full bg-black/20 border border-white/10 rounded-lg p-3 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400 text-[14px] text-slate-50 resize-none h-[120px]"
                    placeholder="Type your message here... use {rand} for dynamic words"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-[12px] font-medium text-slate-400">Prefix (Anti-Duplication)</label>
                  <input 
                    type="text" 
                    value={campPrefix}
                    onChange={e => setCampPrefix(e.target.value)}
                    className="w-full bg-black/20 border border-white/10 rounded-lg p-3 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400 text-[13px]"
                    placeholder="e.g. [SYSTEM AD]"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-[12px] font-medium text-slate-400">Suffix (Anti-Duplication)</label>
                  <input 
                    type="text" 
                    value={campSuffix}
                    onChange={e => setCampSuffix(e.target.value)}
                    className="w-full bg-black/20 border border-white/10 rounded-lg p-3 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400 text-[13px]"
                    placeholder="e.g. Sent via TelePulse"
                  />
                </div>
                <div className="col-span-2 bg-sky-400/5 border border-dashed border-sky-400 rounded-xl p-4 mt-2">
                  <label className="text-[12px] font-medium text-sky-400 mb-3 block">Smart Scheduler (Human Simulation)</label>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-2">
                      <label className="text-[11px] font-medium text-slate-400">Interval (Minutes)</label>
                      <input 
                        type="number" 
                        value={campInterval}
                        onChange={e => setCampInterval(Number(e.target.value))}
                        className="w-full bg-black/20 border border-white/10 rounded-lg p-2.5 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400 text-[13px]"
                      />
                    </div>
                    <div className="flex flex-col gap-2">
                      <label className="text-[11px] font-medium text-slate-400">Random Offset (Jitter)</label>
                      <input 
                        type="text" 
                        disabled
                        value="± 30 mins"
                        className="w-full bg-black/20 border border-white/10 rounded-lg p-2.5 outline-none opacity-50 cursor-not-allowed text-[13px]"
                      />
                    </div>
                  </div>
                  <div className="mt-3 flex justify-between text-[11px] text-slate-400">
                    <span>Interval: Daily limit controlled</span>
                    <span>Jitter active for organic posting</span>
                  </div>
                </div>
              </div>
              <div className="mt-6 flex space-x-3">
                 <button 
                  onClick={createCampaign}
                  className="flex-1 bg-sky-400 hover:bg-sky-500 text-slate-900 py-3 rounded-lg font-bold transition-all shadow-[0_4px_14px_0_rgba(56,189,248,0.39)]"
                >
                  Start Campaign
                </button>
                <button onClick={() => setIsCreateCampaignOpen(false)} className="flex-1 bg-slate-700/50 hover:bg-slate-700 py-3 rounded-lg font-bold transition-all border border-white/10 text-slate-300">Cancel</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}


