import React from 'react';
import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import { Chips, Empty, Ic } from '../../../components/portal/kit';
import { fmtCairoDay, timeKey } from '../../../lib/cairoTime';
import { FormatPill, Skeleton } from './parts';

const FORMAT_FILTERS = ['all', 'Reel', 'Carousel', 'Single', 'Proof'];
const STATUS_LABEL = { planned: 'Planned', posted: 'Posted', skipped: 'Skipped' };

/** Every post in one table: filter by format, sort by date (the choice stays in the URL). */
export default function ListTab({ posts, params, setParam, openPostModal, loading }) {
  if (loading) return <Skeleton rows={8} />;
  const fmt = FORMAT_FILTERS.includes(params.get('fmt')) ? params.get('fmt') : 'all';
  const desc = params.get('sort') === 'desc';
  const rows = posts
    .filter(p => fmt === 'all' || p.format === fmt)
    .sort((a, b) => (new Date(a.scheduledFor) - new Date(b.scheduledFor)) * (desc ? -1 : 1));
  const count = (f) => posts.filter(p => f === 'all' || p.format === f).length;

  return (
    <div>
      <Chips label="Filter by format" value={fmt} onChange={id => setParam('fmt', id)} items={FORMAT_FILTERS.map(f => ({ id: f, label: f === 'all' ? 'All' : f, count: count(f) }))} />
      {rows.length === 0 ? <Empty>No posts with this format.</Empty> : (
        <div className="sch-table-wrap">
          <table className="sch-table">
            <thead>
              <tr>
                <th aria-sort={desc ? 'descending' : 'ascending'}>
                  <button type="button" className="sch-sort" onClick={() => setParam('sort', desc ? '' : 'desc')}>Date <Ic as={desc ? ArrowDown : ArrowUp} /></button>
                </th>
                <th>Time</th><th>Format</th><th>Title</th><th>Audience</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(p => (
                <tr key={p.n} className={p.status === 'posted' ? 'posted' : ''}>
                  <td>{fmtCairoDay(p.scheduledFor)}</td>
                  <td>{timeKey(p.scheduledFor)}</td>
                  <td><FormatPill type={p.itemType === 'Motion' ? 'Motion' : p.format} /></td>
                  <td><button type="button" className="sch-link" onClick={() => openPostModal(p.n)}>{p.title}</button></td>
                  <td>{p.audience}</td>
                  <td><span className={`sch-st ${p.status}`}>{p.status === 'posted' && <Ic as={Check} />}{STATUS_LABEL[p.status]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
