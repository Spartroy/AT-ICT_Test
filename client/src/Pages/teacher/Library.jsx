import React, { useMemo, useState } from 'react';
import TabPanel from '../../components/portal/TabPanel';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Eye, Play, Library as LibIcon, NotebookText, Folder, LayoutGrid, Star, Plus, Search, Pencil, Trash2, Link2, Trophy, MessageSquare, Download, ClipboardList, Gift } from 'lucide-react';
import useApi from '../../hooks/useApi';
import useMediaQuery from '../../hooks/useMediaQuery';
import { api, downloadFile } from '../../lib/api';
import { API_ENDPOINTS } from '../../config/api';
import { Empty, ErrorNote, Ic, Loading, PageHead, SearchBox, Seg, fmtDate, initials } from '../../components/portal/kit';
import { useConfirm, useToast } from '../../components/portal/PortalUI';
import { useTeacher } from './TeacherPortal';
import { announceChange, apiError, useTeacherChange } from './modals/form';
import { programLabel } from './curriculum';
import SamplesManager from './SamplesManager';
import StudyGuideManager from '../guide/StudyGuideManager';
import { buildTree, inPath, highlight, sortByPath } from './libraryTree';
import { previewPath } from './previewLinks';

const TYPE_LABEL = { theory: 'Theory', practical: 'Practical', other: 'Revision' };
const KIND_LABEL = { book: 'Book', revsheet: 'Rev sheet', source: 'Source file' };
const kindOf = (m) => (m.kind === 'revsheet' || m.kind === 'source' ? m.kind : (m.isSourceFile ? 'source' : 'book'));

/** One row per paper + year from the flat past-paper list. */
const groupPapers = (list) => {
  const groups = new Map();
  list.forEach((p) => {
    const key = `${p.paper}-${p.year}`;
    if (!groups.has(key)) groups.set(key, { paper: p.paper, year: p.year, jun: 0, nov: 0 });
    groups.get(key)[p.session] += 1;
  });
  return [...groups.values()].sort((a, b) => a.paper - b.paper || b.year - a.year);
};

// Each tab: how to load it, turn records into { id, title, path[], meta, raw }, and which modal edits it.
const TABS = [
  {
    id: 'videos', label: 'Videos', icon: Play, add: 'video', kind: 'video', url: `${API_ENDPOINTS.TEACHER.VIDEOS}?limit=1000`,
    select: b => b.data?.videos || [],
    toItem: v => ({
      id: v._id, title: v.title, raw: v,
      path: v.type === 'theory' ? ['Theory', `Phase ${v.phase}`, `Chapter ${v.chapter}`] : v.type === 'practical' ? ['Practical', programLabel(v.program)] : ['Other'],
      meta: [v.type === 'practical' && (v.contentType === 'task' ? 'Task' : 'Guide'), v.order ? `Order ${v.order}` : null, v.accessLevel && v.accessLevel !== 'all' ? v.accessLevel : null].filter(Boolean).join(' · ')
    }),
    remove: id => api.del(`${API_ENDPOINTS.TEACHER.VIDEOS}/${id}`)
  },
  {
    id: 'notes', label: 'Interactive notes', icon: LibIcon, add: 'note', kind: 'note', url: `${API_ENDPOINTS.TEACHER.NOTES}?limit=1000`,
    select: b => b.data?.notes || [],
    toItem: n => ({ id: n._id, title: n.title, raw: n, path: [`Phase ${n.phase}`], meta: n.order ? `Order ${n.order}` : '', link: n.linkUrl }),
    remove: id => api.del(`${API_ENDPOINTS.TEACHER.NOTES}/${id}`)
  },
  {
    id: 'materials', label: 'Materials', icon: Folder, add: 'material', kind: 'material', url: API_ENDPOINTS.TEACHER.MATERIALS,
    select: b => b.data?.materials || [],
    toItem: m => ({ id: m._id, title: m.title, raw: m, path: [TYPE_LABEL[m.type] || 'Revision'], meta: `${KIND_LABEL[kindOf(m)]} · ${fmtDate(m.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}` }),
    remove: id => api.del(`${API_ENDPOINTS.TEACHER.MATERIALS}/${id}`)
  },
  {
    id: 'pastpapers', label: 'Past papers', icon: ClipboardList, add: 'material', addProps: { pastpaper: {} }, kind: 'pastpaper', url: API_ENDPOINTS.TEACHER_PASTPAPERS,
    select: b => groupPapers(b.data?.papers || []),
    toItem: g => ({
      id: `${g.paper}-${g.year}`, title: `Paper ${g.paper} · ${g.year}`, raw: { paper: g.paper, year: g.year },
      path: [`Paper ${g.paper} · ${g.paper === 1 ? 'Theory' : 'Practical'}`],
      meta: `Jun ${g.jun} · Nov ${g.nov} variant${g.jun + g.nov === 1 ? '' : 's'}`
    }),
    remove: (id) => { const [paper, year] = id.split('-'); return api.del(`${API_ENDPOINTS.TEACHER_PASTPAPERS}/${paper}/${year}`); }
  },
  {
    id: 'flashcards', label: 'Flashcards', icon: LayoutGrid, add: 'flashcard', kind: 'flashcard', url: API_ENDPOINTS.FLASHCARDS,
    select: b => b.data || [],
    toItem: s => ({ id: s._id, title: s.title, raw: s, path: [s.isTeacherStack ? 'Teacher stacks' : 'Student stacks'], meta: `${s.totalCards || s.cards?.length || 0} cards · by ${s.creatorName || 'student'}` }),
    remove: id => api.del(`${API_ENDPOINTS.FLASHCARDS}/${id}`)
  },
  { id: 'guide', label: 'Study guide', icon: NotebookText, add: null },
  { id: 'practical', label: 'Practical guidance', icon: ClipboardList, add: null },
  { id: 'samples', label: 'Free samples', icon: Gift, add: 'sample' },
  { id: 'site', label: 'Website content', icon: Star, add: null }
];

