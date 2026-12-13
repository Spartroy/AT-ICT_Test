import React, { useState } from 'react';
import { ClipboardList, NotebookText, Pencil } from 'lucide-react';
import { Ic } from '../../components/portal/kit';
import StudyGuideEditor from './StudyGuideEditor';

/** Library › Study guide / Practical guidance: a card that opens the full-screen editor, like the notes and videos open theirs. Each guide is its own document. */
export default function StudyGuideManager({ kind = 'theory' }) {
  const [open, setOpen] = useState(null); // 'theory' | 'practical'
  return (
    <>
      {kind === 'theory' && <div className="card sg-manage">
        <span className="sg-manage-ic"><Ic as={NotebookText} /></span>
        <div className="sg-manage-t">
          <h3>Complete IGCSE ICT Revision</h3>
          <p className="sub">The study guide students read in Labs. Click any text to change it, remove or add cards, tips, common mistakes and quiz questions, and move practical activities. Edits stay a draft until you publish.</p>
        </div>
        <button type="button" className="btn p" onClick={() => setOpen('theory')}><Ic as={Pencil} />Open editor</button>
      </div>}
      {kind === 'practical' && <div className="card sg-manage">
        <span className="sg-manage-ic"><Ic as={ClipboardList} /></span>
        <div className="sg-manage-t">
          <h3>Practical Guidance</h3>
          <p className="sub">The Practical Guidance book as students read it in Labs: every class guide and home task for Word, PowerPoint, Access, Excel and SharePoint. Click any text to fix a typo, reword a step, change a time or topic, and add or reorder steps, evidence boxes, tables and common mistakes. It loads on its own, separate from the theory guide. Edits stay a draft until you publish.</p>
        </div>
        <button type="button" className="btn p" onClick={() => setOpen('practical')}><Ic as={Pencil} />Open editor</button>
      </div>}
      {open && <StudyGuideEditor kind={open} key={open} onClose={() => setOpen(null)} />}
    </>
  );
}
