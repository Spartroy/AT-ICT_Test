import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FlaskConical, Network, NotebookText, ArrowRight, Layers, ClipboardList , BookCheck } from 'lucide-react';
import { Ic } from '../../../components/portal/kit';
import ResourceViewer from '../../../components/portal/viewer/ResourceViewer';
import Flashcards from './Flashcards';
import StudyGuideReader from '../../guide/StudyGuideReader';
import Classified from './Classified';
import ClassifiedHomework from './ClassifiedHomework';

// Experiments that are not part of the normal course yet. They are the same pages the public website links to.
const LABS = [
  { id: 'mindmap', title: 'Mind Map', text: 'The whole syllabus at a glance.', src: '/ict-mindmap.html', icon: Network, tag: 'Visual revision' },
  // These two open inside the portal: the revision guide (written by the teacher) and decks of cards per phase.
  { id: 'guide', title: 'Revision Notes', text: 'Notes, activities and quizzes by chapter.', icon: NotebookText, tag: 'Revision notes', inline: true },
  { id: 'classified', title: 'Classified', text: 'Solve the question book on screen, chapter by chapter.', icon: BookCheck, tag: 'Exam practice', inline: true },
  { id: 'practical', title: 'Practical Guidance', text: 'Step-by-step tasks for every application.', icon: ClipboardList, tag: 'Practical', inline: true },
  { id: 'flashcards', title: 'Flashcards', text: 'Flip cards to test yourself.', icon: Layers, tag: 'Memorise', inline: true }
];

/** Learn › Labs: mind map and study notes, flagged as test-only. */
export default function Labs() {
  const [open, setOpen] = useState(null);
  const [params, setParams] = useSearchParams();
  const lab = params.get('lab');
  const navigate = useNavigate();
  const setLab = (id) => setParams(id ? { lab: id } : {}, { replace: false });
  // A guide opened from a homework card goes back to the card, where the mark and comments are
  const closePractical = () => (params.get('back') === 'work' ? navigate(-1) : setLab(null));

  if (lab === 'flashcards') return <Flashcards onBack={() => setLab(null)} />;
  return (
    <>
      <div className="lab-banner" role="note">
        <span className="lab-ic"><Ic as={FlaskConical} /></span>
        <div>
          <b>For testing purposes only</b>
          <p>These are early versions we're trying out. They may change or disappear, and your progress here isn't tracked.</p>
        </div>
      </div>
      <div className="lab-grid">
        {LABS.map(l => (
          <button type="button" className="card lab-card" key={l.id} onClick={() => (l.inline ? setLab(l.id) : setOpen(l))}>
            <span className="lab-top"><span className="lab-ic"><Ic as={l.icon} /></span><span className="chip c-am">{l.tag}</span></span>
            <h3>{l.title}</h3>
            <p className="sub">{l.text}</p>
            <span className="lab-go">Open <Ic as={ArrowRight} /></span>
          </button>
        ))}
      </div>
      {lab === 'classified' && (params.get('hw')
        ? <ClassifiedHomework id={params.get('hw')} onBack={closePractical} />
        : <Classified onBack={() => setLab(null)} />)}
      {lab === 'guide' && <StudyGuideReader onBack={() => setLab(null)} />}
      {lab === 'practical' && <StudyGuideReader kind="practical" onBack={closePractical} backLabel={params.get('back') === 'work' ? 'Back to my tasks' : undefined} />}
      {open && <ResourceViewer kind="web" src={open.src} title={open.title} backLabel="Back to Labs" onClose={() => setOpen(null)} />}
    </>
  );
}