const ASSISTANT_TAB_FEATURE = { videos: 'videos', notes: 'notes', materials: 'materials', pastpapers: 'pastPapers', flashcards: 'flashcards', guide: 'guide', practical: 'guide' };

export default function Library() {
  const { tab } = useParams();
  const navigate = useNavigate();
  const { base, openModal, assistant, can } = useTeacher();
  const toast = useToast();
  const [importing, setImporting] = useState(false);
  // Assistants only get the tabs the teacher granted; site content and samples are the teacher's alone
  const tabs = TABS.filter(t => !assistant || (ASSISTANT_TAB_FEATURE[t.id] && can(ASSISTANT_TAB_FEATURE[t.id])));
  const current = tabs.find(t => t.id === tab);
  const canEdit = !assistant || can(ASSISTANT_TAB_FEATURE[tab], 'edit');
  if (!current) return <Navigate to={`${base}/library/${tabs[0]?.id || 'videos'}`} replace />;
  const addLabel = { videos: 'video', notes: 'note', materials: 'material', pastpapers: 'past papers', flashcards: 'stack', samples: 'sample' }[tab];

  // Adds the 13 revision stacks built from the study guide (already imported ones are skipped).
  const importChapters = async () => {
    setImporting(true);
    try {
      const res = await api.post(`${API_ENDPOINTS.FLASHCARDS}/import-chapters`, {});
      toast(res.message);
      announceChange('flashcard');
    } catch (err) {
      toast(apiError(err));
    } finally {
      setImporting(false);
    }
  };

  return (
    <>
      <PageHead
        title="Library"
        actions={(
          <>
            <button type="button" className="btn o" onClick={() => navigate(`${base}${previewPath(tab)}`)}><Ic as={Eye} />Preview as student</button>
            {current.add && canEdit && tab === 'flashcards' && <button type="button" className="btn o" onClick={importChapters} disabled={importing}><Ic as={Download} />{importing ? 'Importing…' : 'Import chapter flashcards'}</button>}
            {current.add && canEdit && <button type="button" className="btn p" onClick={() => openModal(current.add, current.addProps)}><Ic as={Plus} />Add {addLabel}</button>}
          </>
        )}
      />
      <Seg tabs={tabs.map(t => ({ id: t.id, label: t.label, icon: t.icon }))} value={tab} onChange={id => navigate(`${base}/library/${id}`)} label="Library sections" />
      <TabPanel value={tab} order={tabs.map(t => t.id)}>
        {tab === 'site' ? <SiteContent /> : tab === 'guide' ? <StudyGuideManager /> : tab === 'practical' ? <StudyGuideManager kind="practical" /> : tab === 'samples' ? <SamplesManager /> : <LibraryList key={tab} config={current} />}
      </TabPanel>
    </>
  );
}

