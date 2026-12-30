import type { ActivityResponse } from '@mell/contracts';

export interface ActivityRow {
  readonly time: string;
  readonly type: string;
  readonly detail: string;
  readonly decision: string;
  readonly tone: 'ok' | 'warn' | 'blocked' | 'plain';
}

const str = (v: unknown): string =>
  typeof v === 'string' || typeof v === 'number' ? String(v) : '';

/** Builds the PLAN 16.5 columns from a content-free row; ids are shortened, never expanded. */
export function describeActivity(r: ActivityResponse, locale?: string): ActivityRow {
  const p = r.payload;
  const time = new Date(r.createdAt).toLocaleTimeString(locale);
  const short = (v: unknown) => str(v).slice(0, 8);
  switch (r.eventType) {
    case 'tool.call': {
      const outcome = str(p['outcome']);
      const decision = `${str(p['decision'])} · ${outcome}`;
      const tone = outcome === 'ok' ? 'ok' : outcome === 'denied' ? 'blocked' : 'warn';
      return {
        time,
        type: r.eventType,
        detail: `${str(p['tool'])} (${str(p['class'])})${p['tainted'] === true ? ' · tainted' : ''}`,
        decision,
        tone,
      };
    }
    case 'tool.definition':
      return {
        time,
        type: r.eventType,
        detail: `${str(p['tool'])} · ${str(p['hash'])}`,
        decision: str(p['status']),
        tone: p['status'] === 'disabled' ? 'blocked' : p['status'] === 'active' ? 'ok' : 'warn',
      };
    case 'approval.decided':
      return {
        time,
        type: r.eventType,
        detail: `approval ${short(p['approvalId'])} · ${str(p['decideMs'])} ms`,
        decision: str(p['decision']),
        tone: p['decision'] === 'approve' ? 'ok' : 'plain',
      };
    case 'approval.binding_mismatch':
      return {
        time,
        type: r.eventType,
        detail: `approval ${short(p['approvalId'])} · ${Array.isArray(p['fields']) ? p['fields'].join(', ') : ''}`,
        decision: 'aborted',
        tone: 'blocked',
      };
    default:
      return {
        time,
        type: r.eventType,
        detail: Object.entries(p)
          .map(([k, v]) => `${k}=${k.endsWith('Id') ? short(v) : str(v)}`)
          .join(' · '),
        decision: '',
        tone: 'plain',
      };
  }
}
