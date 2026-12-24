// Handing in homework, shared by the Assignments tab and the upload inside the Practical Guidance.
const { notify, teacherIds } = require('./notifications');
const { createActivityFromEvent } = require('../controllers/activityController');

/** Marks `entry` (this student's row in assignment.assignedTo) as handed in, saves, and tells the teacher. */
async function recordSubmission({ assignment, entry, student, attachments, text = '' }) {
  const submissionDate = new Date();
  const isLate = submissionDate > assignment.dueDate;

  entry.status = 'submitted';
  entry.submissionDate = submissionDate;
  entry.isLate = isLate;
  entry.submission = { text, attachments };

  await assignment.save();

  teacherIds().then(ids => notify(ids, { type: 't_submission', title: `${student.firstName} ${student.lastName} submitted homework`, body: `${assignment.title}${isLate ? ' (late)' : ''}`, url: '/teacher-dashboard/work/submissions', dedupeKey: `sub:${assignment._id}:${student._id}:${submissionDate.getTime()}` }));

  await createActivityFromEvent({
    type: 'assignment_submission',
    title: 'Assignment Submitted',
    description: `${student.firstName} ${student.lastName} submitted assignment: ${assignment.title}`,
    studentId: student._id,
    relatedItemId: assignment._id,
    relatedItemModel: 'Assignment',
    metadata: { assignmentTitle: assignment.title, isLate, submissionDate, attachmentsCount: attachments.length },
    priority: isLate ? 'high' : 'medium'
  });

  return { submissionDate, isLate };
}

module.exports = { recordSubmission };
