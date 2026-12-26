import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

/** Which phase of the contents is open: the one holding the page being read, until another is chosen. */
export function useOpenPhase(groups, current) {
  const home = groups.find(g => g.items.some(i => i.index === current))?.title;
  const [state, setState] = useState({ current, open: home });
  if (state.current !== current) setState({ current, open: home });
  return [state.open, (title) => setState(s => ({ current, open: s.open === title ? null : title }))];
}

/** One phase of the contents as an accordion, so the whole list fits without scrolling. */
export default function PhaseGroup({ title, open, onToggle, children }) {
  return (
    <div className={`sg-nav-group ${open ? 'open' : ''}`}>
      <button type="button" className="sg-nav-phase" aria-expanded={open} onClick={onToggle}>
        {title}<ChevronDown className="sg-i" aria-hidden="true" />
      </button>
      <div className={`sg-fold ${open ? 'open' : ''}`}><div>{children}</div></div>
    </div>
  );
}
