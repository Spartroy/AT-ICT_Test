import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Plus } from 'lucide-react';
import { useGuide } from '../GuideBlocks';
import { SectionView } from '../GuideChapter';
import { plainText } from '../guideLogic';
import { Nav } from './PracticalReader';
import { flatten, guideId, programName } from './practicalItems';

const Icon = ({ as: I }) => <I className="sg-i" aria-hidden="true" />;

/** The teacher edits the practical guidance on the same page students read: one guide or task at a time. */
export default function PracticalEditorPage({ chapters }) {
  const { editing, addSection } = useGuide();
  const items = useMemo(() => flatten(chapters), [chapters]);
  const [view, setView] = useState({ id: null, at: 0, dir: '' });
  let at = items.findIndex(i => i.sec.id === view.id);
  if (at === -1) at = Math.min(view.at, items.length - 1); // the open page was deleted
  const item = items[at];
  if (!item) return null;
  const open = (next) => {
    const to = items.findIndex(i => i.sec.id === next.sec.id);
    setView({ id: next.sec.id, at: to, dir: to > at ? 'from-right' : 'from-left' });
  };
  const prev = items[at - 1];
  const next = items[at + 1];

  return (
    <div className="sg-layout">
      <Nav chapters={chapters} items={items} item={item} gulf={false} times={{}} onOpen={open} />
      <main className={`sg-paper sg-app-${item.ch.key} sg-kind-${item.task ? 'task' : 'guide'}`}>
        <div key={guideId(item.sec)} className={`sg-slide ${view.dir}`}>
          <div className="sg-crumb"><b>{programName(item.ch)}</b><span>{item.task ? 'Task' : 'Guide'}</span></div>
          <div className="sg-chapter"><SectionView sec={item.sec} path={['chapters', item.ci, 'secs', item.si]} index={item.si} /></div>
          {editing && <button type="button" className="sg-add sg-add-big" onClick={() => addSection(item.ci)}><Icon as={Plus} />Add a page to {programName(item.ch)}</button>}
        </div>
        <div className="sg-pager">
          {prev ? <button type="button" className="sg-btn" onClick={() => open(prev)}><Icon as={ArrowLeft} /><span>{plainText(prev.sec.title)}</span></button> : <span />}
          {next ? <button type="button" className="sg-btn pri" onClick={() => open(next)}><span>{plainText(next.sec.title)}</span><Icon as={ArrowRight} /></button> : <span />}
        </div>
      </main>
    </div>
  );
}
