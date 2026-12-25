import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ClassifiedMarking from './ClassifiedMarking';
import { api } from '../../../lib/api';

jest.mock('../../../lib/api', () => ({ api: { get: jest.fn(), put: jest.fn(), del: jest.fn() } }));
jest.mock('../../../components/portal/PortalUI', () => {
  const toast = jest.fn();
  const confirm = () => Promise.resolve(true);
  // eslint-disable-next-line no-undef
  return { useToast: () => toast, usePortalUI: () => ({ layer: globalThis.document.body, toast, confirm }) };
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
  api.get.mockImplementation(async (url) => {
    if (url.endsWith('/classified-homework')) return { data: { homework: [homework] } };
    return url.endsWith('/classified-chapters') ? { data: { chapters: [{ key: '1', title: 'Computer Structure' }, { key: '2', title: 'Input Devices' }] } } : { data: book };
  });
  api.put.mockResolvedValue({ data: {} });
  render(<ClassifiedMarking />);
  // no table until a phase, a chapter and a group are chosen
  fireEvent.click(await screen.findByRole('button', { name: /^Phase I( |$)/ }));
  const chapter = await screen.findByRole('button', { name: /^CH 1/ });
  expect(screen.getByRole('button', { name: 'CH 2' })).toBeInTheDocument(); // chapters with no homework are listed too
  expect(screen.queryByRole('region')).toBeNull();
  fireEvent.mouseEnter(chapter);
  fireEvent.click(chapter);
  expect(screen.getByRole('button', { name: 'G2' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'G1' }));
  expect(screen.getByRole('region', { name: 'Group A' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Omar Adel/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /^CH 1/ })).toBeNull(); // only the three phases stay
  api.del.mockResolvedValue({});
  fireEvent.click(screen.getByRole('button', { name: 'Homework' }));
  expect(screen.getByText('CH 1 · Computer Structure')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Delete Classified · CH 1' }));
  await waitFor(() => expect(api.del).toHaveBeenCalledWith(expect.stringMatching(/\/api\/assignments\/a1$/)));
  fireEvent.click(screen.getByRole('button', { name: /^Phase I( |\d|$)/ }));
  fireEvent.click(screen.getByRole('button', { name: /^CH 1/ }));
  fireEvent.click(screen.getByRole('button', { name: 'G1' }));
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
