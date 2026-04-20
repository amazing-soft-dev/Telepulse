import React from 'react';
import { motion } from 'motion/react';
import { format } from 'date-fns';
import { ScheduledMessage, ActivityLog } from '../types';

export const Card = ({ children, className = '' }: { children: React.ReactNode; className?: string; key?: React.Key }) => (
  <div className={`rounded-2xl border border-white/10 bg-slate-800 ${className}`}>{children}</div>
);

export const SidebarItem = ({ icon: Icon, label, active, onClick }: { icon: any; label: string; active: boolean; onClick: () => void }) => (
  <button onClick={onClick} className={`flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left transition-all ${active ? 'border-sky-400 bg-sky-400/10 text-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.2)]' : 'border-transparent text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'}`}>
    <Icon size={18} />
    <span className="text-[13px] font-medium tracking-wide">{label}</span>
  </button>
);

export function Modal({ children, title, badge, onClose, wide }: { children: React.ReactNode; title: string; badge?: string; onClose: () => void; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-slate-900/80 backdrop-blur-sm" />
      <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className={`relative w-full rounded-2xl border border-white/10 bg-slate-800 p-6 shadow-[0_0_40px_rgba(0,0,0,0.5)] ${wide ? 'max-h-[90vh] max-w-3xl overflow-y-auto' : 'max-w-md'}`}>
        <h2 className="mb-6 flex items-center justify-between text-[18px] font-semibold"><span>{title}</span>{badge && <span className="text-[12px] font-semibold uppercase tracking-[0.5px] text-sky-400">{badge}</span>}</h2>
        {children}
      </motion.div>
    </div>
  );
}

export function LabeledField({ children, label }: { children: React.ReactNode; label: string }) {
  return <label className="block space-y-2 text-[12px] font-medium text-slate-400">{label}{children}</label>;
}

export function PrimaryButton({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return <button onClick={onClick} disabled={disabled} className="w-full rounded-lg bg-sky-400 py-3 font-bold text-slate-900 transition-all hover:bg-sky-500 disabled:opacity-50">{children}</button>;
}

export function StatusPill({ status }: { status: ScheduledMessage['status'] }) {
  const styles = status === 'running' ? 'border-sky-400/20 bg-sky-400/10 text-sky-400' : status === 'completed' ? 'border-green-500/20 bg-green-500/10 text-green-500' : status === 'failed' ? 'border-red-500/20 bg-red-500/10 text-red-500' : 'border-slate-500/20 bg-slate-500/10 text-slate-400';
  const dot = status === 'running' ? 'animate-pulse bg-sky-400' : status === 'completed' ? 'bg-green-500' : status === 'failed' ? 'bg-red-500' : 'bg-slate-400';
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.5px] ${styles}`}><span className={`h-1.5 w-1.5 rounded-full ${dot}`} />{status}</span>;
}

export function LogLine({ log }: { log: ActivityLog; key?: React.Key }) {
  const typeClass = log.type === 'success' ? 'text-green-500' : log.type === 'error' ? 'text-red-500' : log.type === 'warning' ? 'text-yellow-500' : 'text-sky-400';
  const messageClass = log.type === 'error' ? 'text-red-400' : log.type === 'success' ? 'text-slate-300' : log.type === 'warning' ? 'text-yellow-200' : 'text-slate-400';
  const label = log.type === 'info' ? 'INFO' : log.type === 'success' ? 'SUCCESS' : log.type === 'error' ? 'ERROR' : log.type === 'warning' ? 'WARN' : log.type;
  return <div className="flex gap-3 rounded px-2 py-[2px] transition-colors hover:bg-white/5"><span className="flex-shrink-0 text-sky-400">[{format(new Date(log.timestamp), 'HH:mm:ss')}]</span><span className={`w-16 flex-shrink-0 font-bold uppercase ${typeClass}`}>{label}</span><span className="flex-shrink-0 text-slate-500">@acc_{log.accountId.substring(0, 4)}</span><span className={messageClass}>{log.message}{log.details && <span className="ml-2 italic text-slate-500">({log.details})</span>}</span></div>;
}
