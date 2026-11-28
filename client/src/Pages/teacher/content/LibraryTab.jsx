import React from 'react';
import { AlertTriangle, Download } from 'lucide-react';
import { Chips, Empty, Ic, SearchBox } from '../../../components/portal/kit';
import { fmtCairoDay } from '../../../lib/cairoTime';
import { STATUS_FILTERS, TYPE_FILTERS, filterLibrary, typeCount } from './contentLogic';
import { FormatPill, Skeleton, Thumb, fileUrl } from './parts';

/** The content bank: 128 items, filtered by type, scheduled or not, and a search over id, title and caption. */
export default function LibraryTab({ items, library, params, setParam, openItemModal, loading }) {
  if (loading) return <Skeleton rows={6} />;
  const type = TYPE_FILTERS.some(t => t.id === params.get('type')) ? params.get('type') : 'all';
  const status = STATUS_FILTERS.some(s => s.id === params.get('status')) ? params.get('status') : 'all';
  const q = params.get('q') || '';
  const shown = filterLibrary(items, { type, status, q });
  const decks = library?.decks || [];

  return (
    <div>
      <Chips label="Type" value={type} onChange={id => setParam('type', id)} items={TYPE_FILTERS.map(t => ({ ...t, count: typeCount(items, t.id) }))} />
      <div className="sch-filters">
        <Chips label="Status" value={status} onChange={id => setParam('status', id)} items={STATUS_FILTERS} />
        <SearchBox value={q} onChange={v => setParam('q', v)} placeholder="Search id, title or caption" label="Search the library" />
      </div>
      <p className="sch-sub">Each carousel downloads as one PDF with every slide. Open an item for its caption, files and script.</p>

      {shown.length === 0 ? <Empty>Nothing matches. Clear the search or pick another filter.</Empty> : (
        <ul className="sch-grid">
          {shown.map(i => (
            <li key={`${i.itemType}:${i.itemId}`}>
              <button type="button" className="sch-lcard" onClick={() => openItemModal(i)} aria-label={`${i.itemId} ${i.title}`}>
                <Thumb item={i} />
                <span className="sch-lbody">
                  <span className="sch-ltop"><FormatPill type={i.itemType} /><b>{i.itemId}</b></span>
                  <span className="sch-ltitle">{i.title}</span>
                  <span className="sch-lmeta">
                    <span className={`sch-when${i.scheduled ? ' on' : ''}`}>{i.scheduled ? `Scheduled ${fmtCairoDay(i.scheduled.scheduledFor)}` : 'Bank'}</span>
                    {i.warning && !i.warningResolved && <span className="sch-check" title={i.warning}><Ic as={AlertTriangle} />check</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {decks.length > 0 && (
        <section className="sch-decks" aria-labelledby="sch-decks-h">
          <h3 id="sch-decks-h">Source decks</h3>
          <p className="sch-sub">Editable PowerPoint files that every carousel and hook single is built from.</p>
          <ul>{decks.map(d => <li key={d.id}><a className="btn o sm" href={fileUrl(d.url)}><Ic as={Download} />{d.label}</a></li>)}</ul>
        </section>
      )}
    </div>
  );
}
