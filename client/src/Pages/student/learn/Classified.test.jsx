import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Classified from './Classified';
import { api } from '../../../lib/api';

jest.mock('../../../lib/api', () => ({ api: { get: jest.fn(), put: jest.fn(async () => ({})), post: jest.fn() } }));
jest.mock('../../../components/portal/PortalUI', () => {
  const toast = jest.fn();
    // eslint-disable-next-line no-undef
  return { useToast: () => toast, usePortalUI: () => ({ layer: globalThis.document.body, toast }) };
});

const item = {
  uid: 'q1', number: 1, page: 2, marks: 3, type: 'multi',
  blocks: [
    { t: 'p', runs: [['A printed question.', true]] },
    { t: 'bank', words: ['hardware', 'software'] },
    { t: 'p', runs: [['(a) Parts are called ……………… here.', false]] }, { t: 'm', n: 1 },
    { t: 'a', rows: 2 },
    { t: 'table', head: ['', 'True (✓)', 'False (✓)'], rows: [['A statement', '', '']] }, { t: 'm', n: 2 }
  ]
};

test('a printed question is answered on its blanks, lines and boxes, then checked', async () => {
  localStorage.clear();
  api.get.mockImplementation(async (url) => (url.endsWith('/classified')
    ? { data: { chapters: [{ key: '1', n: 1, title: 'Computers', count: 1 }, { key: '2', n: 2, title: 'Input', count: 1 }] } }
    : { data: { items: [item] } }));
  api.post.mockResolvedValue({ data: { grade: { awarded: 3, max: 3, final: true, rows: [] }, model: '', tip: '' } });
  render(<MemoryRouter><Classified onBack={() => {}} /></MemoryRouter>);
  expect(await screen.findByRole('button', { name: /^2 ?Input/ })).toBeInTheDocument();

  // a word from the bank: tap it, then tap the blank
  fireEvent.click(await screen.findByRole('button', { name: 'hardware' }));
  fireEvent.click(screen.getByLabelText('Blank 1'));
  expect(screen.getByLabelText('Blank 1')).toHaveValue('hardware');
  expect(screen.getByRole('button', { name: 'hardware' })).toBeDisabled(); // used words leave the bank
  expect(screen.getByRole('button', { name: 'Phase I' })).toBeInTheDocument(); // phases in the contents
  fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'typed' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'A statement: True (✓)' }));
  fireEvent.click(screen.getByRole('button', { name: 'Check my answers' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('3 / 3'));
  expect(api.post).toHaveBeenCalledWith('/api/theory-quiz/student/classified/check', { id: 'q1', answer: { lines: { '2.g0': 'hardware', 4: 'typed' }, ticks: { '5.0': 1 }, chosen: [] } });
});
