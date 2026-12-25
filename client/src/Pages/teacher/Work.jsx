import React, { useEffect } from 'react';
import TabPanel from '../../components/portal/TabPanel';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BookOpen, ClipboardCheck, GraduationCap, FileBarChart, Plus, Trophy } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { useTeacherChange } from './modals/form';
import { Chips, Ic, PageHead, Seg } from '../../components/portal/kit';
import { useTeacher } from './TeacherPortal';
import Submissions from './work/Submissions';
import ClassifiedMarking from './work/ClassifiedMarking';
import Reports from './work/Reports';
import PracticalSubmissions from './work/PracticalSubmissions';
import QuizLibrary from '../quiz/QuizLibrary';
import '../../components/reports/reports.css';

const TABS = ['submissions', 'classified', 'quizzes', 'practicals', 'reports'];
const TAB_FEATURE = { submissions: 'submissions', classified: 'quizzes', quizzes: 'quizzes', practicals: 'submissions', reports: 'submissions' };

export default function Work() {
  const { tab } = useParams();
  const navigate = useNavigate();
  const { base, counts, openModal, can } = useTeacher();
  // Each tab is its own feature for assistants
  const allowed = TABS.filter(t => can(TAB_FEATURE[t]));
  const [params] = useSearchParams();
  // What is waiting, split between theory homework (first tab) and practical homework
  const waiting = useApi('/api/teacher/submissions?status=needs&limit=200', b => b.data?.submissions || []);
  const { reload } = waiting;
  useEffect(() => { reload(); }, [counts.needsGrading, reload]);
  useTeacherChange('assignment', reload);
  const count = (section) => (waiting.data || []).filter(r => r.assignment.section === section).length || '';
  // Old links to the separate Assignments tab
  if (tab === 'assignments') return <Navigate to={`${base}/work/submissions?${params}`} replace />;
  if (!allowed.includes(tab)) return <Navigate to={`${base}/work/${allowed[0] || 'submissions'}`} replace />;

  return (
    <>
      <PageHead
        title="Work"
        actions={(
          <>
            {can('quizzes', 'edit') && <button type="button" className="btn o" onClick={() => openModal('quiz')}><Ic as={GraduationCap} />Create quiz</button>}
            {can('homework', 'edit') && <button type="button" className="btn p" onClick={() => openModal('hw')}><Ic as={Plus} />Create H.W</button>}
          </>
        )}
      />
      <Seg
        tabs={[
          { id: 'submissions', label: 'Assignments', icon: ClipboardCheck, count: count('theory') },
          { id: 'classified', label: 'Classified', icon: BookOpen },
          { id: 'quizzes', label: 'Quizzes', icon: GraduationCap },
          { id: 'practicals', label: 'Practical Tasks', icon: Trophy, count: count('practical') },
          { id: 'reports', label: 'Weekly reports', icon: FileBarChart }
        ].filter(t => allowed.includes(t.id))}
        value={tab}
        onChange={id => navigate(`${base}/work/${id}`)}
        label="Work sections"
      />
      <TabPanel value={tab}>
        {tab === 'submissions' && <Submissions />}
        {tab === 'classified' && <ClassifiedMarking canEdit={can('quizzes', 'edit')} />}
        {tab === 'practicals' && <PracticalTasks waiting={(waiting.data || []).filter(r => r.assignment.section === 'practical' && !r.assignment.lesson?.kind).length} canEdit={can('submissions', 'edit')} />}
        {tab === 'quizzes' && <QuizLibrary canEdit={can('quizzes', 'edit')} />}
        {tab === 'reports' && <Reports />}
      </TabPanel>
    </>
  );
}

/** Guide and task hand-ins, plus homework that was set on a practical lesson. */
function PracticalTasks({ waiting, canEdit }) {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'homework' ? 'homework' : 'guides';
  return (
    <>
      {(waiting > 0 || view === 'homework') && <Chips items={[{ id: 'guides', label: 'Guides & tasks' }, { id: 'homework', label: 'Practical homework' }]} value={view} onChange={v => setParams(v === 'homework' ? { view: v } : {}, { replace: true })} label="Practical work" />}
      {view === 'homework' ? <Submissions section="practical" /> : <PracticalSubmissions canEdit={canEdit} />}
    </>
  );
}
