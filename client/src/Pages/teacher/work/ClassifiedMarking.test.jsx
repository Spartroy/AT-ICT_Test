import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ClassifiedMarking from './ClassifiedMarking';
import { api } from '../../../lib/api';

jest.mock('../../../lib/api', () => ({ api: { get: jest.fn(), put: jest.fn() } }));
jest.mock('../../../components/portal/PortalUI', () => {
  const toast = jest.fn();
  // eslint-disable-next-line no-undef
  return { useToast: () => toast, usePortalUI: () => ({ layer: globalThis.document.body, toast }) };
});

const homework = { id: 'a1', title: 'Classified · CH 1', chapter: '1', count: 1, maxScore: 2, dueDate: '2027-01-05', students: [
  { id: 's1', name: 'Sara Ali', group: 'A', status: 'submitted', score: null },
  { id: 's2', name: 'Omar Adel', group: 'B', status: 'in_progress', score: null }
] };
const book = {
  homework, items: [{ uid: 'q1', number: 1, page: 2, marks: 2, type: 'written', blocks: [{ t: 'p', runs: [['What is a computer?', true]] }, { t: 'a', rows: 2 }] }],
  answers: { q1: { lines: { 1: 'A device' } } }, results: { q1: { auto: 1, score: 1, max: 2, model: 'A device that processes data', tip: '' } },
  status: 'submitted', redo: [], comment: '', annotations: []
};

test('books sit on their group tables; the teacher opens one, changes the mark and returns it', async () => {
  api.get.mockImplementation(async (url) => (url.endsWith('/classified-homework') ? { data: { homework: [homework] } } : { data: book }));
  api.put.mockResolvedValue({ data: {} });
  render(<ClassifiedMarking />);
  expect(await screen.findByRole('region', { name: 'Group B' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Sara Ali: To mark' }));

  expect(await screen.findByLabelText('Mark for question 1')).toHaveValue(1); // the mark scheme's
  fireEvent.click(screen.getByRole('button', { name: 'Half a mark more' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tick sticker' }));
  fireEvent.pointerDown(screen.getByTestId('ink-1'), { button: 0, clientX: 0, clientY: 0 });
  fireEvent.click(screen.getByRole('button', { name: /Return marked/ }));

  await waitFor(() => expect(api.put).toHaveBeenCalled());
  const [url, body] = api.put.mock.calls[0];
  expect(url).toBe('/api/theory-quiz/teacher/classified-homework/a1/s1');
  expect(body.marks).toEqual({ q1: 1.5 });
  expect(body.action).toBe('return');
  expect(body.annotations).toEqual([expect.objectContaining({ q: 'q1', type: 'tick' })]);
});
