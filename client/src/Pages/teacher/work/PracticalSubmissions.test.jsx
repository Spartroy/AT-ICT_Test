import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PortalUIProvider } from '../../../components/portal/PortalUI';
import { api } from '../../../lib/api';
import PracticalSubmissions from './PracticalSubmissions';

jest.mock('../../../lib/api', () => ({ api: { get: jest.fn(), put: jest.fn(), raw: jest.fn() } }));
jest.setTimeout(15000);

const doc = require('../../../../../backend/data/practicalGuideDefault.json');
const sub = { id: 'r1:s1', guide: 'word-cg1', student: { _id: 'u1', name: 'Sam Ali', group: 'A' }, missing: ['Essay by (your name) document'], review: null, files: [{ slot: 'Evidence document', name: 'ev.docx', url: '/uploads/ev.docx' }], updatedAt: '2026-12-01' };

test('the teacher opens a hand-in, flags a step and sends it back', async () => {
  api.raw.mockResolvedValue({ blob: async () => new Blob(['docx']) });
  api.get.mockImplementation((path) => Promise.resolve({
    data: path.includes('practical-submissions') ? { submissions: [sub], total: 1, comments: [] }
      : path.includes('/assignments') ? { assignments: [] }
      : path.includes('students') ? { students: [{ _id: 'u1', firstName: 'Sam', lastName: 'Ali', group: 'A' }] }
        : { content: doc }
  }));
  api.put.mockResolvedValue({ data: { review: { status: 'redo', steps: [2], comment: '' } } });
  render(<PortalUIProvider><PracticalSubmissions /></PortalUIProvider>);
  fireEvent.click(await screen.findByRole('button', { name: /^Word/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Guides/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Guide 1' }));
  fireEvent.click(screen.getByRole('button', { name: 'G1' }));
  expect(screen.queryByRole('button', { name: /^Guides/ })).toBeNull(); // only the five programs stay
  fireEvent.click(screen.getByRole('button', { name: 'Sam Ali: Files missing' }));
  expect(screen.getByText('ev.docx')).toBeInTheDocument();
  expect(await screen.findByTitle('ev.docx')).toHaveAttribute('sandbox', 'allow-same-origin');
  expect(screen.getByText('missing')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Show steps/ }));
  fireEvent.click(screen.getByText(/open the file Early\.rtf/));
  expect(screen.getByLabelText('Skill for step 2')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Send back (1 step)' }));
  await waitFor(() => expect(api.put).toHaveBeenCalledWith('/api/teacher/practical-submissions/r1:s1/review', { status: 'redo', comment: '', steps: [2], weak: [expect.objectContaining({ step: 2 })] }));
});
