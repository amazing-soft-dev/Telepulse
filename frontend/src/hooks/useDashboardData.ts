import { startTransition, useEffect, useEffectEvent, useState } from 'react';
import { io } from 'socket.io-client';
import { ActivityLog, ScheduledMessage, TelegramAccount } from '../types';
import { fetchJson } from '../lib/api';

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
  });

  useEffect(() => {
    const socket = io();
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
