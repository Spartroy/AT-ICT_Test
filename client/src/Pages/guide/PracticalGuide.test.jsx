/* eslint-disable testing-library/no-container, testing-library/no-node-access */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { PortalUIProvider } from '../../components/portal/PortalUI';
import { GuideCtx } from './GuideBlocks';
import ChapterView from './GuideChapter';

const doc = require('../../../../backend/data/practicalGuideDefault.json');

const view = (ctx, ci = 0) => render(
  <PortalUIProvider>
    <GuideCtx.Provider value={ctx}><ChapterView ch={doc.chapters[ci]} ci={ci} practical /></GuideCtx.Provider>
  </PortalUIProvider>
);

describe('practical guidance', () => {
  test('students see the task strip, numbered steps, evidence boxes and common mistakes, with no quiz', () => {
    const { container } = view({ editing: false });
    expect(screen.getByText(/^Module 1/)).toBeInTheDocument();
    expect(screen.getAllByText('WORD · CLASS GUIDE').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Pro tip').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.sg-pstep').length).toBeGreaterThan(50);
    expect(container.querySelector('.sg-evid')).not.toBeNull();
    expect(container.querySelector('.sg-pmist')).not.toBeNull();
    expect(screen.queryByText('Did it stick?')).toBeNull();
    expect(container.querySelector('[contenteditable]')).toBeNull();
  });

  test('the teacher can edit every piece of text', () => {
    const { container } = view({ editing: true, set: jest.fn(), remove: jest.fn(), add: jest.fn(), move: jest.fn(), addSection: jest.fn(), pickBlock: jest.fn() });
    expect(container.querySelectorAll('[contenteditable]').length).toBeGreaterThan(200);
    expect(screen.queryByText('Quiz questions')).toBeNull();
  });
});
