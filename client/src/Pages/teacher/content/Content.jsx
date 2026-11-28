import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, CalendarDays, Clapperboard, Download, List, Library as LibIcon } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { api, downloadFile } from '../../../lib/api';
import { ErrorNote, Ic, PageHead, Seg } from '../../../components/portal/kit';
import { useToast } from '../../../components/portal/PortalUI';
import { apiError } from '../modals/form';
import { cairoToUtc, dateKey, timeKey } from '../../../lib/cairoTime';
import { API, itemKey, readTab, upNext } from './contentLogic';
import UpNextBar from './UpNextBar';
import CalendarTab from './CalendarTab';
import ListTab from './ListTab';
import LibraryTab from './LibraryTab';
import ProductionTab from './ProductionTab';
import PlaybookTab from './PlaybookTab';
import ItemModal from './ItemModal';
import './content.css';

const TABS = [
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'list', label: 'List', icon: List },
  { id: 'library', label: 'Library', icon: LibIcon },
  { id: 'production', label: 'Production', icon: Clapperboard },
  { id: 'playbook', label: 'Playbook', icon: BookOpen }
];

/** Content Scheduler (teacher only): posting calendar, content library, production plan and playbook. */
export default function Content() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = readTab(params.get('tab'));
  const posts = useApi(`${API}/posts`, b => b.data.posts);
  const library = useApi(`${API}/library`, b => b.data);
  const notes = useApi(`${API}/checklist`, b => b.data.notes);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(t); }, []);

  /** Update one query parameter (empty removes it), keeping the others, without adding history entries. */
  const setParam = useCallback((name, value) => {
    setParams((p) => {
      const next = new URLSearchParams(p);
      if (value === undefined || value === null || value === '' || value === 'all') next.delete(name); else next.set(name, value);
      return next;
    }, { replace: true });
  }, [setParams]);

  const list = useMemo(() => posts.data || [], [posts.data]);
  const items = useMemo(() => library.data?.items || [], [library.data]);
  const itemByKey = useMemo(() => new Map(items.map(i => [itemKey(i.itemType, i.itemId), i])), [items]);
  const posted = list.filter(p => p.status === 'posted').length;
  const next = upNext(list);
  const warnSoon = list.filter(p => p.status === 'planned' && p.warning && !p.warningResolved && new Date(p.scheduledFor) <= new Date(now.getTime() + 48 * 3600 * 1000));

  /** Applies a change to the local copy of a post straight away (the server decides afterwards; a failure rolls it back). */
  const applyLocal = useCallback((p, body) => {
    const copy = { ...p };
    if (body.status) { copy.status = body.status; copy.postedAt = body.status === 'posted' ? new Date().toISOString() : null; if (body.status !== 'posted') copy.igUrl = ''; }
    if (body.igUrl !== undefined && copy.status === 'posted') copy.igUrl = body.igUrl;
    if (body.scheduledFor) copy.scheduledFor = body.scheduledFor;
    if (body.swap) {
      const it = itemByKey.get(itemKey(body.swap.itemType, body.swap.itemId));
      if (it) Object.assign(copy, { itemType: it.itemType, itemId: it.itemId, title: it.title, audience: it.audience, warning: it.warning, warningResolved: !!it.warningResolved, thumbUrl: it.thumbUrl, batch: it.batch });
    }
    return copy;
  }, [itemByKey]);

  const patchPost = useCallback(async (n, body) => {
    const before = list;
    posts.setData(cur => cur.map(p => (p.n === n ? applyLocal(p, body) : p)));
    try {
      const res = await api.patch(`${API}/posts/${n}`, body);
      posts.setData(cur => cur.map(p => (p.n === n ? res.data.post : p)));
      if (res.data.warnings?.length) toast(`Heads up: ${res.data.warnings.map(w => w.message).join('. ')}`);
      if (body.swap) library.reload();
      return true;
    } catch (e) {
      posts.setData(before);
      toast(apiError(e));
      return false;
    }
  }, [list, posts, applyLocal, library, toast]);

  /** Move a post to another Cairo day, keeping its time. */
  const moveToDay = useCallback((post, dayKey) => {
    if (dateKey(post.scheduledFor) === dayKey) return Promise.resolve(true);
    return patchPost(post.n, { scheduledFor: cairoToUtc(dayKey, timeKey(post.scheduledFor)).toISOString() });
  }, [patchPost]);

  const resolveWarning = useCallback(async (item, note) => {
    try {
      await api.post(`${API}/warnings/${item.itemType}/${item.itemId}/resolve`, { note });
      toast('Warning resolved');
      library.reload();
      posts.reload();
      return true;
    } catch (e) { toast(apiError(e)); return false; }
  }, [library, posts, toast]);

  const exportFile = async (kind) => {
    try { await downloadFile(`${API}/export.${kind}`, `at-ict-content-calendar.${kind}`); } catch (e) { toast(apiError(e)); }
  };

  // The open dialog lives in the URL (?post=12 or ?item=Reel:N9) so a link opens the same content for another teacher.
  const openPost = params.get('post') ? list.find(p => String(p.n) === params.get('post')) : null;
  const itemParam = params.get('item');
  const openItem = openPost
    ? itemByKey.get(itemKey(openPost.itemType, openPost.itemId)) || null
    : itemParam ? itemByKey.get(itemParam) : null;
  const showModal = !!(openPost || openItem);
  const closeModal = () => setParams((p) => { const n = new URLSearchParams(p); n.delete('post'); n.delete('item'); return n; }, { replace: true });
  const openPostModal = (n) => setParams((p) => { const x = new URLSearchParams(p); x.delete('item'); x.set('post', String(n)); return x; }, { replace: true });
  const openItemModal = (it) => setParams((p) => { const x = new URLSearchParams(p); x.delete('post'); x.set('item', itemKey(it.itemType, it.itemId)); return x; }, { replace: true });
  const postOfItem = openItem ? list.find(p => p.itemType === openItem.itemType && p.itemId === openItem.itemId) || null : null;

  const loading = (posts.loading && !posts.data) || (library.loading && !library.data);
  const failed = posts.error || library.error;
  const ctx = { posts: list, items, itemByKey, now, params, setParam, patchPost, moveToDay, openPostModal, openItemModal, loading, library: library.data, notes, resolveWarning };

  return (
    <div className="sch">
      <PageHead
        title="Content"
        actions={(
          <>
            <button type="button" className="btn o sm" onClick={() => exportFile('csv')}><Ic as={Download} />Calendar (CSV)</button>
            <button type="button" className="btn o sm" onClick={() => exportFile('ics')}><Ic as={Download} />Phone calendar (.ics)</button>
          </>
        )}
      >
        <p className="sub">Posting calendar, content library and production plan. Times are Cairo time.</p>
      </PageHead>

      <div className="sch-progress" role="group" aria-label="Posting progress">
        <b>{posted}</b> of <b>{list.length || 40}</b> posted
        <div className="sch-bar" role="progressbar" aria-valuemin={0} aria-valuemax={list.length} aria-valuenow={posted} aria-label="Posts published"><span style={{ width: `${list.length ? (posted / list.length) * 100 : 0}%` }} /></div>
      </div>

      <UpNextBar next={next} item={next ? itemByKey.get(itemKey(next.itemType, next.itemId)) : null} now={now} warn={!!(next && warnSoon.some(p => p.n === next.n))} warnCount={warnSoon.length} onOpen={() => next && openPostModal(next.n)} loading={loading || !posts.data} />

      <Seg tabs={TABS} value={tab} onChange={id => setParam('tab', id === 'calendar' ? '' : id)} label="Content sections" />

      {failed && !posts.data ? <ErrorNote error={failed} onRetry={() => { posts.reload(); library.reload(); }} /> : !loading && posts.data && library.data && list.length === 0 && items.length === 0 ? (
        <div className="card sch-note">
          <h3>Nothing loaded yet</h3>
          <p className="sch-sub">The 128 content items and the 40-post calendar are loaded once from the Scheduler Pack. They are not in the database yet, so every tab is empty. Run the seed script on the server (steps in docs/scheduler/README.md), then reload this page.</p>
        </div>
      ) : (
        <>
          {tab === 'calendar' && <CalendarTab {...ctx} />}
          {tab === 'list' && <ListTab {...ctx} />}
          {tab === 'library' && <LibraryTab {...ctx} />}
          {tab === 'production' && <ProductionTab {...ctx} />}
          {tab === 'playbook' && <PlaybookTab {...ctx} onNotesChanged={notes.reload} />}
        </>
      )}

      {showModal && (
        <ItemModal
          key={openPost ? `p${openPost.n}` : itemParam}
          item={openItem}
          post={openPost || postOfItem}
          items={items}
          posts={list}
          onClose={closeModal}
          patchPost={patchPost}
          resolveWarning={resolveWarning}
          openPostModal={openPostModal}
        />
      )}
    </div>
  );
}