function LibraryList({ config }) {
  const { base, openModal, assistant, can } = useTeacher();
  const canEdit = !assistant || can(ASSISTANT_TAB_FEATURE[config.id], 'edit');
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const wide = useMediaQuery('(min-width: 901px)');
  const res = useApi(config.url, config.select);
  useTeacherChange(config.kind, res.reload);
  const [path, setPath] = useState([]);
  const [q, setQ] = useState('');

  const items = useMemo(() => sortByPath((res.data || []).map(config.toItem)), [res.data, config]);
  const tree = useMemo(() => buildTree(items, path), [items, path]);
  const query = q.trim().toLowerCase();
  const shown = items.filter(it => inPath(it.path, path) && (!query || `${it.title} ${it.path.join(' ')}`.toLowerCase().includes(query)));

  if (res.loading && !res.data) return <Loading label={`Loading ${config.label.toLowerCase()}…`} />;
  if (res.error) return <ErrorNote error={res.error} onRetry={res.reload} />;

  const remove = async (it) => {
    if (!(await confirm({ title: `Delete “${it.title}”?`, confirmLabel: 'Delete' }))) return;
    try {
      await config.remove(it.id);
      toast('Deleted');
      res.reload();
    } catch (err) {
      toast(apiError(err));
    }
  };

  const edit = (it) => openModal(config.add, { [config.id === 'pastpapers' ? 'pastpaper' : { video: 'video', note: 'note', material: 'material', flashcard: 'stack' }[config.add]]: it.raw });
  const ItemIcon = config.icon;

  return (
    <div className="lib">
      <details className="treebox card" open={wide}>
        <summary><Ic as={Folder} />Browse by phase / chapter</summary>
        <div role="tree" aria-label={`${config.label} folders`}>
          <button type="button" role="treeitem" aria-selected={!path.length} className={`tn l0 ${path.length ? '' : 'on'}`} onClick={() => setPath([])}>
            <span>All {config.label.toLowerCase()}</span><em>{items.length}</em>
          </button>
          {tree.map(n => (
            <button type="button" role="treeitem" aria-selected={n.selected} key={n.key} className={`tn l${n.level} ${n.selected ? 'on' : ''}`} onClick={() => setPath(n.path)}>
              <span>{n.label}</span><em>{n.count}</em>
            </button>
          ))}
        </div>
      </details>
      <div>
        <div className="fbar">
          <SearchBox value={q} onChange={setQ} placeholder={`Search ${config.label.toLowerCase()}…`} style={{ margin: 0, flex: 1 }} />
          <span className="sub" aria-live="polite">{shown.length} of {items.length}</span>
        </div>
        <div className="card" style={{ padding: 8 }}>
          {!shown.length && <Empty icon={Search}>Nothing here. Try clearing the search or picking another folder.</Empty>}
          {shown.map(it => (
            <div className="lrow" key={it.id}>
              <span className="lic"><Ic as={ItemIcon} /></span>
              <div className="lmain">
                <b dangerouslySetInnerHTML={{ __html: highlight(it.title, query) }} />
                <small>{it.path.join(' › ')}{it.meta ? ` · ${it.meta}` : ''}</small>
              </div>
              {config.id === 'notes' && (it.link ? <span className="url"><Ic as={Link2} />prezi.com</span> : <span className="chip c-am">No link yet</span>)}
              {config.id === 'materials' && it.raw.fileName && (
                <button type="button" className="ib sm" aria-label={`Download ${it.title}`} onClick={() => downloadFile(`${API_ENDPOINTS.TEACHER.MATERIALS}/${it.id}/download`, it.raw.fileName).catch(() => toast("Couldn't download"))}><Ic as={Download} /></button>
              )}
              <div className="lact">
                <button type="button" className="ib sm" aria-label={`View ${it.title} as a student`} title="View as a student" onClick={() => navigate(`${base}${previewPath(config.id, it.id)}`)}><Ic as={Eye} /></button>
                {canEdit && <button type="button" className="ib sm" aria-label={`Edit ${it.title}`} onClick={() => edit(it)}><Ic as={Pencil} /></button>}
                {canEdit && <button type="button" className="ib sm dng" aria-label={`Delete ${it.title}`} onClick={() => remove(it)}><Ic as={Trash2} /></button>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SiteContent() {
  const toast = useToast();
  const confirm = useConfirm();
  const hof = useApi(API_ENDPOINTS.LEADERBOARD.HALL_OF_FAME, b => b.data?.entries || b.data?.hallOfFame || b.data || []);
  const stories = useApi(API_ENDPOINTS.LEADERBOARD.STORIES, b => b.data?.stories || b.data || []);
  const [h, setH] = useState({ name: '', year: '' });
  const [st, setSt] = useState({ name: '', country: '', text: '' });

  const addHof = async (e) => {
    e.preventDefault();
    if (!h.name.trim()) return toast('Enter a name');
    try {
      await api.post(API_ENDPOINTS.TEACHER.HALL_OF_FAME, { name: h.name.trim(), year: h.year.trim() || undefined });
      setH({ name: '', year: '' });
      hof.reload();
      toast('Added to Hall of Fame');
    } catch (err) { toast(apiError(err)); }
  };
  const addStory = async (e) => {
    e.preventDefault();
    if (!st.name.trim() || !st.text.trim()) return toast('Enter a name and the story');
    try {
      await api.post(API_ENDPOINTS.TEACHER.STORIES, { name: st.name.trim(), country: st.country.trim() || undefined, text: st.text.trim() });
      setSt({ name: '', country: '', text: '' });
      stories.reload();
      toast('Story added');
    } catch (err) { toast(apiError(err)); }
  };
  const del = async (kind, item) => {
    if (!(await confirm({ title: `Delete ${item.name}?`, confirmLabel: 'Delete' }))) return;
    try {
      await api.del(kind === 'hof' ? API_ENDPOINTS.TEACHER.HALL_OF_FAME_BY_ID(item._id) : API_ENDPOINTS.TEACHER.STORY_BY_ID(item._id));
      (kind === 'hof' ? hof : stories).reload();
    } catch (err) { toast(apiError(err)); }
  };

  const hofList = Array.isArray(hof.data) ? hof.data : [];
  const storyList = Array.isArray(stories.data) ? stories.data : [];

  return (
    <div className="g2e">
      <div className="card">
        <h3><Ic as={Trophy} />Hall of Fame<span className="chip c-gy" style={{ marginLeft: 6 }}>{hofList.length}</span></h3>
        <form className="inl" onSubmit={addHof}>
          <input className="inp" value={h.name} onChange={e => setH(x => ({ ...x, name: e.target.value }))} placeholder="Student name" aria-label="Student name" required />
          <input className="inp" value={h.year} onChange={e => setH(x => ({ ...x, year: e.target.value }))} placeholder="Year (e.g. 2026)" aria-label="Year" />
          <button className="btn p sm">Add</button>
        </form>
        {hofList.map(x => (
          <div className="lrow" key={x._id}>
            <span className="av" style={{ width: 36, height: 36, fontSize: '.75rem' }} aria-hidden="true">{initials(x.name)}</span>
            <div className="lmain"><b>{x.name}</b><small>{x.year ? `Class of ${x.year}` : '—'}</small></div>
            <div className="lact"><button type="button" className="ib sm dng" aria-label={`Delete ${x.name}`} onClick={() => del('hof', x)}><Ic as={Trash2} /></button></div>
          </div>
        ))}
      </div>
      <div className="card">
        <h3><Ic as={MessageSquare} />Student stories<span className="chip c-gy" style={{ marginLeft: 6 }}>{storyList.length}</span></h3>
        <form className="inl col" onSubmit={addStory}>
          <input className="inp" value={st.name} onChange={e => setSt(x => ({ ...x, name: e.target.value }))} placeholder="Student name" aria-label="Student name" required />
          <input className="inp" value={st.country} onChange={e => setSt(x => ({ ...x, country: e.target.value }))} placeholder="Country" aria-label="Country" />
          <textarea className="inp" rows={3} value={st.text} onChange={e => setSt(x => ({ ...x, text: e.target.value }))} placeholder="Story text" aria-label="Story" required />
          <button className="btn p sm" style={{ justifySelf: 'start' }}>Add</button>
        </form>
        {storyList.map(x => (
          <div className="lrow" style={{ alignItems: 'flex-start' }} key={x._id}>
            <span className="av" style={{ width: 36, height: 36, fontSize: '.75rem' }} aria-hidden="true">{initials(x.name)}</span>
            <div className="lmain"><b>{x.name} <small style={{ fontWeight: 400 }}>{x.country}</small></b><small className="wrap">{x.text}</small></div>
            <div className="lact"><button type="button" className="ib sm dng" aria-label={`Delete story by ${x.name}`} onClick={() => del('story', x)}><Ic as={Trash2} /></button></div>
          </div>
        ))}
      </div>
    </div>
  );
}
