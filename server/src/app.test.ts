import test from 'node:test';
import assert from 'node:assert';
import request from 'supertest';
import fs from 'node:fs';
import path from 'node:path';
import { app } from './app.js';
import { resetMemoryStore } from './db.js';
import { ensureSeedData } from './seed.js';
import { grade, gpa } from './grading.js';
import { UPLOAD_DIR } from './uploads.js';

process.env.JWT_SECRET = 'x'.repeat(32);

test('protected routes reject anonymous visitors', async () => {
  resetMemoryStore();
  await ensureSeedData(true);
  await request(app).get('/api/me').expect(401);
  await request(app).get('/api/users').expect(401);
});

test('writes without the app header are blocked', async () => {
  const r = await request(app).post('/api/logout');
  assert.equal(r.status, 403);
});

test('bad login input is rejected', async () => {
  await request(app).post('/api/login').set('x-ggi', '1').send({ email: { $ne: null } }).expect(400);
});

test('academic records reject anonymous visitors', async () => {
  for (const url of ['/api/schools', '/api/programmes', '/api/students']) await request(app).get(url).expect(401);
  await request(app).post('/api/students').set('x-ggi', '1').send({}).expect(401);
});

test('weighted score and credit-weighted GPA', () => {
  const scale = {
    assignmentWeight: 30,
    passMark: 50,
    bands: [
      { letter: 'A', min: 70, points: 4 },
      { letter: 'F', min: 0, points: 0 },
    ],
  };
  assert.equal(grade(scale, 80, 70).final, 73);
  assert.equal(gpa([{ credits: 3, points: 4 }, { credits: 1, points: 0 }]), 3);
});

test('student portal is private and bad reset links fail', async () => {
  await request(app).get('/api/my/records').expect(401);
  await request(app).get('/api/my/credentials/ABC/pdf').expect(401);
  await request(app).post('/api/set-password').set('x-ggi', '1').send({ token: 'x', password: 'y' }).expect(400);
});

test('health endpoint responds without authentication', async () => {
  await request(app).get('/api/health').expect(200, { status: 'ok', service: 'ggi-api' });
});

test('first-run setup locks after Super Administrator creation and public signup only creates Applicant', async () => {
  resetMemoryStore();
  await ensureSeedData(true);

  const status1 = await request(app).get('/api/auth/setup-status').expect(200);
  assert.equal(status1.body.needsAdminSetup, true);

  const setup = await request(app)
    .post('/api/auth/setup-admin')
    .set('x-ggi', '1')
    .send({ name: 'Chancellor Admin', email: 'chancellor@ggi.edu', password: 'SecurePassword!234' })
    .expect(201);
  assert.equal(setup.body.role, 'Super Administrator');
  const adminToken = setup.body.token;

  const status2 = await request(app).get('/api/auth/setup-status').expect(200);
  assert.equal(status2.body.needsAdminSetup, false);

  await request(app)
    .post('/api/auth/setup-admin')
    .set('x-ggi', '1')
    .send({ name: 'Attacker', email: 'attacker@ggi.edu', password: 'SecurePassword!234' })
    .expect(403);

  // Public registration can only create Applicant, never staff/admin
  await request(app)
    .post('/api/auth/register-applicant')
    .set('x-ggi', '1')
    .send({ name: 'Alice Candidate', email: 'alice@example.com', password: 'ApplicantPass!234', role: 'Super Administrator' })
    .expect(201);

  const loginApplicant = await request(app)
    .post('/api/login')
    .set('x-ggi', '1')
    .send({ email: 'alice@example.com', password: 'ApplicantPass!234' })
    .expect(200);
  assert.equal(loginApplicant.body.role, 'Applicant');

  // Applicant cannot access admin endpoints
  await request(app).get('/api/users').set('Authorization', `Bearer ${loginApplicant.body.token}`).expect(403);
  await request(app).get('/api/users').set('Authorization', `Bearer ${adminToken}`).expect(200);
});

