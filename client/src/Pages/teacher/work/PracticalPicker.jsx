import React, { useState } from 'react';
import { PROGRAMS, guideId } from '../../guide/practical/practicalItems';
import { groupColor } from '../../../lib/groups';
import { shortGroup } from './HomeworkPicker';
import Under from './Under';

const KINDS = [['guide', 'Guides'], ['task', 'Tasks']];
const numberOf = (page) => Number(guideId(page.sec).match(/\d+$/)[0]);
const Count = ({ n }) => (n ? <i title={`${n} to review`}>{n}</i> : null);

/**
 * The five programs as coloured circles. A click pops up Guides and Tasks, pointing at one shows its numbers, and a
 * number floats up the groups. Choosing a group folds everything away but the five.
 * `waiting(pages, group?)` counts the hand-ins still to review.
 */
export default function PracticalPicker({ pages, groups, chosen, waiting, onPick }) {
  const [app, setApp] = useState('');
  const [kind, setKind] = useState('');
  const [num, setNum] = useState('');
  const [anchor, setAnchor] = useState(null); // the program button the choices hang under
  const mine = pages.filter(p => p.ch.key === app);
  const list = mine.filter(p => (p.task ? 'task' : 'guide') === kind);
  const start = (key) => { setApp(a => (a === key ? '' : key)); setKind(''); setNum(''); };

  return (
    <div className="cm-pick">
      <div className="cm-phases cm-apps" role="group" aria-label="Program">
        {Object.entries(PROGRAMS).map(([key, name]) => (
          <button type="button" key={key} style={{ '--c': `var(--prog-${key})` }} aria-expanded={app === key} aria-pressed={chosen?.page.ch.key === key} onClick={(e) => { setAnchor(e.currentTarget); start(key); }}>
            <s aria-hidden="true">{name[0]}</s>{name}<Count n={waiting(pages.filter(p => p.ch.key === key))} />
          </button>
        ))}
      </div>
      {app && (
        <Under key={app} at={anchor}>
        <div className="cm-branch cm-kinds" style={{ '--c': `var(--prog-${app})` }} role="group" aria-label="Guide or task">
          {KINDS.map(([key, label], i) => (
            <div key={key} className="cm-chapter" style={{ '--i': i }} onMouseEnter={() => { setKind(key); setNum(''); }}>
              <button type="button" aria-expanded={kind === key} onClick={() => { setKind(key); setNum(''); }} onFocus={() => setKind(key)}>
                {label}<Count n={waiting(mine.filter(p => (p.task ? 'task' : 'guide') === key))} />
              </button>
            </div>
          ))}
        </div>
        </Under>
      )}
      {app && kind && (
        <Under key={`${app}-${kind}`} at={anchor}>
        <div className="cm-branch cm-nums" style={{ '--c': `var(--prog-${app})` }} role="group" aria-label="Number">
          {list.map((page, i) => {
            const id = guideId(page.sec);
            const n = numberOf(page);
            return (
              <div key={id} className="cm-chapter" style={{ '--i': i }} onMouseEnter={() => setNum(id)} onMouseLeave={() => setNum(x => (x === id ? '' : x))}>
                <button type="button" aria-label={`${kind === 'task' ? 'Task' : 'Guide'} ${n}`} aria-expanded={num === id} onClick={() => setNum(id)} onFocus={() => setNum(id)}>
                  {n}<Count n={waiting([page])} />
                </button>
                {num === id && (
                  <div className="cm-orbit" role="group" aria-label="Group">
                    {groups.map((g, k) => (
                      <button type="button" key={g || 'none'} style={{ '--k': k, '--ring': groupColor(g) }} title={g ? `Group ${g}` : 'No group'} aria-label={g ? shortGroup(g) : 'No group'}
                        onClick={() => { onPick({ page, group: g }); setApp(''); setKind(''); setNum(''); }}>
                        {shortGroup(g)}<Count n={waiting([page], g)} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        </Under>
      )}
    </div>
  );
}
