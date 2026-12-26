/* eslint-disable testing-library/no-container, testing-library/no-node-access */
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PortalUIProvider } from '../../../components/portal/PortalUI';
import { api } from '../../../lib/api';
import PracticalReader from './PracticalReader';
import { flatten, fmtClock, forGulf } from './practicalItems';

jest.mock('../../../lib/api', () => ({ api: { get: jest.fn(), post: jest.fn(), put: jest.fn() } }));

jest.setTimeout(15000);

const doc = require('../../../../../backend/data/practicalGuideDefault.json');

const board = { top: [{ rank: 1, name: 'Sara A.', seconds: 900, you: false }], total: 1, best: null };
const open = (url, gulf = false) => {
  api.get.mockImplementation((path) => Promise.resolve({ data: path.endsWith('/board') ? board : { times: {}, gulf } }));
  api.post.mockResolvedValue({ data: { timer: { state: 'running', seconds: 0, pausesLeft: 2 } } });
  return render(<MemoryRouter initialEntries={[url]}><PortalUIProvider><PracticalReader content={doc} /></PortalUIProvider></MemoryRouter>);
};

test('shows one task at a time with its timer, upload and leaderboard', async () => {
  const { container } = open('/?ch=word&s=word-ht2');
  expect(container.querySelectorAll('.sg-sec')).toHaveLength(1);
  expect(container.querySelector('.sg-kind-task')).not.toBeNull();
  expect(screen.getByText('40 min')).toBeInTheDocument();
  expect(await screen.findByText('Sara A.')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  expect(await screen.findByRole('button', { name: /Pause \(2 left\)/ })).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith('/api/student/practical-times/word-ht2/start', {});
  expect(screen.getByRole('button', { name: /Next PowerPoint/ })).toBeInTheDocument();
});

test('Gulf students read Web Expression instead of SharePoint', async () => {
  open('/?ch=sharepoint', true);
  expect((await screen.findAllByText('Web Expression')).length).toBeGreaterThan(0);
  expect(screen.queryByText(/SharePoint/)).toBeNull();
});

test('helpers', () => {
  expect(flatten(doc.chapters).map(i => i.sec.id).slice(0, 3)).toEqual(['p-word-cg1', 'p-word-cg2', 'p-word-ht1']);
  expect(fmtClock(3725)).toBe('1:02:05');
  expect(forGulf({ id: 'p-sharepoint-cg1', t: 'SHAREPOINT · Open SharePoint Designer' })).toEqual({ id: 'p-sharepoint-cg1', t: 'WEB EXPRESSION · Open Web Expression' });
});

test('students tick steps off and leave a comment', async () => {
  api.put.mockResolvedValue({ data: {} });
  open('/?ch=word&s=word-cg1');
  const box = await screen.findByRole('checkbox', { name: 'I have done step 1' });
  fireEvent.click(box);
  await waitFor(() => expect(box).toBeChecked());
  expect(api.put).toHaveBeenCalledWith('/api/student/practical-times/word-cg1/notes', { done: [expect.any(String)] });
  const hard = screen.getByRole('textbox', { name: 'What did you find hard?' });
  fireEvent.change(hard, { target: { value: 'Columns' } });
  fireEvent.blur(hard);
  expect(await screen.findByText('Saved. Your teacher can read this.')).toBeInTheDocument();
  expect(api.put).toHaveBeenCalledWith('/api/student/practical-times/word-cg1/notes', { hard: 'Columns' });
});

test('a reminder to start the timer comes back every 10 seconds, with the steps left open', async () => {
  jest.useFakeTimers();
  api.get.mockImplementation((path) => Promise.resolve({ data: path.endsWith('/board') ? board : { times: {}, pending: ['word-ht2'] } }));
  api.post.mockResolvedValue({ data: { timer: { state: 'running', seconds: 0, pausesLeft: 2 } } });
  render(<MemoryRouter initialEntries={['/?ch=word&s=word-ht2']}><PortalUIProvider><PracticalReader content={doc} /></PortalUIProvider></MemoryRouter>);
  await act(async () => {});
  expect(screen.getByRole('region', { name: 'Hand in your work' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Start your timer' })).toBeNull();
  act(() => { jest.advanceTimersByTime(10000); });
  fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
  act(() => { jest.advanceTimersByTime(10000); });
  expect(screen.getByRole('heading', { name: 'Start your timer' })).toBeInTheDocument();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start the timer' })); });
  expect(api.post).toHaveBeenCalledWith('/api/student/practical-times/word-ht2/start', {});
  act(() => { jest.advanceTimersByTime(30000); });
  expect(screen.queryByRole('heading', { name: 'Start your timer' })).toBeNull();
  jest.useRealTimers();
});

test('bullets inside a step can be ticked one by one', async () => {
  api.put.mockResolvedValue({ data: {} });
  const { container } = open('/?ch=powerpoint&s=powerpoint-cg1');
  await waitFor(() => expect(container.querySelector('li.sg-sub')).not.toBeNull());
  const bullet = container.querySelector('li.sg-sub');
  fireEvent.click(bullet);
  await waitFor(() => expect(bullet).toHaveAttribute('aria-checked', 'true'));
  expect(api.put).toHaveBeenCalledWith('/api/student/practical-times/powerpoint-cg1/notes', { done: [expect.stringMatching(/\.0$/)] });
});
