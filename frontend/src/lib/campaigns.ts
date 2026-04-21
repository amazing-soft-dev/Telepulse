import { ScheduledMessage } from '../types';

export type CampaignDraft = {
  id?: string;
  accountId: string;
  groupIds: string[];
  templateId?: string;
  text: string;
  prefix: string;
  suffix: string;
  scheduledTimeLocal: string;
  intervalMinutes: number;
  jitterMinutes: number;
  durationMinutes: number;
};

export function toDateTimeLocalValue(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const pad = (part: number) => String(part).padStart(2, '0');

  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join('-') + `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function createDefaultDraft(accountId = ''): CampaignDraft {
  return {
    accountId,
    groupIds: [],
    templateId: '',
    text: '',
    prefix: '',
    suffix: '',
    scheduledTimeLocal: toDateTimeLocalValue(new Date(Date.now() + 10 * 60 * 1000)),
    intervalMinutes: 90,
    jitterMinutes: 30,
    durationMinutes: 240,
  };
}

export function draftFromMessage(message: ScheduledMessage): CampaignDraft {
  return {
    id: message.id,
    accountId: message.accountId,
    groupIds: message.groupIds,
    templateId: message.templateId,
    text: message.text || message.messageVariants[0] || '',
    prefix: message.prefix,
    suffix: message.suffix,
    scheduledTimeLocal: toDateTimeLocalValue(message.scheduledTime),
    intervalMinutes: message.intervalMinutes,
    jitterMinutes: message.jitterMinutes,
    durationMinutes: message.durationMinutes,
  };
}

export function formatDuration(minutes: number): string {
  if (minutes <= 0) return 'one-time';
  if (minutes % 60 === 0) return `${minutes / 60}h`;
  return `${minutes}m`;
}

export function buildCampaignPayload(draft: CampaignDraft, accountId: string) {
  const text = draft.text.trim();

  return {
    accountId,
    groupIds: draft.groupIds,
    templateId: draft.templateId || undefined,
    messageVariants: text ? [text] : [],
    text,
    prefix: draft.prefix,
    suffix: draft.suffix,
    scheduledTime: draft.scheduledTimeLocal
      ? new Date(draft.scheduledTimeLocal).toISOString()
      : new Date().toISOString(),
    intervalMinutes: draft.intervalMinutes,
    jitterMinutes: draft.jitterMinutes,
    durationMinutes: draft.durationMinutes,
  };
}
