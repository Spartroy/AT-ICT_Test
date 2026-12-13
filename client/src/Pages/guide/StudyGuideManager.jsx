import React, { useState } from 'react';
import { ClipboardList, NotebookText, Pencil } from 'lucide-react';
import { Ic } from '../../components/portal/kit';
import StudyGuideEditor from './StudyGuideEditor';

/** Library › Study guide: a card per guide (theory, practical) that opens the full-screen editor, like the notes and videos open theirs. */
export default function StudyGuideManager() {
  const [open, setOpen] = useState(null); // 'theory' | 'practical'
  return (
    <>
      <div className="card sg-manage">
        <span className="sg-manage-ic"><Ic as={NotebookText} /></span>
        <div className="sg-manage-t">
          <h3>Complete IGCSE ICT Revision</h3>
          <p className="sub">The study guide students read in Labs. Click any text to change it, remove or add cards, tips, common mistakes and quiz questions, and move practical activities. Edits stay a draft until you publish.</p>
        </div>
        <button type="button" className="btn p" onClick={() => setOpen('theory')}><Ic as={Pencil} />Open editor</button>
      </div>
      <div className="card sg-manage">
        <span className="sg-manage-ic"><Ic as={ClipboardList} /></span>
        <div className="sg-manage-t">
          <h3>Practical Guidance</h3>
          <p className="sub">The practical tasks for Word, PowerPoint, Access, Excel and SharePoint, laid out like the theory guide. Add the steps, screenshots notes, tips and common mistakes for each task. Edits stay a draft until you publish.</p>
        </div>
        <button type="button" className="btn p" onClick={() => setOpen('practical')}><Ic as={Pencil} />Open editor</button>
      </div>
      {open && <StudyGuideEditor kind={open} key={open} onClose={() => setOpen(null)} />}
    </>
  );
}