test('end-to-end university workflow: Admissions -> Enrolment -> Finance Verification -> LMS & Anti-Cheat Exam -> Separation of Duties Grading -> Graduation -> PDF & QR Verification', async () => {
  resetMemoryStore();
  await ensureSeedData(true);

  // 1. Setup Super Admin + Lecturer + Exam Officer + Finance Officer
  const adminRes = await request(app)
    .post('/api/auth/setup-admin')
    .set('x-ggi', '1')
    .send({ name: 'Super Admin', email: 'admin@ggi.edu', password: 'AdminPassword!123' })
    .expect(201);
  const adminToken = adminRes.body.token;

  await request(app)
    .post('/api/users')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Dr. Mensah', email: 'mensah@ggi.edu', password: 'LecturerPass!123', role: 'Lecturer' })
    .expect(201);

  await request(app)
    .post('/api/users')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Exam Officer', email: 'exams@ggi.edu', password: 'ExamPass!1234', role: 'Examination Officer' })
    .expect(201);

  await request(app)
    .post('/api/users')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Finance Officer', email: 'finance@ggi.edu', password: 'FinancePass!123', role: 'Finance Officer' })
    .expect(201);

  const lecLogin = await request(app).post('/api/login').set('x-ggi', '1').send({ email: 'mensah@ggi.edu', password: 'LecturerPass!123' }).expect(200);
  const examLogin = await request(app).post('/api/login').set('x-ggi', '1').send({ email: 'exams@ggi.edu', password: 'ExamPass!1234' }).expect(200);
  const finLogin = await request(app).post('/api/login').set('x-ggi', '1').send({ email: 'finance@ggi.edu', password: 'FinancePass!123' }).expect(200);

  // 2. Create School + Approved Programme (1 semester, 15 credits for full graduation test) + Assigned Course
  const schoolRes = await request(app)
    .post('/api/schools')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'School of Graduate Computing', code: 'SGC' })
    .expect(201);

  const progRes = await request(app)
    .post('/api/programmes')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'PGCert Distributed Systems',
      school: schoolRes.body._id,
      awardLevel: 'Postgraduate Certificate',
      semesters: 1,
      credits: 15,
      tuitionFee: 1200,
    })
    .expect(201);

  await request(app)
    .post(`/api/programmes/${progRes.body._id}/approval`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ approvalReference: 'SENATE-APP-2026-01' })
    .expect(200);

  const courseRes = await request(app)
    .post('/api/courses')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      code: 'DSC701',
      title: 'Distributed Systems Architecture',
      school: schoolRes.body._id,
      programme: progRes.body._id,
      semesterNumber: 1,
      credits: 15,
      lecturerId: lecLogin.body.id,
    })
    .expect(201);

  // 3. Applicant registers, applies, receives offer, gets enrolled
  await request(app)
    .post('/api/auth/register-applicant')
    .set('x-ggi', '1')
    .send({ name: 'Jane Candidate', email: 'jane@example.com', password: 'StudentPass!1234' })
    .expect(201);

  const appLogin = await request(app).post('/api/login').set('x-ggi', '1').send({ email: 'jane@example.com', password: 'StudentPass!1234' }).expect(200);
  const appToken = appLogin.body.token;

  const applicationRes = await request(app)
    .post('/api/applicant/applications')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${appToken}`)
    .send({
      phone: '+1-555-0101',
      dob: '1997-04-12',
      nationality: 'Ghanaian',
      address: '14 University Ave',
      programmeId: progRes.body._id,
      studyMode: 'Online Full-Time',
      intakeTerm: 'September 2026',
      previousInstitution: 'University of Technology',
      qualification: 'BSc Computer Science',
      gpaScore: '3.80 / 4.00',
      personalStatement: 'I am applying to deepen my research in distributed consensus and fault-tolerant systems.',
    })
    .expect(201);

  const decisionRes = await request(app)
    .post(`/api/admissions/${applicationRes.body._id}/decision`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ status: 'Approved', decisionNotes: 'Strong academic profile' })
    .expect(200);
  assert.ok(decisionRes.body.offerLetterCode);

  const offerPdf = await request(app)
    .get(`/api/applicant/offer/${decisionRes.body.offerLetterCode}/pdf`)
    .set('Authorization', `Bearer ${appToken}`)
    .expect(200);
  assert.match(String(offerPdf.headers['content-type']), /application\/pdf/);

  const enrolRes = await request(app)
    .post(`/api/admissions/${applicationRes.body._id}/enrol`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({})
    .expect(201);
  const studentMongoId = enrolRes.body.student._id;

  // Re-login as Student (sessionVersion was bumped on role upgrade)
  const stuLogin = await request(app).post('/api/login').set('x-ggi', '1').send({ email: 'jane@example.com', password: 'StudentPass!1234' }).expect(200);
  assert.equal(stuLogin.body.role, 'Student');
  const stuToken = stuLogin.body.token;

  // 4. Finance: student sees tuition invoice, submits reference (Pending), Finance verifies
  const finDash = await request(app).get('/api/student/finance').set('Authorization', `Bearer ${stuToken}`).expect(200);
  assert.equal(finDash.body.invoices.length, 1);
  const inv = finDash.body.invoices[0];
  assert.equal(inv.status, 'Unpaid');

  const payRes = await request(app)
    .post('/api/student/payments')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${stuToken}`)
    .send({ invoiceId: inv._id, amount: 1200, method: 'Bank Transfer', transactionRef: 'WIRE-2026-9988' })
    .expect(201);
  assert.equal(payRes.body.payment.status, 'Pending');

  // Cannot verify payment as Student
  await request(app)
    .post(`/api/finance/payments/${payRes.body.payment._id}/verify`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${stuToken}`)
    .send({ status: 'Verified' })
    .expect(403);

  await request(app)
    .post(`/api/finance/payments/${payRes.body.payment._id}/verify`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${finLogin.body.token}`)
    .send({ status: 'Verified' })
    .expect(200);

  const finAfter = await request(app).get('/api/student/finance').set('Authorization', `Bearer ${stuToken}`).expect(200);
  assert.equal(finAfter.body.summary.outstanding, 0);

  // 5. Course Registration & Approval
  const regRes = await request(app)
    .post('/api/student/registrations')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${stuToken}`)
    .send({ courseId: courseRes.body._id })
    .expect(201);

  await request(app).post('/api/student/registrations/submit').set('x-ggi', '1').set('Authorization', `Bearer ${stuToken}`).send({}).expect(200);

  await request(app)
    .post(`/api/registrations/${regRes.body._id}/decision`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ status: 'Approved' })
    .expect(200);

  // 6. Lecturer creates Online Exam -> Student starts exam (correctAnswer stripped!) -> submits objective answer
  const examRes = await request(app)
    .post(`/api/lecturer/courses/${courseRes.body._id}/exams`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${lecLogin.body.token}`)
    .send({
      title: 'Midterm Assessment',
      startTime: new Date(Date.now() - 60_000).toISOString(),
      endTime: new Date(Date.now() + 3600_000).toISOString(),
      durationMinutes: 45,
      published: true,
      questions: [
        { type: 'objective', prompt: 'Which theorem states CAP trade-offs?', options: ['CAP Theorem', 'Fermat Theorem'], correctAnswer: 'CAP Theorem', marks: 20 },
      ],
    })
    .expect(201);

  const startRes = await request(app)
    .post(`/api/student/exams/${examRes.body._id}/start`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${stuToken}`)
    .send({})
    .expect(200);
  assert.equal(startRes.body.questions[0].correctAnswer, undefined);

  const qId = startRes.body.questions[0].id;
  const submitExamRes = await request(app)
    .post(`/api/student/exams/${examRes.body._id}/submit`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${stuToken}`)
    .send({ answers: [{ questionId: qId, answer: 'CAP Theorem' }] })
    .expect(200);
  assert.equal(submitExamRes.body.status, 'Graded');

  const beforeRelease = await request(app).get('/api/student/exams').set('Authorization', `Bearer ${stuToken}`).expect(200);
  assert.equal(beforeRelease.body[0].attempt.objectiveScore, undefined);

  await request(app)
    .post(`/api/admin/exams/${examRes.body._id}/release-results`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({})
    .expect(200);

  const afterRelease = await request(app).get('/api/student/exams').set('Authorization', `Bearer ${stuToken}`).expect(200);
  assert.equal(afterRelease.body[0].attempt.objectiveScore, 20);

  // 7. Lecturer enters marks & submits -> Separation of duties: Exam Officer (not submitter) approves!
  await request(app)
    .post(`/api/lecturer/courses/${courseRes.body._id}/results`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${lecLogin.body.token}`)
    .send({ studentId: studentMongoId, assignment: 88, exam: 84, submitForApproval: true })
    .expect(200);

  const pendingList = await request(app).get('/api/results/pending').set('Authorization', `Bearer ${examLogin.body.token}`).expect(200);
  const semId = pendingList.body[0]._id;

  // Lecturer cannot approve own submitted results
  await request(app)
    .post(`/api/semesters/${semId}/approve`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${lecLogin.body.token}`)
    .send({})
    .expect(403);

  await request(app)
    .post(`/api/semesters/${semId}/approve`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${examLogin.body.token}`)
    .send({})
    .expect(200);

  // 8. Graduation check & approval -> Issue Certificate -> Download PDF -> Public Verify -> Revoke -> Re-verify
  const elig = await request(app).get(`/api/students/${studentMongoId}/graduation-check`).set('Authorization', `Bearer ${adminToken}`).expect(200);
  assert.equal(elig.body.eligible, true);

  await request(app)
    .post(`/api/students/${studentMongoId}/graduate`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ confirmed: 'yes' })
    .expect(200);

  const certRes = await request(app)
    .post(`/api/students/${studentMongoId}/credentials`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ type: 'Certificate' })
    .expect(201);
  const certCode = certRes.body.code;

  const certPdf = await request(app).get(`/api/my/credentials/${certCode}/pdf`).set('Authorization', `Bearer ${stuToken}`).expect(200);
  assert.match(String(certPdf.headers['content-type']), /application\/pdf/);

  const verifyValid = await request(app).get(`/api/verify/${certCode}`).expect(200);
  assert.equal(verifyValid.body.status, 'VALID');
  assert.equal(verifyValid.body.name, 'Jane Candidate');

  await request(app)
    .post(`/api/credentials/${certCode}/revoke`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ reason: 'Administrative re-issuance' })
    .expect(200);

  const verifyRevoked = await request(app).get(`/api/verify/${certCode}`).expect(200);
  assert.equal(verifyRevoked.body.status, 'REVOKED');
});

test('direct student enrolment provisions simple firstname+year initial password, real origin URL, and password update flow', async () => {
  resetMemoryStore();
  await ensureSeedData(true);

  const adminRes = await request(app)
    .post('/api/auth/setup-admin')
    .set('x-ggi', '1')
    .send({ name: 'Registry Admin', email: 'reg@ggi.edu', password: 'AdminPassword!123' })
    .expect(201);
  const adminToken = adminRes.body.token;

  const school = await request(app)
    .post('/api/schools')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'School of Leadership' })
    .expect(201);

  const prog = await request(app)
    .post('/api/programmes')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'MA Public Leadership', school: school.body._id, semesters: 2, credits: 60 })
    .expect(201);

  await request(app)
    .post(`/api/programmes/${prog.body._id}/approval`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ approvalReference: 'SENATE-2026-99' })
    .expect(200);

  const enrolled = await request(app)
    .post('/api/students')
    .set('x-ggi', '1')
    .set('Origin', 'https://campus.ggi.edu')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Kwame Boateng',
      email: 'kwame@example.com',
      dob: '1998-06-15',
      nationality: 'Ghanaian',
      programme: prog.body._id,
      admissionYear: 2026,
      expectedYear: 2028,
    })
    .expect(201);

  assert.equal(enrolled.body.portalCredentials.initialPassword, 'kwame2026');
  assert.equal(enrolled.body.portalCredentials.loginUrl, 'https://campus.ggi.edu/login');
  assert.match(enrolled.body.portalCredentials.link, /^https:\/\/campus\.ggi\.edu\/set-password#/);

  // Student signs in with firstname + admission year
  const stuLogin = await request(app)
    .post('/api/login')
    .set('x-ggi', '1')
    .send({ email: 'kwame@example.com', password: 'kwame2026' })
    .expect(200);
  assert.equal(stuLogin.body.mustChangePassword, true);

  // Student updates password and receives refreshed token
  const changed = await request(app)
    .post('/api/me/change-password')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${stuLogin.body.token}`)
    .send({ currentPassword: 'kwame2026', newPassword: 'MyNewPass!2026' })
    .expect(200);
  assert.equal(changed.body.user.mustChangePassword, false);

  await request(app).get('/api/me').set('Authorization', `Bearer ${changed.body.token}`).expect(200);
});

