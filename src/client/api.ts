import type {
  ErrorResponse,
  FieldResponse,
  LaunchResponse,
  ResultResponse,
} from '../shared/api';
import type { Vec } from '../shared/physics';

export async function fetchField(): Promise<FieldResponse> {
  const res = await fetch('/api/field');
  const data: FieldResponse | ErrorResponse = await res.json();
  if (data.type === 'error') throw new Error(data.message);
  return data;
}

export async function postLaunch(v: Vec): Promise<LaunchResponse> {
  const res = await fetch('/api/launch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vx: v.x, vy: v.y }),
  });
  const data: LaunchResponse | ErrorResponse = await res.json();
  if (data.type === 'error') throw new Error(data.message);
  return data;
}

export async function fetchResult(): Promise<ResultResponse> {
  const res = await fetch('/api/results');
  const data: ResultResponse | ErrorResponse = await res.json();
  if (data.type === 'error') throw new Error(data.message);
  return data;
}

export async function markInboxSeen(): Promise<void> {
  await fetch('/api/inbox/seen', { method: 'POST' });
}
