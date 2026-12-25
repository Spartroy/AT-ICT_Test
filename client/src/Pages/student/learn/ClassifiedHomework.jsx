import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, CloudOff, Send } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { api } from '../../../lib/api';
import { ErrorNote, Ic, Loading, fmtDateTime } from '../../../components/portal/kit';
import { useToast } from '../../../components/portal/PortalUI';
import { Dialog } from '../../../components/portal/PortalUI';
import GuideScreen from '../../guide/GuideScreen';
import ClassifiedQuestion from './ClassifiedQuestion';
import { Ink, sheets } from './classifiedShared';
import '../../../styles/quizgen.css';

const URL = '/api/theory-quiz/student/classified-homework';
const SAVE_AFTER = 800;

const isEmpty = (v) => (v && typeof v === 'object' ? Object.values(v).every(isEmpty) : !v);

function Book({ id, data, reload }) {
  const toast = useToast();
  const [answers, setAnswers] = useState(data.answers || {});
  const [status, setStatus] = useState(data.status);
  const [saving, setSaving] = useState('saved');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const waiting = useRef(new Map()); // question id -> what still has to reach the server
  const timer = useRef(null);

  const canWrite = (uid) => status === 'in_progress' || (status === 'redo' && data.redo.includes(uid));

  /** Sends everything not saved yet; false if any of it could not be sent. */
  const flush = async () => {
    clearTimeout(timer.current);
    let ok = true;
    for (const [uid, answer] of [...waiting.current]) {
      try {
        await api.put(`${URL}/${id}`, { id: uid, answer });
        if (waiting.current.get(uid) === answer) waiting.current.delete(uid);
      } catch {
        ok = false;
      }
    }
    setSaving(ok ? 'saved' : 'failed');
    return ok;
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  // Leaving the book (or the page) sends what is still waiting
  useEffect(() => () => { flushRef.current(); }, []);

  const write = (uid, answer) => {
    setAnswers(a => ({ ...a, [uid]: answer }));
    waiting.current.set(uid, answer);
    setSaving('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current(), SAVE_AFTER);
  };

  const handIn = async () => {
    setBusy(true);
    try {
      if (!(await flush())) return toast("Some answers haven't saved. Check your connection, then hand in again.");
      await api.post(`${URL}/${id}/submit`, {});
      setStatus('submitted');
      setAsking(false);
      toast('Your book is handed in');
      reload();
    } catch (err) {
      toast(err.message || "Couldn't hand it in. Please try again.");
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const writable = data.items.filter(i => canWrite(i.uid));
  const blankCount = writable.filter(i => isEmpty(answers[i.uid])).length;

  return (
    <>
      <header className="cls-sheet cls-cover">
        <small>Homework</small>
        <h1>{data.homework.title}</h1>
        <p>Due {fmtDateTime(data.homework.dueDate)} · {data.items.length} questions · {data.homework.maxScore} marks</p>
        {data.homework.instructions && <p>{data.homework.instructions}</p>}
        {status === 'submitted' && <p className="cls-state">Handed in. Your answers and marks open here once your teacher has marked it.</p>}
        {status === 'marked' && <p className="cls-state ok">Marked: {Object.values(data.results).reduce((n, r) => n + r.score, 0)} / {data.homework.maxScore}</p>}
        {status === 'redo' && <p className="cls-state redo">Sent back: redo the {data.redo.length === 1 ? 'question' : `${data.redo.length} questions`} marked in red, then hand in again.</p>}
        {data.comment && <p className="cls-said">“{data.comment}”</p>}
        {status === 'in_progress' && <p className="cls-state">Your answers save as you type. <b role="status">{saving === 'saving' ? 'Saving…' : saving === 'failed' ? 'Not saved' : 'Saved'}</b></p>}
      </header>
      {saving === 'failed' && <p className="cls-offline" role="alert"><Ic as={CloudOff} />Not saved. <button type="button" className="btn o sm" onClick={flush}>Try again</button></p>}
      {sheets(data.items).map(sheet => (
        <section className="cls-sheet" key={sheet.page}>
          {sheet.items.map(item => {
            const result = data.results[item.uid];
            const notes = data.annotations.filter(n => n.q === item.uid);
            const redo = status === 'redo' && data.redo.includes(item.uid);
            return (
              <article className={`cls-q ${redo ? 'redo' : ''}`} key={item.uid} aria-label={`Question ${item.number}`}>
                <header><i>{item.number}</i></header>
                <div className="cls-answer">
                  <div className="cls-print">
                    <div inert={canWrite(item.uid) ? undefined : ''}>
                      <ClassifiedQuestion item={item} value={answers[item.uid]} onChange={a => write(item.uid, a)} />
                    </div>
                    {notes.length > 0 && <Ink notes={notes} />}
                  </div>
                  {result && (
                    <div className={`cls-result ${result.score >= result.max ? 'full' : ''}`}>
                      <b>{result.score} / {result.max}</b>
                      <div className="qz-model"><small>Mark scheme</small>{String(result.model).split('\n').map((line, i) => <p key={i}>{line}</p>)}</div>
                      {result.tip && <small>Tip: {result.tip}</small>}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
          <span className="cls-page">{sheet.page}</span>
        </section>
      ))}
      {(status === 'in_progress' || status === 'redo') && (
        <div className="sg-pager cls-handin">
          <span>{blankCount ? `${blankCount} question${blankCount === 1 ? '' : 's'} still empty` : 'Every question has an answer'}</span>
          <button type="button" className="sg-btn pri" onClick={() => setAsking(true)}><Ic as={Send} />Hand in</button>
        </div>
      )}
      <Dialog open={asking} onClose={() => setAsking(false)} label="Hand in your book">
        <div className="sg-lockask">
          <Ic as={CheckCircle2} />
          <h3>Hand in your book?</h3>
          <p>{blankCount ? `${blankCount} question${blankCount === 1 ? ' is' : 's are'} still empty. ` : ''}You can't change your answers after handing in.</p>
          <div>
            <button type="button" className="btn o" onClick={() => setAsking(false)}>Keep working</button>
            <button type="button" className="btn p" disabled={busy} onClick={handIn}><Ic as={Send} />{busy ? 'Handing in…' : 'Hand in'}</button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

/** A Classified homework, opened from its card in Work: `?lab=classified&hw=<assignment>`. */
export default function ClassifiedHomework({ id, onBack }) {
  const state = useApi(`${URL}/${id}`, b => b.data);
  return (
    <GuideScreen title="Classified homework" pdf backLabel="Back to my work" onClose={onBack}>
      {state.loading && !state.data && <Loading label="Opening your book…" />}
      {state.error && <ErrorNote error={state.error} onRetry={state.reload} />}
      {state.data && (
        <div className="sg-layout cls-solo">
          <main className="sg-paper">
            <Book key={`${state.data.status}:${state.data.redo.join()}`} id={id} data={state.data} reload={state.reload} />
          </main>
        </div>
      )}
    </GuideScreen>
  );
}
