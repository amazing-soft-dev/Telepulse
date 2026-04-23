import { CampaignDraft } from '../lib/campaigns';
import { MessageTemplate, TelegramAccount, TelegramGroup } from '../types';
import { LabeledField, Modal, PrimaryButton } from './ui';

export function CampaignModal({
  open,
  mode,
  draft,
  effectiveAccountId,
  accounts,
  availableGroups,
  messageTemplates,
  templateName,
  groupLoadError,
  isLoadingGroups,
  onClose,
  onSave,
  onDraftChange,
  onToggleGroup,
  onTemplateChange,
  onTemplateNameChange,
  onSaveTemplate,
}: {
  open: boolean;
  mode: 'create' | 'edit' | null;
  draft: CampaignDraft;
  effectiveAccountId: string;
  accounts: TelegramAccount[];
  availableGroups: TelegramGroup[];
  messageTemplates: MessageTemplate[];
  templateName: string;
  groupLoadError: string;
  isLoadingGroups: boolean;
  onClose: () => void;
  onSave: () => void;
  onDraftChange: (patch: Partial<CampaignDraft>) => void;
  onToggleGroup: (groupId: string) => void;
  onTemplateChange: (templateId: string) => void;
  onTemplateNameChange: (value: string) => void;
  onSaveTemplate: () => void;
}) {
  if (!open) return null;

  return (
    <Modal
      title={mode === 'edit' ? 'Edit Campaign' : 'Create Messaging Campaign'}
      badge="Templates"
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
              {accounts.map(account => (
                <option key={account.id} value={account.id} disabled={!account.isConnected}>
                  {account.name} ({account.phoneNumber}){account.isConnected ? '' : ' - not connected'}
                </option>
              ))}
              {accounts.length === 0 && <option value="">No accounts connected</option>}
            </select>
          </LabeledField>
          {effectiveAccountId && !accounts.find(account => account.id === effectiveAccountId)?.isConnected && (
            <p className="mt-2 text-[12px] text-amber-300">This account is configured, but it is not connected to Telegram yet, so groups cannot be loaded.</p>
          )}
        </div>

        <div className="col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <label className="text-[12px] font-medium text-slate-400">Postable Groups</label>
            <span className="text-[11px] text-slate-500">
              {isLoadingGroups ? 'Loading...' : `${draft.groupIds.length} selected`}
            </span>
          </div>
          <div className="max-h-56 space-y-2 overflow-y-auto rounded-xl border border-white/10 bg-black/20 p-2">
            {isLoadingGroups && <p className="px-3 py-2 text-[12px] text-sky-300">Loading groups for this account...</p>}
            {groupLoadError && <p className="px-3 py-2 text-[12px] text-red-400">{groupLoadError}</p>}
            {!isLoadingGroups && !groupLoadError && availableGroups.length === 0 && <p className="px-3 py-2 text-[12px] text-slate-500">{effectiveAccountId ? 'No postable groups available for this account yet.' : 'Select an account to load groups.'}</p>}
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
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-slate-100">Message Content</h3>
            <p className="text-[12px] text-slate-500">Type a message directly or choose a saved message from the database.</p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <LabeledField label="Saved Messages">
              <select
                value={draft.templateId || ''}
                onChange={event => onTemplateChange(event.target.value)}
                className="w-full rounded-lg border border-white/10 bg-slate-900/60 p-3 text-[13px] text-slate-50 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400"
              >
                <option value="">Write a new message</option>
                {messageTemplates.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}
              </select>
            </LabeledField>
            <LabeledField label="Save Current Message As">
              <div className="flex gap-2">
                <input
                  value={templateName}
                  onChange={event => onTemplateNameChange(event.target.value)}
                  placeholder="Template name"
                  className="w-full rounded-lg border border-white/10 bg-slate-900/60 p-3 text-[13px] text-slate-50 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400"
                />
                <button onClick={onSaveTemplate} className="rounded-lg border border-sky-400/30 bg-sky-400/10 px-3 py-2 text-[12px] font-semibold text-sky-300 transition-colors hover:bg-sky-400/20">Save</button>
              </div>
            </LabeledField>
          </div>

          <LabeledField label="Message Text">
            <textarea
              rows={6}
              value={draft.text}
              onChange={event => onDraftChange({ text: event.target.value, templateId: '' })}
              placeholder="Type the message that should be posted..."
              className="mt-3 w-full resize-none rounded-lg border border-white/10 bg-slate-900/60 p-3 text-[13px] text-slate-50 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400"
            />
            <p className="mt-3 text-[11px] text-slate-500">Ollama automatically rewrites the message right before each Telegram post.</p>
          </LabeledField>
        </div>

        <LabeledField label="Optional Header">
          <input value={draft.prefix} onChange={event => onDraftChange({ prefix: event.target.value })} placeholder="Text placed before the message body" className="w-full rounded-lg border border-white/10 bg-black/20 p-3 text-[13px] outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
        </LabeledField>
        <LabeledField label="Optional Footer">
          <input value={draft.suffix} onChange={event => onDraftChange({ suffix: event.target.value })} placeholder="Text placed after the message body" className="w-full rounded-lg border border-white/10 bg-black/20 p-3 text-[13px] outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
        </LabeledField>

        <div className="col-span-2 rounded-xl border border-dashed border-sky-400/40 bg-sky-400/5 p-4">
          <label className="mb-3 block text-[12px] font-medium text-sky-400">Scheduler</label>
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
        </div>
      </div>
      <div className="mt-6 flex gap-3">
        <PrimaryButton onClick={onSave}>{mode === 'edit' ? 'Save Changes' : 'Schedule Message'}</PrimaryButton>
        <button onClick={onClose} className="flex-1 rounded-lg border border-white/10 bg-slate-700/50 py-3 font-bold text-slate-300 transition-all hover:bg-slate-700">Cancel</button>
      </div>
    </Modal>
  );
}
