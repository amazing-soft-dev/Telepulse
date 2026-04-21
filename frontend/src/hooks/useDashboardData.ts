import { startTransition, useEffect, useEffectEvent, useState } from 'react';
import { io } from 'socket.io-client';
import { ActivityLog, ScheduledMessage, TelegramAccount } from '../types';
import { apiBaseUrl, fetchJson } from '../lib/api';

export function useDashboardData() {
  const [accounts, setAccounts] = useState<TelegramAccount[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [messages, setMessages] = useState<ScheduledMessage[]>([]);

  const applyLogUpdate = useEffectEvent((log: ActivityLog) => {
    startTransition(() => {
      setLogs(current => [log, ...current].slice(0, 500));
    });
  });

  const applyMessageUpdate = useEffectEvent((updated: ScheduledMessage) => {
    startTransition(() => {
      setMessages(current => current.some(message => message.id === updated.id)
        ? current.map(message => message.id === updated.id ? updated : message)
        : [...current, updated]);
    });
  });

  const loadInitialData = useEffectEvent(async () => {
    try {
      const [initialAccounts, initialLogs, initialMessages] = await Promise.all([
        fetchJson<TelegramAccount[]>('/api/accounts'),
        fetchJson<ActivityLog[]>('/api/logs'),
        fetchJson<ScheduledMessage[]>('/api/messages'),
      ]);

      startTransition(() => {
        setAccounts(initialAccounts);
        setLogs(initialLogs);
        setMessages(initialMessages);
      });
    } catch (error) {
      console.error('Failed to load initial dashboard data', error);
    }
  });

  useEffect(() => {
    const socket = io(apiBaseUrl || undefined, apiBaseUrl ? { path: '/socket.io' } : undefined);
    socket.on('new_log', applyLogUpdate);
    socket.on('message_updated', applyMessageUpdate);

    void loadInitialData();
    return () => {
      socket.disconnect();
    };
  }, []);

  return {
    accounts,
    logs,
    messages,
    setAccounts,
    setLogs,
    setMessages,
  };
}
