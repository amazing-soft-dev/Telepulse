export interface TelegramAccount {
  id: string;
  phoneNumber: string;
  name: string;
  session: string;
}

export interface TelegramGroup {
  id: string;
  title: string;
  username?: string;
}

export interface ScheduledMessage {
  id: string;
  accountId: string;
  groupIds: string[];
  templateId?: string;
  text?: string;
  messageVariants: string[];
  prefix: string;
  suffix: string;
  scheduledTime: string; // ISO string
  intervalMinutes: number;
  jitterMinutes: number;
  durationMinutes: number;
  endTime?: string | null;
  status: 'pending' | 'running' | 'completed' | 'failed';
  lastRun?: string;
  updatedAt?: string;
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  type: 'info' | 'success' | 'warning' | 'error';
  accountId: string;
  message: string;
  details?: string;
}

export interface MessageTemplate {
  id: string;
  name: string;
  content: string;
}
