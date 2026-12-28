import type { Express, RequestHandler } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import {
  Assignment,
  Attendance,
  Audit,
  Course,
  CourseRegistration,
  Dissertation,
  Exam,
  ExamAttempt,
  Invoice,
  Lesson,
  Material,
  Notification,
  Programme,
  Role,
  School,
  Semester,
  SemesterConfig,
  Setting,
  Student,
  Submission,
  TranscriptRequest,
  ProfileChangeRequest,
  User,
} from './models.js';
import { gpa, grade, Scale } from './grading.js';
import { createNotification } from './notify.js';
import { optionalSafeUrlSchema, safeUrlSchema } from './validation.js';

const id = z.string().regex(/^[a-f0-9]{24}$/);
const text = z.string().trim().min(2).max(250);
const longText = z.string().trim().max(8000);

export function lms(app: Express, allow: (...r: Role[]) => RequestHandler) {
  const lecturerStaff = allow('Lecturer', 'Research Supervisor', 'Super Administrator', 'Administrator', 'Academic Director');
  const adminStaff = allow('Super Administrator', 'Administrator', 'Academic Director', 'Examination Officer');

  const log = (res: any, action: string, target: unknown, details = '') =>
    Audit.create({
      actor: res.locals.user.id,
      actorName: res.locals.user.name,
      actorRole: res.locals.user.role,
      action,
      target: String(target),
      details,
    });

  const getStudentForUser = async (user: any) =>
    Student.findOne({ $or: [{ userId: user.id }, { email: String(user.email || '').toLowerCase() }] });

  const assertLecturerCourse = async (user: any, courseId: string) => {
    const course: any = await Course.findById(courseId);
    if (!course) return null;
    if (['Super Administrator', 'Administrator', 'Academic Director'].includes(user.role)) return course;
    if (String(course.lecturerId) === String(user.id)) return course;
    return 'FORBIDDEN' as const;
  };

  // ==================== STUDENT PORTAL ====================
  app.get('/api/student/dashboard', allow('Student'), async (_req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    if (!stu) return void res.json({ student: null });
    const [programme, regs, sems, invoices, exams, notifs, activeSem] = await Promise.all([
      Programme.findById(String(stu.programme)).lean(),
      CourseRegistration.find({ studentId: stu._id }).lean(),
      Semester.find({ student: stu._id, status: 'Approved' }).sort({ number: 1 }).lean(),
      Invoice.find({ studentId: stu._id, status: { $in: ['Unpaid', 'Partial'] } }).lean(),
      Exam.find({ published: true }).lean(),
      Notification.find({ $or: [{ userId: res.locals.user.id }, { targetRole: 'Student' }, { targetRole: 'All' }] })
        .sort({ createdAt: -1 })
        .limit(8)
        .lean(),
      SemesterConfig.findOne({ current: true }).lean(),
    ]);
    const school: any = (programme as any)?.school ? await School.findById(String((programme as any).school)).lean() : null;
    const approvedCourseIds = (regs as any[]).filter((r) => r.status === 'Approved').map((r) => String(r.courseId));
    const [courses, assignments, submissions] = await Promise.all([
      approvedCourseIds.length ? Course.find({ _id: { $in: approvedCourseIds } }).lean() : Promise.resolve([]),
      approvedCourseIds.length ? Assignment.find({ courseId: { $in: approvedCourseIds } }).lean() : Promise.resolve([]),
      Submission.find({ studentId: stu._id }).lean(),
    ]);
    const submittedIds = new Set((submissions as any[]).map((s) => String(s.assignmentId)));
    const pendingAssignments = (assignments as any[]).filter((a) => !submittedIds.has(String(a._id)));
    const upcomingExams = (exams as any[]).filter((e) => approvedCourseIds.includes(String(e.courseId)));
    const allModules = (sems as any[]).flatMap((s) => s.modules || []);
    const earnedCredits = allModules.filter((m) => m.passed).reduce((s, m) => s + Number(m.credits || 0), 0);
    const cgpa = gpa(allModules);
    const latestSem: any = sems.length ? sems[sems.length - 1] : null;
    const outstandingFees = (invoices as any[]).reduce((s, inv) => s + Math.max(0, Number(inv.amount || 0) - Number(inv.amountPaid || 0)), 0);

    res.json({
      student: stu,
      programme,
      school,
      activeSem,
      enrolledCoursesCount: approvedCourseIds.length,
      courses,
      pendingAssignments,
      upcomingExams,
      latestSemester: latestSem,
      cgpa,
      earnedCredits,
      outstandingFees,
      notifications: notifs,
    });
  });

  app.get('/api/student/profile', allow('Student'), async (_req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    if (!stu) return void res.status(404).json({ error: 'Student profile not found' });
    const programme: any = await Programme.findById(String(stu.programme)).lean();
    const school: any = programme?.school ? await School.findById(String(programme.school)).lean() : null;
    const requests = await ProfileChangeRequest.find({ studentId: stu._id }).sort({ createdAt: -1 }).lean();
    res.json({ student: stu, programme, school, requests });
  });

  app.patch('/api/student/profile', allow('Student'), async (req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    if (!stu) return void res.status(404).json({ error: 'Student profile not found' });
    const b = z
      .object({
        phone: z.string().trim().max(40).optional(),
        address: z.string().trim().max(300).optional(),
        avatarUrl: optionalSafeUrlSchema,
        emergencyContactName: z.string().trim().max(150).optional(),
        emergencyContactPhone: z.string().trim().max(40).optional(),
        emergencyContactRelation: z.string().trim().max(60).optional(),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Invalid profile details' });
    const updated = await Student.findByIdAndUpdate(stu.id, b.data, { new: true });
    if (b.data.avatarUrl !== undefined || b.data.phone !== undefined) {
      await User.findByIdAndUpdate(res.locals.user.id, {
        ...(b.data.avatarUrl !== undefined ? { avatarUrl: b.data.avatarUrl } : {}),
        ...(b.data.phone !== undefined ? { phone: b.data.phone } : {}),
      });
    }
    res.json(updated);
  });

  app.post('/api/student/profile-change-request', allow('Student'), async (req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    if (!stu) return void res.status(404).json({ error: 'Student profile not found' });
    const b = z
      .object({
        name: z.string().trim().min(2).max(150).optional(),
        dob: z.string().date().optional(),
        nationality: z.string().trim().min(2).max(100).optional(),
        reason: z.string().trim().min(5).max(1000),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Provide the fields to update and a reason.' });
    const { reason, ...requestedFields } = b.data;
    if (!Object.keys(requestedFields).length) return void res.status(400).json({ error: 'Specify at least one field to change.' });
    const pr = await ProfileChangeRequest.create({
      studentId: stu._id,
      userId: res.locals.user.id,
      studentName: stu.name,
      requestedFields,
      reason,
      status: 'Pending',
    });
    await log(res, 'request-profile-change', pr.id);
    res.status(201).json(pr);
  });

  // Course Registration
  app.get('/api/student/courses/available', allow('Student'), async (_req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    if (!stu) return void res.json([]);
    const [courses, regs, activeSem] = await Promise.all([
      Course.find({ active: true }).sort('code').lean(),
      CourseRegistration.find({ studentId: stu._id }).lean(),
      SemesterConfig.findOne({ current: true }).lean(),
    ]);
    res.json({ courses, registrations: regs, activeSem });
  });

  app.post('/api/student/registrations', allow('Student'), async (req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    if (!stu) return void res.status(404).json({ error: 'Student record not found' });
    const b = z.object({ courseId: id, academicYear: text.optional(), semesterNumber: z.coerce.number().int().positive().optional() }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Invalid course selection' });
    const course: any = await Course.findById(b.data.courseId);
    if (!course || !course.active) return void res.status(404).json({ error: 'Course not available' });
    const activeSem: any = await SemesterConfig.findOne({ current: true });
    if (activeSem && activeSem.registrationOpen === false) return void res.status(400).json({ error: 'Course registration window is currently closed' });

    const existing = await CourseRegistration.exists({ studentId: stu._id, courseId: course._id, status: { $in: ['Draft', 'Submitted', 'Approved'] } });
    if (existing) return void res.status(409).json({ error: 'You have already registered or drafted this course.' });

    const currentEnrolled = await CourseRegistration.countDocuments({ courseId: course._id, status: { $in: ['Submitted', 'Approved'] } });
    if (currentEnrolled >= Number(course.maxCapacity || 100)) return void res.status(400).json({ error: 'Course capacity reached' });

    const reg = await CourseRegistration.create({
      studentId: stu._id,
      courseId: course._id,
      academicYear: b.data.academicYear || activeSem?.academicYear || '2026/2027',
      semesterNumber: b.data.semesterNumber || activeSem?.number || 1,
      status: 'Draft',
    });
    res.status(201).json(reg);
  });

  app.delete('/api/student/registrations/:id', allow('Student'), async (req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    const targetId = String(req.params.id);
    if (!stu || !id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid registration' });
    const reg: any = await CourseRegistration.findById(targetId);
    if (!reg || String(reg.studentId) !== String(stu._id) || reg.status !== 'Draft') {
      return void res.status(400).json({ error: 'Only draft registrations can be dropped' });
    }
    await CourseRegistration.deleteOne({ _id: reg._id });
    res.json({ ok: true });
  });

  app.post('/api/student/registrations/submit', allow('Student'), async (_req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    if (!stu) return void res.status(404).json({ error: 'Student not found' });
    const drafts: any[] = await CourseRegistration.find({ studentId: stu._id, status: 'Draft' });
    if (!drafts.length) return void res.status(400).json({ error: 'No draft courses to submit' });
    await CourseRegistration.updateMany({ studentId: stu._id, status: 'Draft' }, { status: 'Submitted', submittedAt: new Date().toISOString() });
    await log(res, 'submit-course-registration', stu.id, `${drafts.length} courses`);
    res.json({ ok: true, count: drafts.length });
  });

  // Student LMS (Courses, Lessons, Materials, Assignments, Attendance)
  app.get('/api/student/lms', allow('Student'), async (_req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    if (!stu) return void res.json({ courses: [] });
    const regs: any[] = await CourseRegistration.find({ studentId: stu._id, status: 'Approved' }).lean();
    const courseIds = regs.map((r) => String(r.courseId));
    if (!courseIds.length) return void res.json({ courses: [] });

    const [courses, lessons, materials, assignments, submissions, attendance, announcements]: any[] = await Promise.all([
      Course.find({ _id: { $in: courseIds } }).lean(),
      Lesson.find({ courseId: { $in: courseIds }, published: true }).sort({ weekNumber: 1 }).lean(),
      Material.find({ courseId: { $in: courseIds } }).sort({ createdAt: -1 }).lean(),
      Assignment.find({ courseId: { $in: courseIds } }).sort({ dueDate: 1 }).lean(),
      Submission.find({ studentId: stu._id }).lean(),
      Attendance.find({ courseId: { $in: courseIds } }).sort({ date: -1 }).lean(),
      Notification.find({ category: 'Course', link: { $in: courseIds } }).sort({ createdAt: -1 }).lean(),
    ]);

    res.json({
      studentId: stu.id,
      courses: courses.map((c: any) => {
        const cLessons = lessons.filter((l: any) => String(l.courseId) === String(c._id));
        const completedCount = cLessons.filter((l: any) => (l.completedBy || []).includes(String(stu._id))).length;
        const cAttendance = attendance.filter((a: any) => String(a.courseId) === String(c._id));
        const myAtt = cAttendance
          .map((a: any) => {
            const rec = (a.records || []).find((r: any) => String(r.studentId) === String(stu._id));
            return rec ? { date: a.date, topic: a.topic, status: rec.status } : null;
          })
          .filter(Boolean);
        return {
          ...c,
          progress: cLessons.length ? Math.round((100 * completedCount) / cLessons.length) : 0,
          lessons: cLessons.map((l: any) => ({ ...l, completed: (l.completedBy || []).includes(String(stu._id)) })),
          materials: materials.filter((m: any) => String(m.courseId) === String(c._id)),
          assignments: assignments
            .filter((a: any) => String(a.courseId) === String(c._id))
            .map((a: any) => ({
              ...a,
              submission: submissions.find((s: any) => String(s.assignmentId) === String(a._id)) || null,
            })),
          attendance: myAtt,
          announcements: announcements.filter((n: any) => n.link === String(c._id)),
        };
      }),
    });
  });

  app.post('/api/student/lessons/:id/complete', allow('Student'), async (req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    const targetId = String(req.params.id);
    if (!stu || !id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid lesson' });
    const lesson: any = await Lesson.findById(targetId);
    if (!lesson) return void res.status(404).json({ error: 'Lesson not found' });
    const enrolled = await CourseRegistration.exists({ studentId: stu._id, courseId: lesson.courseId, status: 'Approved' });
    if (!enrolled) return void res.status(403).json({ error: 'You are not enrolled in this course' });
    const list: string[] = Array.isArray(lesson.completedBy) ? [...lesson.completedBy] : [];
    const idx = list.indexOf(String(stu._id));
    if (idx === -1) list.push(String(stu._id));
    else list.splice(idx, 1);
    lesson.set('completedBy', list);
    await lesson.save();
    res.json({ completed: idx === -1 });
  });

  app.post('/api/student/assignments/:id/submit', allow('Student'), async (req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    const targetId = String(req.params.id);
    if (!stu || !id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid assignment' });
    const b = z.object({ content: z.string().trim().min(5).max(10000), fileUrl: optionalSafeUrlSchema }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Enter your submission text (5+ characters).' });
    const asg: any = await Assignment.findById(targetId);
    if (!asg) return void res.status(404).json({ error: 'Assignment not found' });
    const enrolled = await CourseRegistration.exists({ studentId: stu._id, courseId: asg.courseId, status: 'Approved' });
    if (!enrolled) return void res.status(403).json({ error: 'You are not enrolled in this course' });

    const sub = await Submission.findOneAndUpdate(
      { assignmentId: asg._id, studentId: stu._id },
      {
        assignmentId: asg._id,
        courseId: asg.courseId,
        studentId: stu._id,
        content: b.data.content,
        fileUrl: b.data.fileUrl || '',
        submittedAt: new Date().toISOString(),
        status: 'Submitted',
      },
      { upsert: true, new: true }
    );
    await log(res, 'submit-assignment', asg.id);
    res.json(sub);
  });

  // Student Online Examinations (secure: never leaks correctAnswer; enforces timer expiry)
  app.get('/api/student/exams', allow('Student'), async (_req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    if (!stu) return void res.json([]);
    const regs: any[] = await CourseRegistration.find({ studentId: stu._id, status: 'Approved' }).lean();
    const courseIds = regs.map((r) => String(r.courseId));
    if (!courseIds.length) return void res.json([]);
    const [exams, attempts, courses]: any[] = await Promise.all([
      Exam.find({ courseId: { $in: courseIds }, published: true }).sort({ startTime: 1 }).lean(),
      ExamAttempt.find({ studentId: stu._id }).lean(),
      Course.find({ _id: { $in: courseIds } }).lean(),
    ]);
    const cMap = new Map<string, any>(courses.map((c: any) => [String(c._id), c]));
    res.json(
      exams.map((ex: any) => {
        const attempt = attempts.find((a: any) => String(a.examId) === String(ex._id)) || null;
        return {
          _id: ex._id,
          id: String(ex._id),
          courseId: ex.courseId,
          courseCode: cMap.get(String(ex.courseId))?.code || '',
          courseTitle: cMap.get(String(ex.courseId))?.title || '',
          title: ex.title,
          instructions: ex.instructions,
          startTime: ex.startTime,
          endTime: ex.endTime,
          durationMinutes: ex.durationMinutes,
          maxMarks: ex.maxMarks,
          resultsReleased: ex.resultsReleased,
          questionCount: (ex.questions || []).length,
          attempt: attempt
            ? {
                _id: attempt._id,
                status: attempt.status,
                startedAt: attempt.startedAt,
                expiresAt: attempt.expiresAt,
                submittedAt: attempt.submittedAt,
                autoSubmitted: attempt.autoSubmitted,
                totalScore: ex.resultsReleased ? attempt.totalScore : undefined,
                objectiveScore: ex.resultsReleased ? attempt.objectiveScore : undefined,
                theoryScore: ex.resultsReleased ? attempt.theoryScore : undefined,
                feedback: ex.resultsReleased ? attempt.feedback : undefined,
              }
            : null,
        };
      })
    );
  });

  const finalizeAttempt = async (exam: any, attempt: any, answers: { questionId: string; answer: string }[], autoSubmitted: boolean) => {
    let objectiveScore = 0;
    for (const q of exam.questions || []) {
      if (q.type === 'objective') {
        const ans = answers.find((a) => a.questionId === q.id);
        if (ans && String(ans.answer).trim().toLowerCase() === String(q.correctAnswer || '').trim().toLowerCase()) {
          objectiveScore += Number(q.marks || 0);
        }
      }
    }
    const hasTheory = (exam.questions || []).some((q: any) => q.type === 'theory');
    attempt.set({
      answers,
      objectiveScore,
      totalScore: objectiveScore + Number(attempt.theoryScore || 0),
      submittedAt: new Date().toISOString(),
      autoSubmitted,
      status: hasTheory ? 'Submitted' : 'Graded',
    });
    await attempt.save();
    return attempt;
  };

  app.post('/api/student/exams/:id/start', allow('Student'), async (req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    const targetId = String(req.params.id);
    if (!stu || !id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid exam' });
    const exam: any = await Exam.findById(targetId);
    if (!exam || !exam.published) return void res.status(404).json({ error: 'Examination not found or unavailable' });
    const enrolled = await CourseRegistration.exists({ studentId: stu._id, courseId: exam.courseId, status: 'Approved' });
    if (!enrolled) return void res.status(403).json({ error: 'You are not enrolled in this course' });

    let attempt: any = await ExamAttempt.findOne({ examId: exam._id, studentId: stu._id });
    if (attempt && attempt.status !== 'In Progress') {
      return void res.status(400).json({ error: 'You have already submitted this examination.' });
    }
    if (!attempt) {
      const now = Date.now();
      const expiresAt = new Date(now + Number(exam.durationMinutes || 60) * 60_000).toISOString();
      attempt = await ExamAttempt.create({
        examId: exam._id,
        courseId: exam.courseId,
        studentId: stu._id,
        startedAt: new Date(now).toISOString(),
        expiresAt,
        status: 'In Progress',
        answers: [],
      });
    } else if (Date.now() > Date.parse(attempt.expiresAt)) {
      await finalizeAttempt(exam, attempt, attempt.answers || [], true);
      return void res.status(400).json({ error: 'Examination time expired and your saved answers were auto-submitted.' });
    }

    res.json({
      attempt: { _id: attempt._id, startedAt: attempt.startedAt, expiresAt: attempt.expiresAt, answers: attempt.answers },
      questions: (exam.questions || []).map((q: any) => ({
        id: q.id,
        type: q.type,
        prompt: q.prompt,
        options: q.options || [],
        marks: q.marks,
      })),
    });
  });

  const sanitizeExamAnswers = (exam: any, rawAnswers: { questionId: string; answer: string }[]) => {
    const validIds = new Set<string>((exam.questions || []).map((q: any) => String(q.id)));
    const dedup = new Map<string, string>();
    for (const a of rawAnswers || []) {
      if (validIds.has(String(a.questionId))) {
        dedup.set(String(a.questionId), String(a.answer ?? ''));
      }
    }
    return [...dedup.entries()].map(([questionId, answer]) => ({ questionId, answer }));
  };

  app.post('/api/student/exams/:id/save', allow('Student'), async (req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    const targetId = String(req.params.id);
    if (!stu || !id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid exam' });
    const b = z.object({ answers: z.array(z.object({ questionId: z.string().max(64), answer: z.string().max(10000) })).max(300) }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Invalid answer payload' });
    const exam: any = await Exam.findById(targetId);
    const attempt: any = await ExamAttempt.findOne({ examId: targetId, studentId: stu._id });
    if (!exam || !attempt || attempt.status !== 'In Progress') return void res.status(400).json({ error: 'No active attempt' });
    const cleanAnswers = sanitizeExamAnswers(exam, b.data.answers);

    if (Date.now() > Date.parse(attempt.expiresAt)) {
      await finalizeAttempt(exam, attempt, cleanAnswers, true);
      return void res.json({ autoSubmitted: true, status: attempt.status });
    }
    attempt.set('answers', cleanAnswers);
    await attempt.save();
    res.json({ saved: true, autoSubmitted: false });
  });

  app.post('/api/student/exams/:id/submit', allow('Student'), async (req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    const targetId = String(req.params.id);
    if (!stu || !id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid exam' });
    const b = z.object({ answers: z.array(z.object({ questionId: z.string().max(64), answer: z.string().max(10000) })).max(300) }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Invalid answer payload' });
    const exam: any = await Exam.findById(targetId);
    const attempt: any = await ExamAttempt.findOne({ examId: targetId, studentId: stu._id });
    if (!exam || !attempt || attempt.status !== 'In Progress') return void res.status(400).json({ error: 'No active attempt' });
    const cleanAnswers = sanitizeExamAnswers(exam, b.data.answers);

    const expired = Date.now() > Date.parse(attempt.expiresAt);
    await finalizeAttempt(exam, attempt, cleanAnswers, expired);
    await log(res, 'submit-exam', exam.id);
    res.json({ ok: true, status: attempt.status, autoSubmitted: expired });
  });

  // Student Dissertation & Research
  app.get('/api/student/dissertation', allow('Student'), async (_req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    if (!stu) return void res.json(null);
    res.json(await Dissertation.findOne({ studentId: stu._id }));
  });

  app.post('/api/student/dissertation', allow('Student'), async (req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    if (!stu) return void res.status(404).json({ error: 'Student not found' });
    const b = z.object({ title: text, areaOfResearch: text, proposalSummary: z.string().trim().min(20).max(5000) }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Provide dissertation title, research area, and proposal summary (20+ chars).' });
    let diss: any = await Dissertation.findOne({ studentId: stu._id });
    if (diss) {
      diss.set(b.data);
      await diss.save();
    } else {
      diss = await Dissertation.create({
        studentId: stu._id,
        ...b.data,
        status: 'Topic Submitted',
        milestones: [
          { id: 'm1', title: 'Proposal & Literature Review', dueDate: '', status: 'In Progress', updatedAt: new Date().toISOString() },
          { id: 'm2', title: 'Methodology & Ethics Clearance', dueDate: '', status: 'Pending', updatedAt: new Date().toISOString() },
          { id: 'm3', title: 'Data Analysis & Draft Chapters', dueDate: '', status: 'Pending', updatedAt: new Date().toISOString() },
          { id: 'm4', title: 'Final Dissertation Submission', dueDate: '', status: 'Pending', updatedAt: new Date().toISOString() },
        ],
      });
    }
    await log(res, 'submit-dissertation-topic', diss.id);
    res.status(201).json(diss);
  });

  app.post('/api/student/dissertation/document', allow('Student'), async (req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    if (!stu) return void res.status(404).json({ error: 'Student not found' });
    const b = z.object({ title: text, url: safeUrlSchema.refine((v) => v.length > 0, { message: 'URL required' }), isFinal: z.boolean().optional() }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Provide document title and uploaded file URL.' });
    const diss: any = await Dissertation.findOne({ studentId: stu._id });
    if (!diss) return void res.status(404).json({ error: 'Submit your dissertation topic first.' });
    const docEntry = { title: b.data.title, url: b.data.url, uploadedAt: new Date().toISOString(), uploadedBy: stu.name };
    const patch: any = { $push: { documents: docEntry } };
    if (b.data.isFinal) {
      patch.$set = { finalDocumentUrl: b.data.url, finalSubmittedAt: new Date().toISOString(), status: 'Final Submitted' };
    }
    const updated = await Dissertation.findByIdAndUpdate(diss.id, patch, { new: true });
    res.json(updated);
  });

  // Student Transcript Requests
  app.get('/api/student/transcript-requests', allow('Student'), async (_req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    if (!stu) return void res.json([]);
    res.json(await TranscriptRequest.find({ studentId: stu._id }).sort({ createdAt: -1 }));
  });

  app.post('/api/student/transcript-requests', allow('Student'), async (req, res) => {
    const stu: any = await getStudentForUser(res.locals.user);
    if (!stu) return void res.status(404).json({ error: 'Student not found' });
    const b = z.object({ purpose: text, deliveryType: z.enum(['Digital PDF', 'Official Seal Copy']).default('Digital PDF') }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Specify purpose for transcript request' });
    const tr = await TranscriptRequest.create({ studentId: stu._id, userId: res.locals.user.id, ...b.data, status: 'Pending' });
    await log(res, 'request-transcript', tr.id);
    res.status(201).json(tr);
  });

  // ==================== LECTURER PORTAL ====================
  app.get('/api/lecturer/dashboard', lecturerStaff, async (_req, res) => {
    const filter = ['Super Administrator', 'Administrator', 'Academic Director'].includes(res.locals.user.role)
      ? {}
      : { lecturerId: res.locals.user.id };
    const courses: any[] = await Course.find(filter).sort('code').lean();
    const courseIds = courses.map((c) => String(c._id));
    const [regs, assignments, submissions, exams, attempts, dissertations, notifs]: any[] = await Promise.all([
      courseIds.length ? CourseRegistration.find({ courseId: { $in: courseIds }, status: 'Approved' }).lean() : Promise.resolve([]),
      courseIds.length ? Assignment.find({ courseId: { $in: courseIds } }).lean() : Promise.resolve([]),
      courseIds.length ? Submission.find({ courseId: { $in: courseIds } }).sort({ submittedAt: -1 }).lean() : Promise.resolve([]),
      courseIds.length ? Exam.find({ courseId: { $in: courseIds } }).lean() : Promise.resolve([]),
      courseIds.length ? ExamAttempt.find({ courseId: { $in: courseIds }, status: 'Submitted' }).lean() : Promise.resolve([]),
      Dissertation.find({ supervisorId: res.locals.user.id }).lean(),
      Notification.find({ $or: [{ userId: res.locals.user.id }, { targetRole: 'Lecturer' }, { targetRole: 'All' }] })
        .sort({ createdAt: -1 })
        .limit(8)
        .lean(),
    ]);
    const ungradedSubmissions = submissions.filter((s: any) => s.status !== 'Graded');
    const gradedSubmissions = submissions.filter((s: any) => s.status === 'Graded' && s.marks != null);
    const avgScore = gradedSubmissions.length
      ? Math.round(gradedSubmissions.reduce((acc: number, s: any) => acc + Number(s.marks || 0), 0) / gradedSubmissions.length)
      : 0;

    res.json({
      courses,
      totalStudents: new Set(regs.map((r: any) => String(r.studentId))).size,
      totalAssignments: assignments.length,
      pendingMarkingCount: ungradedSubmissions.length + attempts.length,
      avgScore,
      recentSubmissions: submissions.slice(0, 8),
      exams,
      dissertationCount: dissertations.length,
      notifications: notifs,
    });
  });

  app.get('/api/lecturer/courses', lecturerStaff, async (_req, res) => {
    const filter = ['Super Administrator', 'Administrator', 'Academic Director'].includes(res.locals.user.role)
      ? {}
      : { lecturerId: res.locals.user.id };
    const courses: any[] = await Course.find(filter).sort('code').lean();
    const courseIds = courses.map((c) => String(c._id));
    const [lessons, materials, assignments, regs, exams]: any[] = await Promise.all([
      courseIds.length ? Lesson.find({ courseId: { $in: courseIds } }).sort({ weekNumber: 1 }).lean() : Promise.resolve([]),
      courseIds.length ? Material.find({ courseId: { $in: courseIds } }).sort({ createdAt: -1 }).lean() : Promise.resolve([]),
      courseIds.length ? Assignment.find({ courseId: { $in: courseIds } }).sort({ dueDate: 1 }).lean() : Promise.resolve([]),
      courseIds.length ? CourseRegistration.find({ courseId: { $in: courseIds }, status: 'Approved' }).lean() : Promise.resolve([]),
      courseIds.length ? Exam.find({ courseId: { $in: courseIds } }).lean() : Promise.resolve([]),
    ]);
    res.json(
      courses.map((c: any) => ({
        ...c,
        studentCount: regs.filter((r: any) => String(r.courseId) === String(c._id)).length,
        lessons: lessons.filter((l: any) => String(l.courseId) === String(c._id)),
        materials: materials.filter((m: any) => String(m.courseId) === String(c._id)),
        assignments: assignments.filter((a: any) => String(a.courseId) === String(c._id)),
        exams: exams.filter((e: any) => String(e.courseId) === String(c._id)),
      }))
    );
  });

  app.get('/api/lecturer/courses/:id/students', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid course' });
    const course = await assertLecturerCourse(res.locals.user, targetId);
    if (!course) return void res.status(404).json({ error: 'Course not found' });
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'You are not assigned to this course' });

    const regs: any[] = await CourseRegistration.find({ courseId: course._id, status: 'Approved' }).lean();
    const stuIds = regs.map((r) => String(r.studentId));
    const [students, submissions, attendance, lessons, semesters]: any[] = await Promise.all([
      stuIds.length ? Student.find({ _id: { $in: stuIds } }).sort('name').lean() : Promise.resolve([]),
      Submission.find({ courseId: course._id }).lean(),
      Attendance.find({ courseId: course._id }).lean(),
      Lesson.find({ courseId: course._id }).lean(),
      stuIds.length ? Semester.find({ student: { $in: stuIds } }).lean() : Promise.resolve([]),
    ]);

    res.json(
      students.map((st: any) => {
        const mySubs = submissions.filter((s: any) => String(s.studentId) === String(st._id));
        const gradedSubs = mySubs.filter((s: any) => s.marks != null);
        const avgAsg = gradedSubs.length ? Math.round(gradedSubs.reduce((a: number, s: any) => a + Number(s.marks), 0) / gradedSubs.length) : null;
        const attTotal = attendance.length;
        const attPresent = attendance.filter((a: any) =>
          (a.records || []).some((r: any) => String(r.studentId) === String(st._id) && ['Present', 'Late'].includes(r.status))
        ).length;
        const completedLessons = lessons.filter((l: any) => (l.completedBy || []).includes(String(st._id))).length;
        const semRecord = semesters.find(
          (sem: any) => String(sem.student) === String(st._id) && (sem.modules || []).some((m: any) => m.code === course.code)
        );
        const modResult = semRecord?.modules?.find((m: any) => m.code === course.code) || null;
        return {
          ...st,
          submissionsCount: mySubs.length,
          avgAssignmentScore: avgAsg,
          attendanceRate: attTotal ? Math.round((100 * attPresent) / attTotal) : 100,
          lessonProgress: lessons.length ? Math.round((100 * completedLessons) / lessons.length) : 0,
          semesterStatus: semRecord?.status || 'Not Entered',
          moduleResult: modResult,
        };
      })
    );
  });

  app.post('/api/lecturer/courses/:id/lessons', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid course' });
    const course = await assertLecturerCourse(res.locals.user, targetId);
    if (!course) return void res.status(404).json({ error: 'Course not found' });
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'You are not assigned to this course' });
    const b = z.object({ weekNumber: z.coerce.number().int().positive().max(52), title: text, summary: longText.optional(), content: longText }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Provide week number, title, and lesson content' });
    const lesson = await Lesson.create({ courseId: course._id, ...b.data, published: true });
    res.status(201).json(lesson);
  });

  app.delete('/api/lecturer/lessons/:id', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid lesson' });
    const lesson: any = await Lesson.findById(targetId);
    if (!lesson) return void res.status(404).json({ error: 'Lesson not found' });
    const course = await assertLecturerCourse(res.locals.user, String(lesson.courseId));
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'Not authorised' });
    await Lesson.deleteOne({ _id: lesson._id });
    res.json({ ok: true });
  });

  app.post('/api/lecturer/courses/:id/materials', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid course' });
    const course = await assertLecturerCourse(res.locals.user, targetId);
    if (!course) return void res.status(404).json({ error: 'Course not found' });
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'You are not assigned to this course' });
    const b = z
      .object({
        title: text,
        type: z.enum(['Lecture Notes', 'PDF', 'Video', 'Resource']),
        description: longText.optional(),
        fileUrl: optionalSafeUrlSchema,
        externalUrl: optionalSafeUrlSchema,
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Provide material title and type' });
    const mat = await Material.create({ courseId: course._id, ...b.data, uploadedBy: res.locals.user.id });
    res.status(201).json(mat);
  });

  app.delete('/api/lecturer/materials/:id', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid material' });
    const mat: any = await Material.findById(targetId);
    if (!mat) return void res.status(404).json({ error: 'Material not found' });
    const course = await assertLecturerCourse(res.locals.user, String(mat.courseId));
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'Not authorised' });
    await Material.deleteOne({ _id: mat._id });
    res.json({ ok: true });
  });

  app.post('/api/lecturer/courses/:id/assignments', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid course' });
    const course = await assertLecturerCourse(res.locals.user, targetId);
    if (!course) return void res.status(404).json({ error: 'Course not found' });
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'You are not assigned to this course' });
    const b = z
      .object({
        title: text,
        description: longText,
        dueDate: z.string().date(),
        maxMarks: z.coerce.number().positive().max(1000).default(100),
        attachmentUrl: optionalSafeUrlSchema,
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Check assignment title, description, and due date' });
    const asg = await Assignment.create({ courseId: course._id, ...b.data, createdBy: res.locals.user.id });
    res.status(201).json(asg);
  });

  app.get('/api/lecturer/assignments/:id/submissions', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid assignment' });
    const asg: any = await Assignment.findById(targetId);
    if (!asg) return void res.status(404).json({ error: 'Assignment not found' });
    const course = await assertLecturerCourse(res.locals.user, String(asg.courseId));
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'Not authorised' });
    const [subs, students]: any[] = await Promise.all([Submission.find({ assignmentId: asg._id }).lean(), Student.find().lean()]);
    const sMap = new Map<string, any>(students.map((s: any) => [String(s._id), s]));
    res.json(
      subs.map((s: any) => ({
        ...s,
        studentName: sMap.get(String(s.studentId))?.name || 'Student',
        studentCode: sMap.get(String(s.studentId))?.studentId || '',
      }))
    );
  });

  app.post('/api/lecturer/submissions/:id/grade', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid submission' });
    const sub: any = await Submission.findById(targetId);
    if (!sub) return void res.status(404).json({ error: 'Submission not found' });
    const course = await assertLecturerCourse(res.locals.user, String(sub.courseId));
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'Not authorised' });
    const b = z.object({ marks: z.coerce.number().min(0).max(1000), feedback: longText.optional() }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Invalid marks' });
    const updated = await Submission.findByIdAndUpdate(
      sub.id,
      { marks: b.data.marks, feedback: b.data.feedback || '', gradedBy: res.locals.user.id, gradedAt: new Date().toISOString(), status: 'Graded' },
      { new: true }
    );
    await log(res, 'grade-assignment', sub.id);
    res.json(updated);
  });

  // Attendance
  app.get('/api/lecturer/courses/:id/attendance', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid course' });
    const course = await assertLecturerCourse(res.locals.user, targetId);
    if (!course) return void res.status(404).json({ error: 'Course not found' });
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'Not authorised' });
    res.json(await Attendance.find({ courseId: course._id }).sort({ date: -1 }));
  });

  app.post('/api/lecturer/courses/:id/attendance', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid course' });
    const course = await assertLecturerCourse(res.locals.user, targetId);
    if (!course) return void res.status(404).json({ error: 'Course not found' });
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'Not authorised' });
    const b = z
      .object({
        date: z.string().date(),
        topic: text,
        records: z.array(z.object({ studentId: id, studentName: z.string().optional(), status: z.enum(['Present', 'Absent', 'Late', 'Excused']) })),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Check attendance date, topic, and records' });
    const regs: any[] = await CourseRegistration.find({ courseId: String(course._id), status: 'Approved' }).lean();
    const enrolledIds = new Set(regs.map((r) => String(r.studentId)));
    const unauthorized = b.data.records.find((r) => !enrolledIds.has(String(r.studentId)));
    if (unauthorized) {
      return void res.status(400).json({ error: 'Attendance can only be recorded for students enrolled in this course.' });
    }
    const att = await Attendance.create({ courseId: course._id, ...b.data, recordedBy: res.locals.user.id });
    res.status(201).json(att);
  });

  // Lecturer Exams & Question Management
  app.get('/api/lecturer/courses/:id/exams', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid course' });
    const course = await assertLecturerCourse(res.locals.user, targetId);
    if (!course) return void res.status(404).json({ error: 'Course not found' });
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'Not authorised' });
    res.json(await Exam.find({ courseId: course._id }).sort({ createdAt: -1 }));
  });

  app.post('/api/lecturer/courses/:id/exams', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid course' });
    const course = await assertLecturerCourse(res.locals.user, targetId);
    if (!course) return void res.status(404).json({ error: 'Course not found' });
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'Not authorised' });
    const b = z
      .object({
        title: text,
        instructions: longText.optional(),
        startTime: z.string().min(4),
        endTime: z.string().min(4),
        durationMinutes: z.coerce.number().int().positive().max(360),
        published: z.boolean().default(true),
        questions: z
          .array(
            z.object({
              type: z.enum(['objective', 'theory']),
              prompt: z.string().trim().min(3),
              options: z.array(z.string()).optional(),
              correctAnswer: z.string().optional(),
              marks: z.coerce.number().positive().max(100),
            })
          )
          .min(1),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Check exam title, duration, and questions' });
    const questions = b.data.questions.map((q) => ({ ...q, id: randomBytes(6).toString('hex') }));
    const maxMarks = questions.reduce((s, q) => s + q.marks, 0);
    const exam = await Exam.create({
      courseId: course._id,
      ...b.data,
      questions,
      maxMarks,
      resultsReleased: false,
      createdBy: res.locals.user.id,
    });
    await log(res, 'create-exam', exam.id, exam.title);
    res.status(201).json(exam);
  });

  app.get('/api/lecturer/exams/:id/attempts', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid exam' });
    const exam: any = await Exam.findById(targetId);
    if (!exam) return void res.status(404).json({ error: 'Exam not found' });
    const course = await assertLecturerCourse(res.locals.user, String(exam.courseId));
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'Not authorised' });
    const [attempts, students]: any[] = await Promise.all([ExamAttempt.find({ examId: exam._id }).lean(), Student.find().lean()]);
    const sMap = new Map<string, any>(students.map((s: any) => [String(s._id), s]));
    res.json({
      exam,
      attempts: attempts.map((a: any) => ({
        ...a,
        studentName: sMap.get(String(a.studentId))?.name || 'Student',
        studentCode: sMap.get(String(a.studentId))?.studentId || '',
      })),
    });
  });

  app.post('/api/lecturer/exam-attempts/:id/grade', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid attempt' });
    const attempt: any = await ExamAttempt.findById(targetId);
    if (!attempt) return void res.status(404).json({ error: 'Attempt not found' });
    const course = await assertLecturerCourse(res.locals.user, String(attempt.courseId));
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'Not authorised' });
    const exam: any = await Exam.findById(String(attempt.examId));
    const maxTheoryMarks = (exam?.questions || [])
      .filter((q: any) => q.type === 'theory')
      .reduce((sum: number, q: any) => sum + Number(q.marks || 0), 0);
    const b = z.object({ theoryScore: z.coerce.number().finite().min(0).max(maxTheoryMarks), feedback: longText.optional() }).safeParse(req.body);
    if (!b.success) {
      const msg =
        maxTheoryMarks === 0
          ? 'This exam contains only objective questions; theory score must be 0.'
          : `Theory score must be between 0 and ${maxTheoryMarks}.`;
      return void res.status(400).json({ error: msg });
    }
    const totalScore = Number(attempt.objectiveScore || 0) + b.data.theoryScore;
    const updated = await ExamAttempt.findByIdAndUpdate(
      attempt.id,
      { theoryScore: b.data.theoryScore, totalScore, feedback: b.data.feedback || '', status: 'Graded', gradedBy: res.locals.user.id },
      { new: true }
    );
    await log(res, 'grade-exam-attempt', attempt.id);
    res.json(updated);
  });

  // Lecturer enters marks & submits results for academic approval (cannot approve own submission!)
  app.post('/api/lecturer/courses/:id/results', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid course' });
    const course: any = await assertLecturerCourse(res.locals.user, targetId);
    if (!course) return void res.status(404).json({ error: 'Course not found' });
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'You are not assigned to this course' });

    const b = z
      .object({
        studentId: id,
        assignment: z.coerce.number().min(0).max(100),
        exam: z.coerce.number().min(0).max(100),
        submitForApproval: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Enter marks between 0 and 100' });

    const stu: any = await Student.findById(b.data.studentId);
    if (!stu) return void res.status(404).json({ error: 'Student not found' });
    const enrolled = await CourseRegistration.exists({
      studentId: String(stu._id),
      courseId: String(course._id),
      status: 'Approved',
    });
    if (!enrolled) return void res.status(403).json({ error: 'Student is not enrolled in this course' });

    const scale = ((await Setting.findById('scale')) as any)?.scale as Scale | undefined;
    if (!scale) return void res.status(400).json({ error: 'Institutional grading scale has not been configured' });
    const activeSem: any = await SemesterConfig.findOne({ current: true });
    const semNum = course.semesterNumber || activeSem?.number || 1;
    const ay = activeSem?.academicYear || '2026/2027';
    const startDate = activeSem?.startDate || '2026-09-07';
    const endDate = activeSem?.endDate || '2026-12-22';

    const GGI = 'Global Graduate Institute';
    let sem: any = await Semester.findOne({ student: b.data.studentId, institution: GGI, number: semNum });
    if (sem && sem.status === 'Approved') return void res.status(400).json({ error: 'This semester has already been officially approved' });

    const g = grade(scale, b.data.assignment, b.data.exam);
    const modEntry = {
      code: course.code,
      title: course.title,
      credits: course.credits,
      ...g,
      passed: g.final >= scale.passMark,
      enteredBy: res.locals.user.name,
      updatedAt: new Date().toISOString(),
    };

    if (!sem) {
      sem = await Semester.create({
        student: b.data.studentId,
        number: semNum,
        academicYear: ay,
        startDate,
        endDate,
        institution: GGI,
        status: b.data.submitForApproval ? 'Submitted' : 'Draft',
        submittedBy: res.locals.user.id,
        modules: [modEntry],
        gpa: gpa([modEntry]),
      });
    } else {
      const mods = [...(sem.modules || [])];
      const idx = mods.findIndex((m: any) => m.code === course.code);
      if (idx === -1) mods.push(modEntry);
      else mods[idx] = modEntry;
      sem.set({
        modules: mods,
        gpa: gpa(mods),
        submittedBy: res.locals.user.id,
        status: b.data.submitForApproval ? 'Submitted' : 'Draft',
      });
      await sem.save();
    }
    await log(res, b.data.submitForApproval ? 'lecturer-submit-results' : 'lecturer-save-draft-marks', sem.id, `${course.code} -> ${g.letter}`);
    res.json({ ok: true, result: modEntry, status: sem.status });
  });

  app.post('/api/lecturer/courses/:id/announcements', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid course' });
    const course: any = await assertLecturerCourse(res.locals.user, targetId);
    if (!course) return void res.status(404).json({ error: 'Course not found' });
    if (course === 'FORBIDDEN') return void res.status(403).json({ error: 'Not authorised' });
    const b = z.object({ title: text, message: longText }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Provide announcement title and message' });
    const regs: any[] = await CourseRegistration.find({ courseId: course._id, status: 'Approved' }).lean();
    const stuIds = regs.map((r) => String(r.studentId));
    const students: any[] = stuIds.length ? await Student.find({ _id: { $in: stuIds } }).lean() : [];
    // Course-level notification for LMS feed + individual student inbox
    await Notification.create({
      title: `[${course.code}] ${b.data.title}`,
      message: b.data.message,
      category: 'Course',
      link: String(course._id),
      createdBy: res.locals.user.id,
    });
    for (const st of students) {
      if (st.userId) {
        await createNotification({
          userId: String(st.userId),
          title: `[${course.code}] ${b.data.title}`,
          message: b.data.message,
          category: 'General',
          createdBy: res.locals.user.id,
        });
      }
    }
    res.status(201).json({ ok: true });
  });

  // Lecturer Dissertation Supervision
  app.get('/api/lecturer/dissertations', lecturerStaff, async (_req, res) => {
    const filter = ['Super Administrator', 'Administrator', 'Academic Director'].includes(res.locals.user.role)
      ? {}
      : { supervisorId: res.locals.user.id };
    const [list, students]: any[] = await Promise.all([Dissertation.find(filter).sort({ updatedAt: -1 }).lean(), Student.find().lean()]);
    const sMap = new Map<string, any>(students.map((s: any) => [String(s._id), s]));
    res.json(
      list.map((d: any) => ({
        ...d,
        studentName: sMap.get(String(d.studentId))?.name || 'Student',
        studentCode: sMap.get(String(d.studentId))?.studentId || '',
      }))
    );
  });

  app.post('/api/lecturer/dissertations/:id/review', lecturerStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid dissertation' });
    const diss: any = await Dissertation.findById(targetId);
    if (!diss) return void res.status(404).json({ error: 'Dissertation not found' });
    if (
      !['Super Administrator', 'Administrator', 'Academic Director'].includes(res.locals.user.role) &&
      String(diss.supervisorId) !== String(res.locals.user.id)
    ) {
      return void res.status(403).json({ error: 'You are not assigned as supervisor for this dissertation' });
    }
    const b = z
      .object({
        status: z.enum(['Topic Submitted', 'Approved', 'In Progress', 'Final Submitted', 'Completed', 'Revision Required']).optional(),
        feedbackMessage: z.string().trim().max(3000).optional(),
        milestoneId: z.string().optional(),
        milestoneStatus: z.enum(['Pending', 'In Progress', 'Completed']).optional(),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Invalid dissertation update' });
    if (b.data.status) diss.set('status', b.data.status);
    if (b.data.milestoneId && b.data.milestoneStatus) {
      const ms = (diss.milestones || []).map((m: any) =>
        m.id === b.data.milestoneId ? { ...m, status: b.data.milestoneStatus, updatedAt: new Date().toISOString() } : m
      );
      diss.set('milestones', ms);
    }
    if (b.data.feedbackMessage) {
      const fb = [...(diss.feedback || []), { authorName: res.locals.user.name, authorRole: res.locals.user.role, message: b.data.feedbackMessage, createdAt: new Date().toISOString() }];
      diss.set('feedback', fb);
    }
    await diss.save();
    await log(res, 'review-dissertation', diss.id);
    res.json(diss);
  });

  // Admin LMS, Exam Release, and Supervisor Assignment
  app.get('/api/admin/lms-overview', adminStaff, async (_req, res) => {
    const [courses, lessons, materials, assignments]: any[] = await Promise.all([
      Course.find().sort('code').lean(),
      Lesson.find().lean(),
      Material.find().lean(),
      Assignment.find().lean(),
    ]);
    res.json(
      courses.map((c: any) => ({
        ...c,
        lessonsCount: lessons.filter((l: any) => String(l.courseId) === String(c._id)).length,
        materialsCount: materials.filter((m: any) => String(m.courseId) === String(c._id)).length,
        assignmentsCount: assignments.filter((a: any) => String(a.courseId) === String(c._id)).length,
      }))
    );
  });

  app.get('/api/admin/exams', adminStaff, async (_req, res) => {
    const [exams, courses]: any[] = await Promise.all([Exam.find().sort({ createdAt: -1 }).lean(), Course.find().lean()]);
    const cMap = new Map<string, any>(courses.map((c: any) => [String(c._id), c]));
    res.json(exams.map((e: any) => ({ ...e, courseCode: cMap.get(String(e.courseId))?.code || '', courseTitle: cMap.get(String(e.courseId))?.title || '' })));
  });

  app.post('/api/admin/exams/:id/release-results', adminStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid exam' });
    const exam: any = await Exam.findByIdAndUpdate(targetId, { resultsReleased: true }, { new: true });
    if (!exam) return void res.status(404).json({ error: 'Exam not found' });
    await log(res, 'release-exam-results', exam.id, exam.title);
    res.json(exam);
  });

  app.get('/api/admin/dissertations', adminStaff, async (_req, res) => {
    const [list, students]: any[] = await Promise.all([Dissertation.find().sort({ updatedAt: -1 }).lean(), Student.find().lean()]);
    const sMap = new Map<string, any>(students.map((s: any) => [String(s._id), s]));
    res.json(list.map((d: any) => ({ ...d, studentName: sMap.get(String(d.studentId))?.name || 'Student', studentCode: sMap.get(String(d.studentId))?.studentId || '' })));
  });

  app.post('/api/admin/dissertations/:id/assign-supervisor', adminStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid dissertation' });
    const b = z.object({ supervisorId: id }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Select a valid supervisor' });
    const sup: any = await User.findById(b.data.supervisorId);
    if (!sup) return void res.status(404).json({ error: 'Supervisor user not found' });
    const diss = await Dissertation.findByIdAndUpdate(targetId, { supervisorId: sup._id, supervisorName: sup.name }, { new: true });
    if (!diss) return void res.status(404).json({ error: 'Dissertation not found' });
    await log(res, 'assign-dissertation-supervisor', diss.id, sup.name);
    res.json(diss);
  });
}
