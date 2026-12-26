import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, ListTree, Play } from 'lucide-react';
import { chapterActivities, chapterTag, groupChapters, plainText, sectionActivities, sectionNum } from './guideLogic';
import { useTried } from './triedStore';
import useShrinkNav from './useShrinkNav';
import PhaseGroup, { useOpenPhase } from './PhaseGroup';

const Icon = ({ as: I }) => <I className="sg-i" aria-hidden="true" />;

/** The section that is currently being read: the last one whose top has passed the top of the viewport. */
function useActiveSection(ids) {
  const [active, setActive] = useState(null);
  useEffect(() => {
    if (!ids.length || typeof IntersectionObserver === 'undefined') return undefined;
    const seen = new Map();
    const pick = () => {
      const visible = ids.filter(id => seen.get(id));
      setActive(visible[0] || null);
    };
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(e => seen.set(e.target.dataset.sec, e.isIntersecting));
      pick();
    }, { rootMargin: '-15% 0px -70% 0px' });
    ids.forEach((id) => {
      const el = document.getElementById(`sec-${id}`);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [ids]);
  return active;
}

/** Small play marker for entries that hold activities; a tick once they are all tried. */
function ActMark({ acts, tried, count = false }) {
  const done = acts.every(a => tried.has(a.id));
  return (
    <em className={`sg-nav-act ${done ? 'done' : ''}`} title={done ? 'All activities tried' : `${acts.length} hands-on ${acts.length === 1 ? 'activity' : 'activities'}`}>
      <Icon as={done ? Check : Play} />{count && !done ? acts.length : ''}
    </em>
  );
}

/**
 * Contents: the three phases, their chapters, and the sections of the chapter being read.
 * On a phone it folds into a single "Contents" bar so the page keeps its width.
 */
export default function GuideNav({ chapters, current, onSelect, onSection, groupTitle }) {
  const [open, setOpen] = useState(false);
  const rail = useShrinkNav();
  const tried = useTried();
  const groups = groupChapters(chapters, groupTitle);
  const [shown, toggle] = useOpenPhase(groups, current);
  const ch = chapters[current];
  const ids = ch ? ch.secs.map(s => s.id) : [];
  const active = useActiveSection(ids);

  const go = (fn) => { fn(); setOpen(false); };

  return (
    <nav className={`sg-nav ${open ? 'open' : ''} ${rail.mini ? 'mini' : ''}`} aria-label="Guide contents" {...rail.props}>
      <button type="button" className="sg-nav-toggle" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <Icon as={ListTree} />
        <span><small>Contents</small><b>{ch ? `${chapterTag(ch)} · ${plainText(ch.title)}` : 'Choose a chapter'}</b></span>
        <Icon as={ChevronDown} />
      </button>
      <div className="sg-nav-body">
        {groups.map(g => (
          <PhaseGroup key={g.title} title={g.title} open={groups.length === 1 || shown === g.title} onToggle={() => toggle(g.title)}>
            {g.items.map(({ ch: c, index }) => (
              <div key={c.id}>
                <button type="button" className={`sg-nav-ch ${index === current ? 'on' : ''}`} onClick={() => go(() => onSelect(index))} aria-current={index === current ? 'page' : undefined}>
                  {groupTitle
                    ? <i>{c.n}</i>
                    : <i><span className="sg-nav-num">{String(c.n).replace(' · PART ', ' P')}</span><span className="sg-nav-mini" aria-hidden="true">CH {c.key}</span></i>}
                  <span>{plainText(c.title)} {plainText(c.hl)}</span>
                  {chapterActivities(c).length > 0 && <ActMark acts={chapterActivities(c)} tried={tried} count />}
                </button>
                {index === current && (
                  <ul className="sg-nav-secs">
                    {c.secs.map(s => (
                      <li key={s.id}>
                        <button type="button" className={active === s.id ? 'on' : ''} onClick={() => go(() => onSection(s.id))}>
                          <i>{sectionNum(s)}</i><span>{plainText(s.title)}</span>
                          {sectionActivities(s).length > 0 && <ActMark acts={sectionActivities(s)} tried={tried} />}
                        </button>
                      </li>
                    ))}
                    {/* The practical guidance has no quizzes (its group is titled "Applications") */}
                    {!groupTitle && <li><button type="button" onClick={() => go(() => onSection('quiz'))}><i>MCQ</i><span>Chapter check</span></button></li>}
                  </ul>
                )}
              </div>
            ))}
          </PhaseGroup>
        ))}
      </div>
    </nav>
  );
}
