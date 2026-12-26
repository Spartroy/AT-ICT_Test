import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import HomeworkModal from './HomeworkModal';
import { api } from '../../../lib/api';

jest.mock('../../../lib/api', () => ({ api: { get: jest.fn(), post: jest.fn() } }));
jest.mock('../../../components/portal/PortalUI', () => {
  const toast = jest.fn();
  // eslint-disable-next-line no-undef
  return { useToast: () => toast, usePortalUI: () => ({ layer: globalThis.document.body, toast }), Dialog: ({ open, children }) => (open ? children : null), DialogHeader: () => null };
});
jest.mock('./AudiencePicker', () => ({ __esModule: true, default: () => null, audienceBody: () => ({ assignToAll: true }), audienceError: () => '', emptyAudience: () => ({}) }));

test('digital Classified homework is sent with its questions and no half-filled lesson', async () => {
  api.get.mockImplementation(async (url) => (url.endsWith('/classified-chapters')
    ? { data: { chapters: [{ key: '1', title: 'Computer Structure' }] } }
    : { data: { questions: [{ number: 1, marks: 2, text: 'What is a computer?' }] } }));
  api.post.mockResolvedValue({});
  render(<HomeworkModal open onClose={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Theory' }));
  fireEvent.click(screen.getByRole('button', { name: 'In the digital Classified' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Phase I' }));
  fireEvent.click(screen.getByRole('button', { name: 'CH 1 Computer Structure' }));
  await screen.findByRole('button', { name: 'Full chapter (1)' });
  expect(screen.getByDisplayValue('Classified · CH 1 Computer Structure')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Due date/), { target: { value: '2027-01-05T10:00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create H.W' }));
  await waitFor(() => expect(api.post).toHaveBeenCalled());
  const body = api.post.mock.calls[0][1];
  expect(body).toMatchObject({ type: 'classified', maxScore: 2, classified: { chapter: '1', numbers: [1] } });
  expect(body).not.toHaveProperty('lesson');
});
