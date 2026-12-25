import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import useShrinkNav, { NAV_IDLE_MS } from './useShrinkNav';

function Nav() {
  const { mini, props } = useShrinkNav();
  return <nav className={mini ? 'mini' : ''} {...props}><button type="button">One</button></nav>;
}

test('shrinks after 3 seconds, opens on hover and shrinks again after leaving', () => {
  jest.useFakeTimers();
  render(<Nav />);
  const nav = screen.getByRole('navigation');
  const tick = (ms) => act(() => { jest.advanceTimersByTime(ms); });

  expect(nav).not.toHaveClass('mini');
  tick(NAV_IDLE_MS);
  expect(nav).toHaveClass('mini');
  fireEvent.mouseEnter(nav);
  expect(nav).not.toHaveClass('mini');
  tick(NAV_IDLE_MS * 2); // still hovering
  expect(nav).not.toHaveClass('mini');
  fireEvent.mouseLeave(nav);
  tick(NAV_IDLE_MS - 1);
  expect(nav).not.toHaveClass('mini');
  tick(1);
  expect(nav).toHaveClass('mini');
  jest.useRealTimers();
});