test('previous academic records migration: historical semesters (final mark & letter grade), Super Admin approval, graduation, digital transcript & certificate PDFs, and QR verification', async () => {
  resetMemoryStore();
  await ensureSeedData(true);

  const adminRes = await request(app)
    .post('/api/auth/setup-admin')
    .set('x-ggi', '1')
    .send({ name: 'Chancellor Super Admin', email: 'super@ggi.edu', password: 'AdminPassword!123' })
    .expect(201);
  const adminToken = adminRes.body.token;

  const school = await request(app)
    .post('/api/schools')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'School of Executive Leadership' })
    .expect(201);

  const prog = await request(app)
    .post('/api/programmes')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Master of Business Administration', school: school.body._id, awardLevel: 'Master of Business Administration', semesters: 2, credits: 30 })
    .expect(201);

  await request(app)
    .post(`/api/programmes/${prog.body._id}/approval`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ approvalReference: 'SENATE-HIST-2023' })
    .expect(200);

  const enrolled = await request(app)
    .post('/api/students')
    .set('x-ggi', '1')
    .set('Origin', 'https://campus.ggi.edu')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Ama Mensah',
      email: 'ama.mensah@example.com',
      dob: '1995-03-10',
      nationality: 'Ghanaian',
      programme: prog.body._id,
      admissionYear: 2023,
      expectedYear: 2025,
    })
    .expect(201);
  const studentId = enrolled.body._id;

  // Create and delete a temporary draft semester
  const tempDraft = await request(app)
    .post(`/api/students/${studentId}/semesters`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      number: 99,
      academicYear: '2022/2023',
      startDate: '2022-09-01',
      endDate: '2022-12-15',
      institution: 'Global Graduate Institute',
      isHistorical: true,
      action: 'draft',
      modules: [{ code: 'TEMP100', title: 'Temporary Course', credits: 5 }],
    })
    .expect(200);

  await request(app)
    .delete(`/api/students/${studentId}/semesters/${tempDraft.body._id}`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .expect(200);

  // Non-historical self-approval must remain blocked even for Super Administrator
  await request(app)
    .post(`/api/students/${studentId}/semesters`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      number: 1,
      academicYear: '2023/2024',
      startDate: '2023-09-01',
      endDate: '2023-12-20',
      institution: 'Global Graduate Institute',
      isHistorical: false,
      action: 'approve',
      modules: [{ code: 'MBA701', title: 'Corporate Strategy', credits: 15, final: 82 }],
    })
    .expect(403);

  // Semester 1: Historical record entered with Final Mark (0-100) and directly approved by Super Admin
  const sem1 = await request(app)
    .post(`/api/students/${studentId}/semesters`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      number: 1,
      academicYear: '2023/2024',
      startDate: '2023-09-01',
      endDate: '2023-12-20',
      institution: 'Global Graduate Institute',
      isHistorical: true,
      action: 'approve',
      modules: [{ code: 'MBA701', title: 'Corporate Strategy', credits: 15, final: 82 }],
    })
    .expect(200);
  assert.equal(sem1.body.status, 'Approved');
  assert.equal(sem1.body.isHistorical, true);
  assert.equal(sem1.body.modules[0].letter, 'A');

  // Semester 2: Historical record entered with Letter Grade ('B+'), submitted then approved by Super Admin
  const sem2Sub = await request(app)
    .post(`/api/students/${studentId}/semesters`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      number: 2,
      academicYear: '2023/2024',
      startDate: '2024-01-15',
      endDate: '2024-05-15',
      institution: 'Global Graduate Institute',
      isHistorical: true,
      action: 'submit',
      modules: [{ code: 'MBA702', title: 'Financial Leadership', credits: 15, letter: 'B+' }],
    })
    .expect(200);
  assert.equal(sem2Sub.body.status, 'Submitted');

  await request(app)
    .post(`/api/semesters/${sem2Sub.body._id}/approve`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({})
    .expect(200);

  // Check graduation eligibility and approve graduation
  const elig = await request(app)
    .get(`/api/students/${studentId}/graduation-check`)
    .set('Authorization', `Bearer ${adminToken}`)
    .expect(200);
  assert.equal(elig.body.eligible, true);
  assert.equal(elig.body.creditsEarned, 30);

  await request(app)
    .post(`/api/students/${studentId}/graduate`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ confirmed: 'yes' })
    .expect(200);

  // Upload a valid student profile photo PNG and attach to student profile before transcript generation
  const QRCode = (await import('qrcode')).default;
  const tinyPng = await QRCode.toBuffer('Ama Mensah', { width: 64, margin: 1 });
  const uploadRes = await request(app)
    .post('/api/upload')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .attach('file', tinyPng, { filename: 'student-avatar.png', contentType: 'image/png' })
    .expect(201);

  await request(app)
    .patch(`/api/students/${studentId}`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ avatarUrl: uploadRes.body.url })
    .expect(200);

  // Simulate ephemeral disk loss: remove local file and verify database UploadAsset restores it
  const uploadedDiskPath = path.join(UPLOAD_DIR, uploadRes.body.filename);
  if (fs.existsSync(uploadedDiskPath)) fs.unlinkSync(uploadedDiskPath);
  const restoredPhoto = await request(app)
    .get(uploadRes.body.url)
    .set('Authorization', `Bearer ${adminToken}`)
    .expect(200);
  assert.match(String(restoredPhoto.headers['content-type']), /image\/png/);

  // Remove again right before PDF generation to verify ensureImageFileForPdf restores from DB
  if (fs.existsSync(uploadedDiskPath)) fs.unlinkSync(uploadedDiskPath);

  // Generate Digital Transcript
  const transcriptRes = await request(app)
    .post(`/api/students/${studentId}/credentials`)
    .set('x-ggi', '1')
    .set('Origin', 'https://campus.ggi.edu')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ type: 'Transcript' })
    .expect(201);
  assert.equal(transcriptRes.body.type, 'Transcript');
  assert.match(transcriptRes.body.verificationUrl, /^https:\/\/campus\.ggi\.edu\/verify\//);

  const trPdf = await request(app)
    .get(`/api/credentials/${transcriptRes.body.code}/pdf`)
    .set('Authorization', `Bearer ${adminToken}`)
    .expect(200);
  assert.match(String(trPdf.headers['content-type']), /application\/pdf/);
  assert.equal(Buffer.from(trPdf.body).subarray(0, 5).toString('utf8'), '%PDF-');
  assert.ok(fs.existsSync(uploadedDiskPath));

  const verifyTr = await request(app).get(`/api/verify/${transcriptRes.body.code}`).expect(200);
  assert.equal(verifyTr.body.status, 'VALID');
  assert.equal(verifyTr.body.type, 'Transcript');
  assert.equal(verifyTr.body.name, 'Ama Mensah');

  // Generate Digital Certificate
  const certRes = await request(app)
    .post(`/api/students/${studentId}/credentials`)
    .set('x-ggi', '1')
    .set('Origin', 'https://campus.ggi.edu')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ type: 'Certificate' })
    .expect(201);
  assert.equal(certRes.body.type, 'Certificate');

  const certPdf = await request(app)
    .get(`/api/credentials/${certRes.body.code}/pdf`)
    .set('Authorization', `Bearer ${adminToken}`)
    .expect(200);
  assert.match(String(certPdf.headers['content-type']), /application\/pdf/);

  const verifyCert = await request(app).get(`/api/verify/${certRes.body.code}`).expect(200);
  assert.equal(verifyCert.body.status, 'VALID');
  assert.equal(verifyCert.body.type, 'Certificate');
  assert.equal(verifyCert.body.programme, 'Master of Business Administration');
});

