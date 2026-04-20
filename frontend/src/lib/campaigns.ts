import { ScheduledMessage } from '../types';

export type CampaignDraft = {
  id?: string;
  accountId: string;
  groupIds: string[];
  messageVariants: string[];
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
    messageVariants: [''],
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
    messageVariants: message.messageVariants.length > 0 ? message.messageVariants : [message.text || ''],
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
  const variants = draft.messageVariants.map(variant => variant.trim()).filter(Boolean);

  return {
    accountId,
    groupIds: draft.groupIds,
    messageVariants: variants,
    text: variants[0],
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
