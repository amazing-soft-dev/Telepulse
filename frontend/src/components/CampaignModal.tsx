import { CampaignDraft } from '../lib/campaigns';
import { TelegramAccount, TelegramGroup } from '../types';
import { LabeledField, Modal, PrimaryButton } from './ui';

export function CampaignModal({
  open,
  mode,
  draft,
  effectiveAccountId,
  accounts,
  availableGroups,
  groupLoadError,
  onClose,
  onSave,
  onDraftChange,
  onToggleGroup,
  onAddVariant,
  onRemoveVariant,
  onUpdateVariant,
}: {
  open: boolean;
  mode: 'create' | 'edit' | null;
  draft: CampaignDraft;
  effectiveAccountId: string;
  accounts: TelegramAccount[];
  availableGroups: TelegramGroup[];
  groupLoadError: string;
  onClose: () => void;
  onSave: () => void;
  onDraftChange: (patch: Partial<CampaignDraft>) => void;
  onToggleGroup: (groupId: string) => void;
  onAddVariant: () => void;
  onRemoveVariant: (index: number) => void;
  onUpdateVariant: (index: number, value: string) => void;
}) {
  if (!open) return null;

  return (
    <Modal
      title={mode === 'edit' ? 'Edit Campaign' : 'Create Messaging Campaign'}
      badge="Humanized"
      onClose={onClose}
      wide
    >
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2">
          <LabeledField label="Telegram Account">
            <select
              value={effectiveAccountId}
              onChange={event => onDraftChange({ accountId: event.target.value, groupIds: [] })}
              className="w-full rounded-lg border border-white/10 bg-black/20 p-3 text-[13px] text-slate-50 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400"
            >
              {accounts.map(account => <option key={account.id} value={account.id}>{account.name} ({account.phoneNumber})</option>)}
              {accounts.length === 0 && <option value="">No accounts connected</option>}
            </select>
          </LabeledField>
        </div>
        <div className="col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <label className="text-[12px] font-medium text-slate-400">Destination Groups</label>
            <span className="text-[11px] text-slate-500">{draft.groupIds.length} selected</span>
          </div>
          <div className="max-h-56 space-y-2 overflow-y-auto rounded-xl border border-white/10 bg-black/20 p-2">
            {groupLoadError && <p className="px-3 py-2 text-[12px] text-red-400">{groupLoadError}</p>}
            {!groupLoadError && availableGroups.length === 0 && <p className="px-3 py-2 text-[12px] text-slate-500">{effectiveAccountId ? 'No groups available for this account yet.' : 'Select an account to load groups.'}</p>}
            {availableGroups.map(group => (
              <label key={group.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-transparent px-3 py-2 hover:border-white/10 hover:bg-white/5">
                <input type="checkbox" checked={draft.groupIds.includes(group.id)} onChange={() => onToggleGroup(group.id)} className="mt-0.5 h-4 w-4 rounded border-white/10 bg-slate-900 text-sky-400 focus:ring-sky-400" />
                <span className="flex-1">
                  <span className="block text-[13px] text-slate-100">{group.title}</span>
                  <span className="block font-mono text-[11px] text-slate-500">{group.id}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
        <div className="col-span-2 rounded-2xl border border-white/10 bg-black/20 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Message Variants</h3>
              <p className="text-[12px] text-slate-500">The backend rotates variants randomly to reduce duplicate-looking posts.</p>
            </div>
            <button onClick={onAddVariant} className="rounded-lg border border-sky-400/30 bg-sky-400/10 px-3 py-2 text-[12px] font-semibold text-sky-300 transition-colors hover:bg-sky-400/20">Add Variant</button>
          </div>
          <div className="space-y-3">
            {draft.messageVariants.map((variant, index) => (
              <div key={index} className="rounded-xl border border-white/10 bg-slate-900/60 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.5px] text-slate-400">Variant {index + 1}</span>
                  <button onClick={() => onRemoveVariant(index)} className="text-[11px] font-semibold uppercase tracking-[0.5px] text-slate-500 transition-colors hover:text-slate-200">Remove</button>
                </div>
                <textarea
                  rows={3}
                  value={variant}
                  onChange={event => onUpdateVariant(index, event.target.value)}
                  placeholder="Write the message text for this variant..."
                  className="w-full resize-none rounded-lg border border-white/10 bg-black/20 p-3 text-[13px] text-slate-50 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400"
                />
              </div>
            ))}
          </div>
        </div>
        <LabeledField label="Prefix">
          <input value={draft.prefix} onChange={event => onDraftChange({ prefix: event.target.value })} placeholder="Optional text added before every variant" className="w-full rounded-lg border border-white/10 bg-black/20 p-3 text-[13px] outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
        </LabeledField>
        <LabeledField label="Suffix">
          <input value={draft.suffix} onChange={event => onDraftChange({ suffix: event.target.value })} placeholder="Optional text added after every variant" className="w-full rounded-lg border border-white/10 bg-black/20 p-3 text-[13px] outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
        </LabeledField>
        <div className="col-span-2 rounded-xl border border-dashed border-sky-400/40 bg-sky-400/5 p-4">
          <label className="mb-3 block text-[12px] font-medium text-sky-400">Humanized Scheduler</label>
          <div className="grid grid-cols-2 gap-4">
            <LabeledField label="First Run">
              <input type="datetime-local" value={draft.scheduledTimeLocal} onChange={event => onDraftChange({ scheduledTimeLocal: event.target.value })} className="w-full rounded-lg border border-white/10 bg-black/20 p-2.5 text-[13px] outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
            </LabeledField>
            <LabeledField label="Repeat Every (Minutes)">
              <input type="number" min={0} value={draft.intervalMinutes} onChange={event => onDraftChange({ intervalMinutes: Number(event.target.value) })} className="w-full rounded-lg border border-white/10 bg-black/20 p-2.5 text-[13px] outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
            </LabeledField>
            <LabeledField label="Random Offset (+/- Minutes)">
              <input type="number" min={0} value={draft.jitterMinutes} onChange={event => onDraftChange({ jitterMinutes: Number(event.target.value) })} className="w-full rounded-lg border border-white/10 bg-black/20 p-2.5 text-[13px] outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
            </LabeledField>
            <LabeledField label="Duration Window (Minutes)">
              <input type="number" min={0} value={draft.durationMinutes} onChange={event => onDraftChange({ durationMinutes: Number(event.target.value) })} className="w-full rounded-lg border border-white/10 bg-black/20 p-2.5 text-[13px] outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
            </LabeledField>
          </div>
          <p className="mt-3 text-[12px] text-slate-400">Campaigns post with shuffled group order and randomized pauses between sends. Set duration to `0` for a one-time or open-ended run depending on interval.</p>
        </div>
      </div>
      <div className="mt-6 flex gap-3">
        <PrimaryButton onClick={onSave}>{mode === 'edit' ? 'Save Changes' : 'Start Campaign'}</PrimaryButton>
        <button onClick={onClose} className="flex-1 rounded-lg border border-white/10 bg-slate-700/50 py-3 font-bold text-slate-300 transition-all hover:bg-slate-700">Cancel</button>
      </div>
    </Modal>
  );
}
