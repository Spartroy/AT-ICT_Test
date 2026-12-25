import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Classified from './Classified';
import { api } from '../../../lib/api';

jest.mock('../../../lib/api', () => ({ api: { get: jest.fn(), post: jest.fn() } }));
jest.mock('../../../components/portal/PortalUI', () => ({ useToast: () => jest.fn() }));

const item = {
  uid: 'q1', number: 1, marks: 3, type: 'multi',
  blocks: [
    { t: 'p', runs: [['A printed question.', true]] },
    { t: 'p', runs: [['(a) First part.', false]] }, { t: 'm', n: 1 }, { t: 'a', rows: 2 },
    { t: 'table', head: ['', 'True (✓)', 'False (✓)'], rows: [['A statement', '', '']] }, { t: 'm', n: 2 }
  ]
};

test('a printed question is answered on its lines and boxes, then checked', async () => {
  localStorage.clear();
  api.get.mockImplementation(async (url) => (url.endsWith('/classified')
    ? { data: { chapters: [{ key: '1', n: 1, title: 'Computers', count: 1 }] } }
    : { data: { items: [item] } }));
  api.post.mockResolvedValue({ data: { grade: { awarded: 3, max: 3, final: true, rows: [] }, model: '', tip: '' } });
  render(<Classified onBack={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: /Computers/ }));
  fireEvent.change(await screen.findByLabelText('Your answer'), { target: { value: 'typed' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'A statement: True (✓)' }));
  fireEvent.click(screen.getByRole('button', { name: /Check my answer/ }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('3 / 3'));
  expect(api.post).toHaveBeenCalledWith('/api/theory-quiz/student/classified/check', { id: 'q1', answer: { lines: { 3: 'typed' }, ticks: { '4.0': 1 }, chosen: [] } });
});
