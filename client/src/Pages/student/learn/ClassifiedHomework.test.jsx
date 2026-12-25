import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ClassifiedHomework from './ClassifiedHomework';
import { api } from '../../../lib/api';

jest.mock('../../../lib/api', () => ({ api: { get: jest.fn(), put: jest.fn(), post: jest.fn() } }));
jest.mock('../../../components/portal/PortalUI', () => {
  const toast = jest.fn();
  return {
    useToast: () => toast,
    // eslint-disable-next-line no-undef
    usePortalUI: () => ({ layer: globalThis.document.body, toast }),
    Dialog: ({ open, children }) => (open ? children : null)
  };
});

const data = {
  homework: { title: 'Classified · CH 1', dueDate: '2027-01-05', maxScore: 2, instructions: '' },
  items: [{ uid: 'q1', number: 1, page: 2, marks: 2, type: 'written', blocks: [{ t: 'p', runs: [['What is a computer?', true]] }, { t: 'a', rows: 2 }] }],
  answers: {}, status: 'in_progress', redo: [], comment: '', annotations: [], results: {}
};

test('answers are saved to the server and sent before handing in, with no way to check them', async () => {
  api.get.mockResolvedValue({ data });
  api.put.mockResolvedValue({});
  api.post.mockResolvedValue({});
  render(<ClassifiedHomework id="a1" onBack={() => {}} />);
  fireEvent.change(await screen.findByLabelText('Your answer'), { target: { value: 'A device' } });
  expect(screen.queryByRole('button', { name: /Check my answer/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Hand in/ }));
  fireEvent.click(screen.getAllByRole('button', { name: /Hand in/ })[1]);
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/theory-quiz/student/classified-homework/a1/submit', {}));
  expect(api.put).toHaveBeenCalledWith('/api/theory-quiz/student/classified-homework/a1', { id: 'q1', answer: { lines: { 1: 'A device' }, ticks: {}, chosen: [] } });
});
