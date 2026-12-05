import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createEndpointArbiter,
  ENDPOINT_PRIORITY,
  type EndpointRequest,
} from './voiceEndpoint';

describe('endpoint arbiter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('fires one request with its utterance id', () => {
    const fired: EndpointRequest[] = [];
    const arbiter = createEndpointArbiter({ onFire: (request) => fired.push(request) });
    arbiter.request({
      utteranceId: 7,
      reason: 'vad-end',
      delayMs: 600,
      priority: ENDPOINT_PRIORITY['vad-end'],
    });
    vi.advanceTimersByTime(599);
    expect(fired).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(fired).toEqual([
      {
        utteranceId: 7,
        reason: 'vad-end',
        delayMs: 600,
        priority: ENDPOINT_PRIORITY['vad-end'],
      },
    ]);
    expect(arbiter.current()).toBeNull();
  });

  it('lets a higher-priority endpoint replace a lower one', () => {
    const fired: EndpointRequest[] = [];
    const arbiter = createEndpointArbiter({ onFire: (request) => fired.push(request) });
    arbiter.request({
      utteranceId: 3,
      reason: 'seed-watchdog',
      delayMs: 1200,
      priority: ENDPOINT_PRIORITY['seed-watchdog'],
    });
    arbiter.request({
      utteranceId: 3,
      reason: 'vad-end',
      delayMs: 600,
      priority: ENDPOINT_PRIORITY['vad-end'],
    });
    vi.advanceTimersByTime(1200);
    expect(fired).toHaveLength(1);
    expect(fired[0].reason).toBe('vad-end');
  });

  it('does not let a lower-priority request replace a higher one', () => {
    const fired: EndpointRequest[] = [];
    const arbiter = createEndpointArbiter({ onFire: (request) => fired.push(request) });
    arbiter.request({
      utteranceId: 3,
      reason: 'vad-end',
      delayMs: 600,
      priority: ENDPOINT_PRIORITY['vad-end'],
    });
    arbiter.request({
      utteranceId: 3,
      reason: 'seed-watchdog',
      delayMs: 100,
      priority: ENDPOINT_PRIORITY['seed-watchdog'],
    });
    vi.advanceTimersByTime(600);
    expect(fired[0].reason).toBe('vad-end');
  });

  it('cancels only a matching utterance', () => {
    const fired: EndpointRequest[] = [];
    const arbiter = createEndpointArbiter({ onFire: (request) => fired.push(request) });
    arbiter.request({
      utteranceId: 5,
      reason: 'onend',
      delayMs: 600,
      priority: ENDPOINT_PRIORITY.onend,
    });
    arbiter.cancel(4);
    vi.advanceTimersByTime(600);
    expect(fired).toHaveLength(1);
    arbiter.request({
      utteranceId: 6,
      reason: 'onend',
      delayMs: 600,
      priority: ENDPOINT_PRIORITY.onend,
    });
    arbiter.cancel(6);
    vi.advanceTimersByTime(600);
    expect(fired).toHaveLength(1);
  });
});
