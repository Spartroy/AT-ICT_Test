import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import FloatingToolbox, { spotAt } from './FloatingToolbox';

test('folds away and opens again', () => {
  render(<FloatingToolbox><button type="button">Bold</button></FloatingToolbox>);
  const bubble = screen.getByRole('button', { name: 'Open editing tools' });
  expect(bubble).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Fold the toolbox away' }));
  expect(bubble).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(bubble);
  expect(bubble).toHaveAttribute('aria-expanded', 'true');
});

test('snaps to the nearest side', () => {
  expect(spotAt(10, 10, 900, 600)).toBe('top-left');
  expect(spotAt(450, 590, 900, 600)).toBe('bottom-center');
  expect(spotAt(880, 500, 900, 600)).toBe('bottom-right');
});
