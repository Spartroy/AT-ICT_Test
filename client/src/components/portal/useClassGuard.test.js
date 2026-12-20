import { renderHook, act } from '@testing-library/react';
import useClassGuard from './useClassGuard';
import { api } from '../../lib/api';

jest.mock('../../lib/api', () => ({ api: { post: jest.fn() } }));
jest.mock('../../config/api', () => ({ API_ENDPOINTS: { LIVE: { BASE: '/api/live' } } }));

let hidden; let focused; let fsEl;

let fsRequests = 0;
beforeAll(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fsEl });
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => true });
  // plain functions: Create React App resets jest.fn() implementations between tests
  document.documentElement.requestFullscreen = () => { fsRequests += 1; fsEl = document.body; document.dispatchEvent(new Event('fullscreenchange')); return Promise.resolve(); };
  document.hasFocus = () => focused;
  window.focus = () => {};
});

beforeEach(() => {
  jest.useFakeTimers();
  hidden = false; focused = true; fsEl = document.body; fsRequests = 0;
  api.post.mockReset();
  api.post.mockImplementation(async (url) => ({ data: url.endsWith('/heartbeat') ? { ended: false, duplicate: false, fouls: 0 } : { saved: 1, fouls: 0 } }));
});
afterEach(() => { jest.useRealTimers(); });

const eventsSent = () => api.post.mock.calls.filter(([u]) => u.endsWith('/events')).flatMap(([, b]) => b.events);
const tick = async (ms) => { await act(async () => { jest.advanceTimersByTime(ms); }); };

const mount = async (props = {}) => {
  const hook = renderHook(() => useClassGuard({ sessionId: 's1', enabled: true, inRoom: true, ...props }));
  await tick(3100); // the first seconds are not judged
  return hook;
};

it('does nothing while the student stays on the class screen', async () => {
  const { result } = await mount();
  await tick(5000);
  expect(result.current.blocked).toBeNull();
  expect(eventsSent()).toHaveLength(0);
});

it('a hidden tab is a foul, covers the class, and logs how long they were away', async () => {
  const { result } = await mount();
  hidden = true;
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(result.current.blocked).toEqual({ cause: 'tab_hidden' });
  expect(result.current.fouls).toBe(1);
  await tick(500);
  expect(eventsSent().map(e => e.type)).toEqual(['tab_hidden']);

  await tick(4000);
  hidden = false;
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(result.current.blocked).toBeNull();
  await tick(500);
  const back = eventsSent().find(e => e.type === 'returned');
  expect(back.detail).toBe('tab_hidden');
  expect(back.durationMs).toBeGreaterThanOrEqual(4000);
  expect(result.current.fouls).toBe(1); // coming back is not a second foul
});

it('leaving full screen stays covered until they click to return', async () => {
  const { result } = await mount();
  fsEl = null;
  await act(async () => { document.dispatchEvent(new Event('fullscreenchange')); });
  expect(result.current.blocked).toEqual({ cause: 'fullscreen_exit' });
  await tick(3000);
  expect(result.current.blocked).not.toBeNull();
  await act(async () => { await result.current.returnToClass(); });
  expect(fsRequests).toBe(1);
  expect(result.current.blocked).toBeNull();
});

it('ignores a brief loss of focus (clicking into the video) but counts a lasting one', async () => {
  const { result } = await mount();
  focused = false;
  await tick(800);
  focused = true;
  await tick(3000);
  expect(result.current.blocked).toBeNull();
  expect(result.current.fouls).toBe(0);

  focused = false;
  await tick(2600);
  expect(result.current.blocked).toEqual({ cause: 'window_blur' });
  expect(result.current.fouls).toBe(1);
});

it('one stretch away is one foul even if several things change at once', async () => {
  const { result } = await mount();
  hidden = true; focused = false; fsEl = null;
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); document.dispatchEvent(new Event('fullscreenchange')); });
  await tick(3000);
  expect(result.current.fouls).toBe(1);
});

it('is not judged during the first seconds in the room', async () => {
  const { result } = renderHook(() => useClassGuard({ sessionId: 's1', enabled: true, inRoom: false }));
  fsEl = null;
  await act(async () => { document.dispatchEvent(new Event('fullscreenchange')); });
  expect(result.current.blocked).toBeNull();
});

it('a second tab is refused, then let in once the first has gone', async () => {
  api.post.mockImplementation(async (url) => ({ data: url.endsWith('/heartbeat') ? { ended: false, duplicate: true, fouls: 1 } : { saved: 0, fouls: 1 } }));
  const { result } = await mount();
  expect(result.current.gate).toBe('duplicate');
  api.post.mockImplementation(async () => ({ data: { ended: false, duplicate: false, fouls: 1 } }));
  await tick(9000);
  expect(result.current.gate).toBe('open');
});

it('tells the room when the teacher has ended the class', async () => {
  api.post.mockImplementation(async () => ({ data: { ended: true, duplicate: false, fouls: 0 } }));
  const { result } = await mount();
  expect(result.current.ended).toBe(true);
});

it('does not watch the teacher', async () => {
  const { result } = renderHook(() => useClassGuard({ sessionId: 's1', enabled: false, inRoom: true }));
  hidden = true;
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  await tick(5000);
  expect(result.current.blocked).toBeNull();
  expect(api.post).not.toHaveBeenCalled();
});