test('admin can edit programmes, courses, student names, approved semesters, and backdated transcript/certificate issue dates', async () => {
  resetMemoryStore();
  await ensureSeedData(true);

  const bcrypt = (await import('bcryptjs')).default;
  const { User } = await import('./models.js');
  await User.create({
    name: 'Chancellor Super Admin',
    email: 'super.edit@ggi.edu',
    role: 'Super Administrator',
    passwordHash: await bcrypt.hash('AdminPassword!123', 10),
    active: true,
  });

  const adminRes = await request(app)
    .post('/api/login')
    .set('x-ggi', '1')
    .send({ email: 'super.edit@ggi.edu', password: 'AdminPassword!123' })
    .expect(200);
  const adminToken = adminRes.body.token;

  const school = await request(app)
    .post('/api/schools')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'School of Policy & Management' })
    .expect(201);

  // 1. Create programme with 90 credits, then edit name and credits to 60
  const prog = await request(app)
    .post('/api/programmes')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'MSc Public Policy (Old)', school: school.body._id, semesters: 2, credits: 90 })
    .expect(201);

  const updatedProg = await request(app)
    .patch(`/api/programmes/${prog.body._id}`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'MSc Public Policy & Governance', credits: 60 })
    .expect(200);
  assert.equal(updatedProg.body.name, 'MSc Public Policy & Governance');
  assert.equal(updatedProg.body.credits, 60);

  await request(app)
    .post(`/api/programmes/${prog.body._id}/approval`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ approvalReference: 'SENATE-EDIT-2026' })
    .expect(200);

  // 2. Create course, then edit code, title, and credits
  const course = await request(app)
    .post('/api/courses')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ code: 'PPG700', title: 'Old Policy Intro', credits: 15, programme: prog.body._id })
    .expect(201);

  const updatedCourse = await request(app)
    .patch(`/api/courses/${course.body._id}`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ code: 'PPG701', title: 'Comparative Public Policy', credits: 30 })
    .expect(200);
  assert.equal(updatedCourse.body.code, 'PPG701');
  assert.equal(updatedCourse.body.title, 'Comparative Public Policy');
  assert.equal(updatedCourse.body.credits, 30);

  // 3. Enrol student with a misspelled name, then correct student name
  const enrolled = await request(app)
    .post('/api/students')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Kofi Menash',
      email: 'kofi.mensah@example.com',
      dob: '1992-07-11',
      nationality: 'Ghanaian',
      programme: prog.body._id,
      admissionYear: 2018,
      expectedYear: 2020,
    })
    .expect(201);
  const studentId = enrolled.body._id;

  const fixedStudent = await request(app)
    .patch(`/api/students/${studentId}`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Kofi Mensah' })
    .expect(200);
  assert.equal(fixedStudent.body.name, 'Kofi Mensah');

  // 4. Add historical approved semesters, then edit an approved semester's course & mark
  const sem1 = await request(app)
    .post(`/api/students/${studentId}/semesters`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      number: 1,
      academicYear: '2018/2019',
      startDate: '2018-09-01',
      endDate: '2018-12-20',
      institution: 'Global Graduate Institute',
      isHistorical: true,
      action: 'approve',
      modules: [{ code: 'PPG701', title: 'Old Course Title', credits: 30, final: 72 }],
    })
    .expect(200);

  const editedSem1 = await request(app)
    .post(`/api/students/${studentId}/semesters`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      semId: sem1.body._id,
      number: 1,
      academicYear: '2018/2019',
      startDate: '2018-09-01',
      endDate: '2018-12-20',
      institution: 'Global Graduate Institute',
      isHistorical: true,
      action: 'approve',
      modules: [{ code: 'PPG701', title: 'Comparative Public Policy', credits: 30, final: 85 }],
    })
    .expect(200);
  assert.equal(editedSem1.body.status, 'Approved');
  assert.equal(editedSem1.body.modules[0].title, 'Comparative Public Policy');
  assert.equal(editedSem1.body.modules[0].final, 85);

  await request(app)
    .post(`/api/students/${studentId}/semesters`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      number: 2,
      academicYear: '2019/2020',
      startDate: '2019-01-15',
      endDate: '2019-05-15',
      institution: 'Global Graduate Institute',
      isHistorical: true,
      action: 'approve',
      modules: [{ code: 'PPG702', title: 'Governance Capstone', credits: 30, final: 80 }],
    })
    .expect(200);

  await request(app)
    .post(`/api/students/${studentId}/graduate`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ confirmed: 'yes' })
    .expect(200);

  // 5. Issue Transcript with custom historical issue date, then edit transcript name, courses & issue date
  const trRes = await request(app)
    .post(`/api/students/${studentId}/credentials`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ type: 'Transcript', issuedAt: '2019-06-15' })
    .expect(201);
  assert.equal(trRes.body.issuedAt, '2019-06-15');

  const verifyBefore = await request(app).get(`/api/verify/${trRes.body.code}`).expect(200);
  assert.equal(verifyBefore.body.issued, '2019-06-15');
  assert.equal(verifyBefore.body.name, 'Kofi Mensah');

  const editedTr = await request(app)
    .patch(`/api/credentials/${trRes.body.code}`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      issuedAt: '2020-07-10',
      name: 'Kofi Kwame Mensah',
      semesters: [
        {
          number: 1,
          academicYear: '2018/2019',
          modules: [{ code: 'PPG701', title: 'Comparative Public Policy (Updated)', credits: 30, final: 88 }],
        },
        {
          number: 2,
          academicYear: '2019/2020',
          modules: [{ code: 'PPG702', title: 'Governance Capstone', credits: 30, final: 80 }],
        },
      ],
    })
    .expect(200);
  assert.equal(editedTr.body.issuedAt, '2020-07-10');
  assert.equal(editedTr.body.data.name, 'Kofi Kwame Mensah');
  assert.equal(editedTr.body.data.semesters[0].modules[0].title, 'Comparative Public Policy (Updated)');

  const verifyAfter = await request(app).get(`/api/verify/${trRes.body.code}`).expect(200);
  assert.equal(verifyAfter.body.issued, '2020-07-10');
  assert.equal(verifyAfter.body.name, 'Kofi Kwame Mensah');

  // Certificate with backdated issue date and syncFromRecords test
  const certRes = await request(app)
    .post(`/api/students/${studentId}/credentials`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ type: 'Certificate', issuedAt: '2020-08-01' })
    .expect(201);

  const editedCert = await request(app)
    .patch(`/api/credentials/${certRes.body.code}`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ issuedAt: '2020-09-15', programme: 'MSc Public Policy & Governance (Hons)' })
    .expect(200);
  assert.equal(editedCert.body.issuedAt, '2020-09-15');

  const verifyCertEdited = await request(app).get(`/api/verify/${certRes.body.code}`).expect(200);
  assert.equal(verifyCertEdited.body.issued, '2020-09-15');
  assert.equal(verifyCertEdited.body.programme, 'MSc Public Policy & Governance (Hons)');

  const pdfRes = await request(app)
    .get(`/api/credentials/${trRes.body.code}/pdf`)
    .set('Authorization', `Bearer ${adminToken}`)
    .expect(200);
  assert.equal(Buffer.from(pdfRes.body).subarray(0, 5).toString('utf8'), '%PDF-');

  const certPdfRes = await request(app)
    .get(`/api/credentials/${certRes.body.code}/pdf`)
    .set('Authorization', `Bearer ${adminToken}`)
    .expect(200);
  assert.match(String(certPdfRes.headers['content-type']), /application\/pdf/);
  assert.equal(Buffer.from(certPdfRes.body).subarray(0, 5).toString('utf8'), '%PDF-');
});

