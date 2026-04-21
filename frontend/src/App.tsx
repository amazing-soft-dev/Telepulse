import React, { startTransition, useDeferredValue, useEffect, useEffectEvent, useState } from 'react';
import { Search, Send, ShieldCheck, Users, MessageSquare, History } from 'lucide-react';
import { fetchJson } from './lib/api';
import { buildCampaignPayload, CampaignDraft, createDefaultDraft, draftFromMessage } from './lib/campaigns';
import { SidebarItem } from './components/ui';
import { AuthModal } from './components/AuthModal';
import { CampaignModal } from './components/CampaignModal';
import { FilteredPanels } from './components/panels';
import { useDashboardData } from './hooks/useDashboardData';
import { MessageTemplate, ScheduledMessage, TelegramAccount, TelegramGroup } from './types';

type Tab = 'accounts' | 'scheduler' | 'logs';
type CampaignModalMode = 'create' | 'edit' | null;

function matchesAccount(account: TelegramAccount, query: string) {
  if (!query) return true;
  const target = `${account.name} ${account.phoneNumber}`.toLowerCase();
  return target.includes(query);
}

function matchesMessage(message: ScheduledMessage, query: string, accounts: TelegramAccount[]) {
  if (!query) return true;
  const accountName = accounts.find(account => account.id === message.accountId)?.name ?? '';
  const target = `${message.text ?? ''} ${message.prefix} ${message.suffix} ${accountName}`.toLowerCase();
  return target.includes(query);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('scheduler');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery.trim().toLowerCase());
  const { accounts, logs, messages, setAccounts, setLogs, setMessages } = useDashboardData();

  const [isAddAccountOpen, setIsAddAccountOpen] = useState(false);
  const [campaignModalMode, setCampaignModalMode] = useState<CampaignModalMode>(null);
  const [campaignDraft, setCampaignDraft] = useState<CampaignDraft>(() => createDefaultDraft());
  const [authStep, setAuthStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [tempId, setTempId] = useState('');
  const [phoneCodeHash, setPhoneCodeHash] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [availableGroups, setAvailableGroups] = useState<TelegramGroup[]>([]);
  const [groupLoadError, setGroupLoadError] = useState('');
  const [groupCache, setGroupCache] = useState<Record<string, TelegramGroup[]>>({});
  const [isLoadingGroups, setIsLoadingGroups] = useState(false);
  const [messageTemplates, setMessageTemplates] = useState<MessageTemplate[]>([]);
  const [templateName, setTemplateName] = useState('');

  const isCampaignModalOpen = campaignModalMode !== null;
  const connectedAccounts = accounts.filter(account => account.isConnected);
  const effectiveCampaignAccountId = campaignDraft.accountId || connectedAccounts[0]?.id || '';

  const filteredAccounts = accounts.filter(account => matchesAccount(account, deferredSearchQuery));
  const filteredMessages = messages.filter(message => matchesMessage(message, deferredSearchQuery, accounts));
  const filteredLogs = logs.filter(log => {
    if (!deferredSearchQuery) return true;
    const target = `${log.accountId} ${log.message} ${log.details ?? ''}`.toLowerCase();
    return target.includes(deferredSearchQuery);
  });

  const updateCampaignDraft = (patch: Partial<CampaignDraft>) => {
    setCampaignDraft(current => ({ ...current, ...patch }));
  };

  const resetAuthFlow = () => {
    setAuthStep('phone');
    setPhone('');
    setCode('');
    setTempId('');
    setPhoneCodeHash('');
  };

  const closeCampaignModal = () => {
    setCampaignModalMode(null);
    setAvailableGroups([]);
    setGroupLoadError('');
    setTemplateName('');
  };

  const openCreateCampaign = () => {
    setCampaignDraft(createDefaultDraft(connectedAccounts[0]?.id || ''));
    setCampaignModalMode('create');
  };

  const openEditCampaign = (message: ScheduledMessage) => {
    setCampaignDraft(draftFromMessage(message));
    setCampaignModalMode('edit');
  };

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

      startTransition(() => {
        setAccounts(prev => [...prev.filter(item => item.id !== account.id), account]);
        setGroupCache(current => {
          const next = { ...current };
          delete next[account.id];
          return next;
        });
      });
      setIsAddAccountOpen(false);
      resetAuthFlow();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error signing in');
    }
    setIsLoading(false);
  };

  const saveCampaign = async () => {
    if (!effectiveCampaignAccountId) {
      alert('Connect an account before creating a campaign.');
      return;
    }

    if (!campaignDraft.text.trim()) {
      alert('Enter a message or choose a saved message.');
      return;
    }

    if (campaignDraft.groupIds.length === 0) {
      alert('Select at least one destination group.');
      return;
    }

    const payload = buildCampaignPayload(campaignDraft, effectiveCampaignAccountId);

    try {
      const message = campaignModalMode === 'edit' && campaignDraft.id
        ? await fetchJson<ScheduledMessage>(`/api/messages/${campaignDraft.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        : await fetchJson<ScheduledMessage>('/api/messages/schedule', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

      startTransition(() => {
        setMessages(prev => prev.some(item => item.id === message.id) ? prev.map(item => item.id === message.id ? message : item) : [...prev, message]);
      });
      closeCampaignModal();
      setActiveTab('scheduler');
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error saving campaign');
    }
  };

  const loadTemplates = useEffectEvent(async () => {
    try {
      const templates = await fetchJson<MessageTemplate[]>('/api/message-templates');
      startTransition(() => {
        setMessageTemplates(templates);
      });
    } catch (e) {
      console.error(e);
    }
  });

  const loadGroups = useEffectEvent(async (accountId: string) => {
    const cachedGroups = groupCache[accountId];
    if (cachedGroups) {
      startTransition(() => {
        setAvailableGroups(cachedGroups);
        setGroupLoadError('');
        setCampaignDraft(current => ({
          ...current,
          groupIds: current.groupIds.filter(groupId => cachedGroups.some(group => group.id === groupId)),
        }));
      });
      return;
    }

    setIsLoadingGroups(true);
    try {
      setGroupLoadError('');
      const groups = await fetchJson<TelegramGroup[]>(`/api/accounts/${accountId}/groups`);
      startTransition(() => {
        setGroupCache(current => ({ ...current, [accountId]: groups }));
        setAvailableGroups(groups);
        setCampaignDraft(current => ({
          ...current,
          groupIds: current.groupIds.filter(groupId => groups.some(group => group.id === groupId)),
        }));
      });
    } catch (e) {
      startTransition(() => {
        setAvailableGroups([]);
        setCampaignDraft(current => ({ ...current, groupIds: [] }));
      });
      setGroupLoadError(e instanceof Error ? e.message : 'Failed to load groups');
    } finally {
      setIsLoadingGroups(false);
    }
  });

  useEffect(() => {
    void loadTemplates();
  }, []);

  useEffect(() => {
    if (!isCampaignModalOpen) return;
    if (!campaignDraft.accountId && accounts.length > 0) {
      updateCampaignDraft({ accountId: connectedAccounts[0]?.id || '' });
    }
  }, [campaignDraft.accountId, connectedAccounts, isCampaignModalOpen]);

  useEffect(() => {
    if (!isCampaignModalOpen) return;
    if (!effectiveCampaignAccountId) {
      setAvailableGroups([]);
      setGroupLoadError('');
      setIsLoadingGroups(false);
      return;
    }

    void loadGroups(effectiveCampaignAccountId);
  }, [effectiveCampaignAccountId, isCampaignModalOpen]);

  const toggleGroup = (groupId: string) => {
    setCampaignDraft(current => ({
      ...current,
      groupIds: current.groupIds.includes(groupId)
        ? current.groupIds.filter(id => id !== groupId)
        : [...current.groupIds, groupId],
    }));
  };

  const saveTemplate = async () => {
    const name = templateName.trim();
    const content = campaignDraft.text.trim();
    if (!name) {
      alert('Give the saved message a name.');
      return;
    }
    if (!content) {
      alert('Write a message before saving it.');
      return;
    }

    try {
      const template = await fetchJson<MessageTemplate>('/api/message-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, content }),
      });
      startTransition(() => {
        setMessageTemplates(current => [template, ...current]);
        setCampaignDraft(current => ({ ...current, templateId: template.id, text: template.content }));
      });
      setTemplateName('');
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error saving template');
    }
  };

  const applyTemplate = (templateId: string) => {
    const template = messageTemplates.find(item => item.id === templateId);
    setCampaignDraft(current => ({
      ...current,
      templateId,
      text: template?.content ?? current.text,
    }));
  };

  return (
    <div className="flex min-h-screen bg-slate-900 font-sans text-slate-50 selection:bg-slate-700">
      <aside className="w-64 border-r border-white/10 bg-black/20 p-6 backdrop-blur-xl">
        <div className="mb-8 flex items-center gap-3 px-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-400 text-slate-900 shadow-[0_0_10px_rgba(56,189,248,0.2)]"><Send size={20} /></div>
          <div><h1 className="text-lg font-bold tracking-tight">TelePulse</h1><p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">Humanized Relay</p></div>
        </div>
        <nav className="space-y-2">
          <SidebarItem icon={MessageSquare} label="Scheduler" active={activeTab === 'scheduler'} onClick={() => setActiveTab('scheduler')} />
          <SidebarItem icon={History} label="Live Logs" active={activeTab === 'logs'} onClick={() => setActiveTab('logs')} />
          <SidebarItem icon={Users} label="Accounts" active={activeTab === 'accounts'} onClick={() => setActiveTab('accounts')} />
        </nav>
        <div className="mt-8 rounded-xl border border-green-500/20 bg-green-500/10 p-4">
          <div className="mb-2 flex items-center gap-2 text-green-500"><ShieldCheck size={14} /><span className="text-[11px] font-bold uppercase tracking-[0.5px]">Scheduler: Ready</span></div>
          <p className="text-[11px] text-green-500/80">Connected accounts, postable groups, saved messages, and scheduled posting are available.</p>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-slate-900/80 px-8 py-4 backdrop-blur-xl">
          <h2 className="text-[18px] font-semibold capitalize tracking-tight">{activeTab === 'logs' ? 'Real-time Activity' : activeTab}</h2>
          <div className="relative flex items-center">
            <Search className="absolute left-3 text-slate-500" size={14} />
            <input value={searchQuery} onChange={event => setSearchQuery(event.target.value)} type="text" placeholder="Search..." className="w-48 rounded-lg border border-white/10 bg-black/20 py-1.5 pl-9 pr-4 text-[13px] outline-none transition-all focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
          </div>
        </header>
        <div className="mx-auto max-w-7xl p-8">
          <FilteredPanels
            active={activeTab}
            accounts={filteredAccounts}
            messages={filteredMessages}
            logs={filteredLogs}
            onAddAccount={() => setIsAddAccountOpen(true)}
            onCreateCampaign={openCreateCampaign}
            onEditCampaign={openEditCampaign}
            onClearLogs={() => setLogs([])}
          />
        </div>
      </main>

      <AuthModal
        open={isAddAccountOpen}
        authStep={authStep}
        phone={phone}
        code={code}
        isLoading={isLoading}
        onClose={() => setIsAddAccountOpen(false)}
        onPhoneChange={setPhone}
        onCodeChange={setCode}
        onSendCode={sendCode}
        onSignIn={signIn}
        onBack={() => setAuthStep('phone')}
      />

      <CampaignModal
        open={isCampaignModalOpen}
        mode={campaignModalMode}
        draft={campaignDraft}
        effectiveAccountId={effectiveCampaignAccountId}
        accounts={accounts}
        availableGroups={availableGroups}
        messageTemplates={messageTemplates}
        templateName={templateName}
        groupLoadError={groupLoadError}
        isLoadingGroups={isLoadingGroups}
        onClose={closeCampaignModal}
        onSave={saveCampaign}
        onDraftChange={updateCampaignDraft}
        onToggleGroup={toggleGroup}
        onTemplateChange={applyTemplate}
        onTemplateNameChange={setTemplateName}
        onSaveTemplate={saveTemplate}
      />
    </div>
  );
}
