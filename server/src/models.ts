import mongoose from 'mongoose';
import { createRepo } from './db.js';

const { Schema, model } = mongoose;

export const ROLES = [
  'Super Administrator',
  'Administrator',
  'President',
  'Academic Registrar',
  'Registrar',
  'Academic Director',
  'Dean',
  'Head of Department',
  'Lecturer',
  'Examination Officer',
  'Finance Officer',
  'Admissions Officer',
  'Quality Assurance Officer',
  'Research Supervisor',
  'Student',
  'Applicant',
] as const;

export type Role = (typeof ROLES)[number];

export const AWARD_LEVELS = [
  'Postgraduate Certificate',
  'Postgraduate Diploma',
  'Master of Arts',
  'Master of Science',
  'Master of Business Administration',
  'Master of Education',
  'Doctor of Philosophy',
] as const;

export const STUDY_MODES = ['Online Full-Time', 'Online Part-Time', 'Blended Executive', 'Research'] as const;

const ref = (name: string, required = true) => ({ type: Schema.Types.ObjectId, ref: name, required });

const UserModel = model(
  'User',
  new Schema(
    {
      name: { type: String, required: true, trim: true },
      email: { type: String, required: true, unique: true, lowercase: true, trim: true },
      passwordHash: { type: String, required: true },
      role: { type: String, enum: ROLES, required: true },
      active: { type: Boolean, default: true },
      inviteHash: String,
      inviteExpires: Date,
      mustChangePassword: { type: Boolean, default: false },
      sessionVersion: { type: Number, default: 0 },
      phone: { type: String, default: '' },
      bio: { type: String, default: '' },
      avatarUrl: { type: String, default: '' },
      department: { type: String, default: '' },
      qualifications: { type: String, default: '' },
      officeHours: { type: String, default: '' },
    },
    { timestamps: true }
  )
);

const AuditModel = model(
  'Audit',
  new Schema(
    {
      actor: { type: Schema.Types.ObjectId, ref: 'User' },
      actorName: String,
      actorRole: String,
      action: String,
      target: String,
      details: String,
    },
    { timestamps: true }
  )
);

const SchoolModel = model(
  'School',
  new Schema(
    {
      name: { type: String, required: true, unique: true, trim: true },
      code: { type: String, default: '', trim: true },
      deanName: { type: String, default: '' },
      description: { type: String, default: '' },
      active: { type: Boolean, default: true },
    },
    { timestamps: true }
  )
);

export interface AcademicEventItem {
  title: string;
  date: string;
  type: string;
  description: string;
}