test('Mongoose AcademicYear.events and Exam.questions schemas validate structured objects, seed is idempotent, and legacy string events remain compatible', async () => {
  resetMemoryStore();
  await ensureSeedData(true);

  const bcrypt = (await import('bcryptjs')).default;
  const { AcademicYear, CmsContent, Course, MONGO_MODELS, Programme, School, SemesterConfig, User } = await import('./models.js');

  // 1. Direct Mongoose schema validation against structured subdocuments containing a `type` key
  const ayDoc = new MONGO_MODELS.academic_years({
    name: '2026/2027',
    startDate: '2026-09-01',
    endDate: '2027-07-31',
    current: true,
    events: [
      {
        title: 'Autumn Postgraduate Orientation',
        date: '2026-09-07',
        type: 'Orientation',
        description: 'Welcome convocation and LMS induction for incoming cohorts.',
      },
    ],
  });
  await ayDoc.validate();

  const examDoc = new MONGO_MODELS.exams({
    courseId: '65f000000000000000000001',
    title: 'Comprehensive Assessment',
    questions: [
      {
        id: 'q1',
        type: 'objective',
        prompt: 'What is governance?',
        options: ['A', 'B'],
        correctAnswer: 'A',
        marks: 20,
      },
    ],
  });
  await examDoc.validate();

  // 2. Repeated seed calls must not duplicate records or remove existing admin accounts
  await User.create({
    name: 'Existing Super Admin',
    email: 'keep.admin@ggi.edu',
    role: 'Super Administrator',
    passwordHash: await bcrypt.hash('AdminPassword!123', 10),
    active: true,
  });

  await ensureSeedData(true);
  await ensureSeedData(true);

  assert.equal(await AcademicYear.countDocuments(), 1);
  assert.equal(await SemesterConfig.countDocuments(), 1);
  assert.equal(await School.countDocuments(), 4);
  assert.equal(await Programme.countDocuments(), 4);
  assert.equal(await Course.countDocuments(), 14);
  assert.equal(await CmsContent.countDocuments(), 11);
  assert.equal(await User.countDocuments({ email: 'keep.admin@ggi.edu' }), 1);

  // 3. API controller validates & appends structured events, and normalizes legacy string events
  const adminLogin = await request(app)
    .post('/api/login')
    .set('x-ggi', '1')
    .send({ email: 'keep.admin@ggi.edu', password: 'AdminPassword!123' })
    .expect(200);
  const adminToken = adminLogin.body.token;

  const createdAy = await request(app)
    .post('/api/academic-years')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: '2027/2028',
      startDate: '2027-09-01',
      endDate: '2028-07-31',
      current: true,
      events: ['Legacy Opening Convocation' as any],
    });
  // API validation rejects bare string events cleanly while existing legacy string events in DB normalize on read
  assert.equal(createdAy.status, 400);

  const validAy = await request(app)
    .post('/api/academic-years')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: '2027/2028',
      startDate: '2027-09-01',
      endDate: '2028-07-31',
      current: false,
    })
    .expect(201);

  // Simulate legacy string event already stored on record, then append structured event
  await AcademicYear.findByIdAndUpdate(validAy.body._id, { $set: { events: ['Legacy Senate Convocation'] } });

  const afterAppend = await request(app)
    .post(`/api/academic-years/${validAy.body._id}/events`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      title: 'Research Colloquium',
      date: '2027-11-12',
      type: 'Symposium',
      description: 'Annual doctoral and master research showcase.',
    })
    .expect(200);

  assert.equal(afterAppend.body.events.length, 2);
  assert.deepEqual(afterAppend.body.events[0], {
    title: 'Legacy Senate Convocation',
    date: '',
    type: 'Academic Event',
    description: '',
  });
  assert.deepEqual(afterAppend.body.events[1], {
    title: 'Research Colloquium',
    date: '2027-11-12',
    type: 'Symposium',
    description: 'Annual doctoral and master research showcase.',
  });
});


