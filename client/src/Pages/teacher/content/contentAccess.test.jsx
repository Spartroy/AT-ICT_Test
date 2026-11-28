import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProtectedRoute from '../../../components/ProtectedRoute';

// The Content page lives inside the teacher portal, which App.js wraps in <ProtectedRoute allowedRoles={['teacher', 'admin']}>.
// The API refuses non-teachers too (backend/tests/scheduler.integration.test.js); this checks the page itself.
const TOKEN = 'aaa.bbb.ccc';
const renderAt = (user) => {
  localStorage.clear();
  if (user) { localStorage.setItem('token', TOKEN); localStorage.setItem('user', JSON.stringify(user)); }
  return render(
    <MemoryRouter initialEntries={['/teacher-dashboard/content']}>
      <Routes>
        <Route path="/teacher-dashboard/*" element={<ProtectedRoute allowedRoles={['teacher', 'admin']}><p>CONTENT PAGE</p></ProtectedRoute>} />
        <Route path="/signin" element={<p>SIGN IN</p>} />
        <Route path="/student-dashboard" element={<p>STUDENT HOME</p>} />
        <Route path="/parent-dashboard" element={<p>PARENT HOME</p>} />
        <Route path="/assistant-dashboard" element={<p>ASSISTANT HOME</p>} />
      </Routes>
    </MemoryRouter>
  );
};

afterEach(() => localStorage.clear());

describe('Content page access', () => {
  it('shows the page to a teacher', () => {
    renderAt({ role: 'teacher' });
    expect(screen.getByText('CONTENT PAGE')).toBeInTheDocument();
  });
  it('sends a student to their own dashboard', () => {
    renderAt({ role: 'student' });
    expect(screen.queryByText('CONTENT PAGE')).not.toBeInTheDocument();
    expect(screen.getByText('STUDENT HOME')).toBeInTheDocument();
  });
  it('sends a parent to their own dashboard', () => {
    renderAt({ role: 'parent' });
    expect(screen.queryByText('CONTENT PAGE')).not.toBeInTheDocument();
    expect(screen.getByText('PARENT HOME')).toBeInTheDocument();
  });
  it('sends an assistant away', () => {
    renderAt({ role: 'assistant' });
    expect(screen.queryByText('CONTENT PAGE')).not.toBeInTheDocument();
    expect(screen.getByText('ASSISTANT HOME')).toBeInTheDocument();
  });
  it('sends a signed-out visitor to sign in', () => {
    renderAt(null);
    expect(screen.queryByText('CONTENT PAGE')).not.toBeInTheDocument();
    expect(screen.getByText('SIGN IN')).toBeInTheDocument();
  });
});