export interface AcademicYearRecord {
  _id?: string;
  id?: string;
  name: string;
  startDate?: string;
  endDate?: string;
  current: boolean;
  events: AcademicEventItem[];
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export function normalizeAcademicEvent(ev: unknown): AcademicEventItem {
  if (typeof ev === 'string') {
    return {
      title: ev.trim() || 'Academic Event',
      date: '',
      type: 'Academic Event',
      description: '',
    };
  }
  const obj = ev && typeof ev === 'object' ? (ev as Record<string, unknown>) : {};
  return {
    title: String(obj.title ?? '').trim() || 'Academic Event',
    date: String(obj.date ?? '').trim(),
    type: String(obj.type ?? '').trim() || 'Academic Event',
    description: String(obj.description ?? '').trim(),
  };
}

const CurriculumItemSchema = new Schema(
  {
    code: String,
    title: String,
    credits: Number,
    semesterNumber: Number,
    core: { type: Boolean, default: true },
  },
  { _id: false }
);

const AcademicEventSchema = new Schema<AcademicEventItem>(
  {
    title: { type: String, required: true, trim: true },
    date: { type: String, default: '', trim: true },
    type: { type: String, default: 'Academic Event', trim: true },
    description: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const ProgrammeModel = model(
  'Programme',
  new Schema(
    {
      school: ref('School'),
      name: { type: String, required: true, unique: true, trim: true },
      code: { type: String, default: '', trim: true },
      awardLevel: { type: String, default: 'Master of Science' },
      description: { type: String, default: '' },
      admissionRequirements: { type: String, default: '' },
      duration: { type: String, default: '24 Months' },
      studyMode: { type: String, default: 'Online Full-Time' },
      semesters: { type: Number, default: 4 },
      credits: { type: Number, default: 120 },
      tuitionFee: { type: Number, default: 0 },
      currency: { type: String, default: 'USD' },
      imageUrl: { type: String, default: '' },
      curriculum: { type: [CurriculumItemSchema], default: [] },
      approvalReference: { type: String, default: '' },
      active: { type: Boolean, default: true },
    },
    { timestamps: true }
  )
);

const AcademicYearModel = model(
  'AcademicYear',
  new Schema(
    {
      name: { type: String, required: true, unique: true, trim: true },
      startDate: String,
      endDate: String,
      current: { type: Boolean, default: false },
      events: { type: [AcademicEventSchema], default: [] },
    },
    { timestamps: true }
  )
);

const SemesterConfigModel = model(
  'SemesterConfig',
  new Schema(
    {
      academicYear: { type: String, required: true },
      number: { type: Number, required: true },
      name: { type: String, required: true },
      startDate: String,
      endDate: String,
      registrationOpen: { type: Boolean, default: true },
      registrationDeadline: String,
      examPeriodStart: String,
      examPeriodEnd: String,
      current: { type: Boolean, default: false },
    },
    { timestamps: true }
  )
);

const CourseModel = model(
  'Course',
  new Schema(
    {
      code: { type: String, required: true, unique: true, trim: true },
      title: { type: String, required: true, trim: true },
      school: ref('School', false),
      programme: ref('Programme', false),
      semesterNumber: { type: Number, default: 1 },
      credits: { type: Number, default: 15 },
      description: { type: String, default: '' },
      lecturerId: { type: Schema.Types.ObjectId, ref: 'User' },
      lecturerName: { type: String, default: '' },
      schedule: { type: String, default: '' },
      roomOrLink: { type: String, default: '' },
      maxCapacity: { type: Number, default: 100 },
      active: { type: Boolean, default: true },
    },
    { timestamps: true }
  )
);

const StudentModel = model(
  'Student',
  new Schema(
    {
      studentId: { type: String, unique: true },
      userId: { type: Schema.Types.ObjectId, ref: 'User' },
      name: String,
      email: { type: String, unique: true, lowercase: true },
      dob: String,
      nationality: String,
      phone: { type: String, default: '' },
      address: { type: String, default: '' },
      avatarUrl: { type: String, default: '' },
      emergencyContactName: { type: String, default: '' },
      emergencyContactPhone: { type: String, default: '' },
      emergencyContactRelation: { type: String, default: '' },
      programme: ref('Programme'),
      admissionYear: Number,
      expectedYear: Number,
      status: { type: String, default: 'Active' },
    },
    { timestamps: true }
  )
);

const ProfileChangeRequestModel = model(
  'ProfileChangeRequest',
  new Schema(
    {
      studentId: ref('Student'),
      userId: ref('User'),
      studentName: String,
      requestedFields: Schema.Types.Mixed,
      reason: String,
      status: { type: String, default: 'Pending' },
      reviewedBy: Schema.Types.ObjectId,
      reviewNotes: String,
    },
    { timestamps: true }
  )
);

const ApplicationModel = model(
  'Application',
  new Schema(
    {
      applicationNumber: { type: String, unique: true },
      userId: { type: Schema.Types.ObjectId, ref: 'User' },
      applicantName: String,
      email: { type: String, lowercase: true },
      phone: String,
      dob: String,
      nationality: String,
      address: String,
      programmeId: ref('Programme'),
      programmeName: String,
      awardLevel: String,
      studyMode: String,
      intakeTerm: String,
      previousInstitution: String,
      qualification: String,
      gpaScore: String,
      personalStatement: String,
      documents: [{ _id: false, name: String, url: String, uploadedAt: String }],
      status: { type: String, default: 'Submitted' },
      decisionNotes: String,
      reviewedBy: Schema.Types.ObjectId,
      offerLetterCode: String,
      offerIssuedAt: String,
      applicationFeePaid: { type: Boolean, default: false },
      enrolledStudentId: String,
    },
    { timestamps: true }
  )
);

const CourseRegistrationModel = model(
  'CourseRegistration',
  new Schema(
    {
      studentId: ref('Student'),
      courseId: ref('Course'),
      academicYear: String,
      semesterNumber: Number,
      status: { type: String, default: 'Draft' },
      submittedAt: String,
      approvedBy: Schema.Types.ObjectId,
      approvedAt: String,
      notes: String,
    },
    { timestamps: true }
  )
);

const LessonModel = model(
  'Lesson',
  new Schema(
    {
      courseId: ref('Course'),
      weekNumber: Number,
      title: String,
      summary: String,
      content: String,
      published: { type: Boolean, default: true },
      completedBy: [String],
    },
    { timestamps: true }
  )
);

const MaterialModel = model(
  'Material',
  new Schema(
    {
      courseId: ref('Course'),
      lessonId: Schema.Types.ObjectId,
      title: String,
      type: { type: String, default: 'PDF' },
      description: String,
      fileUrl: String,
      externalUrl: String,
      uploadedBy: Schema.Types.ObjectId,
    },
    { timestamps: true }
  )
);

const AssignmentModel = model(
  'Assignment',
  new Schema(
    {
      courseId: ref('Course'),
      title: String,
      description: String,
      dueDate: String,
      maxMarks: { type: Number, default: 100 },
      attachmentUrl: String,
      createdBy: Schema.Types.ObjectId,
    },
    { timestamps: true }
  )
);

const SubmissionModel = model(
  'Submission',
  new Schema(
    {
      assignmentId: ref('Assignment'),
      courseId: ref('Course'),
      studentId: ref('Student'),
      content: String,
      fileUrl: String,
      submittedAt: String,
      marks: Number,
      feedback: String,
      gradedBy: Schema.Types.ObjectId,
      gradedAt: String,
      status: { type: String, default: 'Submitted' },
    },
    { timestamps: true }
  )
);

const AttendanceModel = model(
  'Attendance',
  new Schema(
    {
      courseId: ref('Course'),
      date: String,
      topic: String,
      records: [{ _id: false, studentId: String, studentName: String, status: String }],
      recordedBy: Schema.Types.ObjectId,
    },
    { timestamps: true }
  )
);

const ExamQuestionSchema = new Schema(
  {
    id: String,
    type: { type: String, required: true },
    prompt: String,
    options: { type: [String], default: [] },
    correctAnswer: String,
    marks: Number,
  },
  { _id: false }
);

const ExamModel = model(
  'Exam',
  new Schema(
    {
      courseId: ref('Course'),
      title: String,
      instructions: String,
      startTime: String,
      endTime: String,
      durationMinutes: { type: Number, default: 60 },
      maxMarks: { type: Number, default: 100 },
      published: { type: Boolean, default: false },
      resultsReleased: { type: Boolean, default: false },
      createdBy: Schema.Types.ObjectId,
      questions: { type: [ExamQuestionSchema], default: [] },
    },
    { timestamps: true }
  )
);

const ExamAttemptModel = model(
  'ExamAttempt',
  new Schema(
    {
      examId: ref('Exam'),
      courseId: ref('Course'),
      studentId: ref('Student'),
      startedAt: String,
      expiresAt: String,
      submittedAt: String,
      autoSubmitted: { type: Boolean, default: false },
      status: { type: String, default: 'In Progress' },
      answers: [{ _id: false, questionId: String, answer: String }],
      objectiveScore: { type: Number, default: 0 },
      theoryScore: { type: Number, default: 0 },
      totalScore: { type: Number, default: 0 },
      feedback: String,
      gradedBy: Schema.Types.ObjectId,
    },
    { timestamps: true }
  )
);

const semesterSchema = new Schema(
  {
    student: ref('Student'),
    number: Number,
    academicYear: String,
    startDate: String,
    endDate: String,
    institution: String,
    status: { type: String, default: 'Draft' },
    isHistorical: { type: Boolean, default: false },
    gpa: Number,
    submittedBy: Schema.Types.ObjectId,
    reviewedBy: Schema.Types.ObjectId,
    approvedBy: Schema.Types.ObjectId,
    approvedAt: String,
    rejectionReason: String,
    modules: [
      {
        _id: false,
        code: String,
        title: String,
        credits: Number,
        assignment: Number,
        exam: Number,
        final: Number,
        letter: String,
        points: Number,
        passed: Boolean,
        enteredBy: String,
        updatedAt: String,
      },
    ],
  },
  { timestamps: true }
);
semesterSchema.index({ student: 1, institution: 1, number: 1 }, { unique: true });
const SemesterModel = model('Semester', semesterSchema);

const DissertationModel = model(
  'Dissertation',
  new Schema(
    {
      studentId: ref('Student'),
      title: String,
      proposalSummary: String,
      areaOfResearch: String,
      supervisorId: Schema.Types.ObjectId,
      supervisorName: String,
      status: { type: String, default: 'Topic Submitted' },
      milestones: [{ _id: false, id: String, title: String, dueDate: String, status: String, updatedAt: String }],
      documents: [{ _id: false, title: String, url: String, uploadedAt: String, uploadedBy: String }],
      feedback: [{ _id: false, authorName: String, authorRole: String, message: String, createdAt: String }],
      finalDocumentUrl: String,
      finalSubmittedAt: String,
    },
    { timestamps: true }
  )
);

const InvoiceModel = model(
  'Invoice',
  new Schema(
    {
      invoiceNumber: { type: String, unique: true },
      studentId: ref('Student'),
      feeType: String,
      description: String,
      amount: Number,
      currency: { type: String, default: 'USD' },
      dueDate: String,
      academicYear: String,
      semesterNumber: Number,
      status: { type: String, default: 'Unpaid' },
      amountPaid: { type: Number, default: 0 },
    },
    { timestamps: true }
  )
);

const PaymentModel = model(
  'Payment',
  new Schema(
    {
      receiptNumber: { type: String, unique: true },
      invoiceId: ref('Invoice'),
      studentId: ref('Student'),
      amount: Number,
      currency: { type: String, default: 'USD' },
      method: String,
      transactionRef: { type: String, unique: true },
      status: { type: String, default: 'Pending' },
      verifiedBy: Schema.Types.ObjectId,
      verifiedAt: String,
      notes: String,
    },
    { timestamps: true }
  )
);

const NotificationModel = model(
  'Notification',
  new Schema(
    {
      userId: Schema.Types.ObjectId,
      targetRole: String,
      title: String,
      message: String,
      category: { type: String, default: 'General' },
      link: String,
      readBy: [String],
      createdBy: Schema.Types.ObjectId,
    },
    { timestamps: true }
  )
);

const SupportTicketModel = model(
  'SupportTicket',
  new Schema(
    {
      userId: ref('User'),
      studentId: Schema.Types.ObjectId,
      userName: String,
      subject: String,
      category: String,
      message: String,
      status: { type: String, default: 'Open' },
      replies: [{ _id: false, senderName: String, senderRole: String, message: String, createdAt: String }],
    },
    { timestamps: true }
  )
);

const TranscriptRequestModel = model(
  'TranscriptRequest',
  new Schema(
    {
      studentId: ref('Student'),
      userId: ref('User'),
      purpose: String,
      deliveryType: { type: String, default: 'Digital PDF' },
      status: { type: String, default: 'Pending' },
      credentialCode: String,
      processedBy: Schema.Types.ObjectId,
      notes: String,
    },
    { timestamps: true }
  )
);

const SettingModel = model(
  'Setting',
  new Schema({
    _id: String,
    scale: Schema.Types.Mixed,
    gpaRules: Schema.Types.Mixed,
    institutional: Schema.Types.Mixed,
    securityPolicy: Schema.Types.Mixed,
  })
);

const GraduationModel = model(
  'Graduation',
  new Schema(
    {
      student: { type: Schema.Types.ObjectId, unique: true },
      approvedBy: Schema.Types.ObjectId,
      cgpa: Number,
      totalCredits: Number,
      financialCleared: Boolean,
      notes: String,
    },
    { timestamps: true }
  )
);

const CredentialModel = model(
  'Credential',
  new Schema(
    {
      code: { type: String, unique: true },
      student: Schema.Types.ObjectId,
      type: String,
      issuedAt: String,
      data: Schema.Types.Mixed,
      revoked: { type: Boolean, default: false },
      revokedReason: String,
      revokedBy: Schema.Types.ObjectId,
    },
    { timestamps: true }
  )
);

const CmsContentModel = model(
  'CmsContent',
  new Schema(
    {
      section: { type: String, required: true },
      title: { type: String, required: true },
      slug: String,
      summary: String,
      body: String,
      category: String,
      author: String,
      date: String,
      imageUrl: String,
      published: { type: Boolean, default: true },
      order: { type: Number, default: 0 },
    },
    { timestamps: true }
  )
);

const NewsletterSubscriberModel = model(
  'NewsletterSubscriber',
  new Schema({ email: { type: String, required: true, unique: true, lowercase: true } }, { timestamps: true })
);

const ContactMessageModel = model(
  'ContactMessage',
  new Schema({ name: String, email: String, subject: String, message: String, status: { type: String, default: 'New' } }, { timestamps: true })
);

const CounterModel = model('Counter', new Schema({ _id: String, value: Number }));

const UploadAssetModel = model(
  'UploadAsset',
  new Schema(
    {
      filename: { type: String, required: true, unique: true },
      originalName: String,
      mimeType: String,
      size: Number,
      uploadedBy: { type: Schema.Types.ObjectId, index: true },
      visibility: { type: String, default: 'private' },
      dataBase64: { type: String, required: true },
    },
    { timestamps: true }
  )
);

export const User = createRepo(UserModel, 'users', {
  unique: [['email']],
  lowercase: ['email'],
  defaults: { active: true, mustChangePassword: false, sessionVersion: 0, phone: '', bio: '', avatarUrl: '', department: '', qualifications: '', officeHours: '' },
});
export const Audit = createRepo(AuditModel, 'audits');
export const School = createRepo(SchoolModel, 'schools', { unique: [['name']], defaults: { active: true, code: '', deanName: '', description: '' } });
export const Programme = createRepo(ProgrammeModel, 'programmes', {
  unique: [['name']],
  defaults: { approvalReference: '', active: true, awardLevel: 'Master of Science', studyMode: 'Online Full-Time', duration: '24 Months', semesters: 4, credits: 120, tuitionFee: 0, currency: 'USD', curriculum: [] },
});
export const AcademicYear = createRepo(AcademicYearModel, 'academic_years', { unique: [['name']], defaults: { current: false, events: [] } });
export const SemesterConfig = createRepo(SemesterConfigModel, 'semester_configs', { defaults: { registrationOpen: true, current: false } });
export const Course = createRepo(CourseModel, 'courses', { unique: [['code']], defaults: { active: true, credits: 15, semesterNumber: 1, maxCapacity: 100 } });
export const Student = createRepo(StudentModel, 'students', { unique: [['studentId'], ['email']], lowercase: ['email'], defaults: { status: 'Active' } });
export const ProfileChangeRequest = createRepo(ProfileChangeRequestModel, 'profile_change_requests', { defaults: { status: 'Pending' } });
export const Application = createRepo(ApplicationModel, 'applications', { unique: [['applicationNumber']], lowercase: ['email'], defaults: { status: 'Submitted', documents: [], applicationFeePaid: false } });
export const CourseRegistration = createRepo(CourseRegistrationModel, 'course_registrations', { defaults: { status: 'Draft' } });
export const Lesson = createRepo(LessonModel, 'lessons', { defaults: { published: true, completedBy: [] } });
export const Material = createRepo(MaterialModel, 'materials', { defaults: { type: 'PDF' } });
export const Assignment = createRepo(AssignmentModel, 'assignments', { defaults: { maxMarks: 100 } });
export const Submission = createRepo(SubmissionModel, 'submissions', { defaults: { status: 'Submitted' } });
export const Attendance = createRepo(AttendanceModel, 'attendance', { defaults: { records: [] } });
export const Exam = createRepo(ExamModel, 'exams', { defaults: { published: false, resultsReleased: false, durationMinutes: 60, maxMarks: 100, questions: [] } });
export const ExamAttempt = createRepo(ExamAttemptModel, 'exam_attempts', { defaults: { status: 'In Progress', autoSubmitted: false, answers: [], objectiveScore: 0, theoryScore: 0, totalScore: 0 } });
export const Semester = createRepo(SemesterModel, 'semesters', { unique: [['student', 'institution', 'number']], defaults: { status: 'Draft', isHistorical: false, modules: [] } });
export const Dissertation = createRepo(DissertationModel, 'dissertations', { defaults: { status: 'Topic Submitted', milestones: [], documents: [], feedback: [] } });
export const Invoice = createRepo(InvoiceModel, 'invoices', { unique: [['invoiceNumber']], defaults: { status: 'Unpaid', amountPaid: 0, currency: 'USD' } });
export const Payment = createRepo(PaymentModel, 'payments', { unique: [['receiptNumber'], ['transactionRef']], defaults: { status: 'Pending', currency: 'USD' } });
export const Notification = createRepo(NotificationModel, 'notifications', { defaults: { category: 'General', readBy: [] } });
export const SupportTicket = createRepo(SupportTicketModel, 'support_tickets', { defaults: { status: 'Open', replies: [] } });
export const TranscriptRequest = createRepo(TranscriptRequestModel, 'transcript_requests', { defaults: { status: 'Pending', deliveryType: 'Digital PDF' } });
export const Setting = createRepo(SettingModel, 'settings');
export const Graduation = createRepo(GraduationModel, 'graduations', { unique: [['student']] });
export const Credential = createRepo(CredentialModel, 'credentials', { unique: [['code']], defaults: { revoked: false } });
export const CmsContent = createRepo(CmsContentModel, 'cms_contents', { defaults: { published: true, order: 0 } });
export const NewsletterSubscriber = createRepo(NewsletterSubscriberModel, 'newsletter_subscribers', { unique: [['email']], lowercase: ['email'] });
export const ContactMessage = createRepo(ContactMessageModel, 'contact_messages', { defaults: { status: 'New' } });
export const Counter = createRepo(CounterModel, 'counters');
export const UploadAsset = createRepo(UploadAssetModel, 'upload_assets', { unique: [['filename']] });

export const MONGO_MODELS = {
  users: UserModel,
  audits: AuditModel,
  schools: SchoolModel,
  programmes: ProgrammeModel,
  academic_years: AcademicYearModel,
  semester_configs: SemesterConfigModel,
  courses: CourseModel,
  students: StudentModel,
  profile_change_requests: ProfileChangeRequestModel,
  applications: ApplicationModel,
  course_registrations: CourseRegistrationModel,
  lessons: LessonModel,
  materials: MaterialModel,
  assignments: AssignmentModel,
  submissions: SubmissionModel,
  attendance: AttendanceModel,
  exams: ExamModel,
  exam_attempts: ExamAttemptModel,
  semesters: SemesterModel,
  dissertations: DissertationModel,
  invoices: InvoiceModel,
  payments: PaymentModel,
  notifications: NotificationModel,
  support_tickets: SupportTicketModel,
  transcript_requests: TranscriptRequestModel,
  settings: SettingModel,
  graduations: GraduationModel,
  credentials: CredentialModel,
  cms_contents: CmsContentModel,
  newsletter_subscribers: NewsletterSubscriberModel,
  contact_messages: ContactMessageModel,
  counters: CounterModel,
  upload_assets: UploadAssetModel,
};
