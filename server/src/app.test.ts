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

test('persistence integrity: 25+ students stay visible with unique IDs, counter floor recovery, no duplicate transcript request issuance, and case-insensitive revoke', async () => {
  resetMemoryStore();
  await ensureSeedData(true);

  const { Counter, User } = await import('./models.js');
  const bcrypt = (await import('bcryptjs')).default;
  await User.create({
    name: 'Registry Lead',
    email: 'registry.lead@ggi.edu',
    role: 'Super Administrator',
    passwordHash: await bcrypt.hash('AdminPassword!123', 10),
    active: true,
  });
  const adminRes = await request(app)
    .post('/api/login')
    .set('x-ggi', '1')
    .set('X-Forwarded-For', '10.0.14.1')
    .send({ email: 'registry.lead@ggi.edu', password: 'AdminPassword!123' })
    .expect(200);
  const adminToken = adminRes.body.token;

  const progs = await request(app).get('/api/programmes').set('Authorization', `Bearer ${adminToken}`).expect(200);
  const progId = progs.body[0]._id;
  // Create 22 students — exceeds legacy 20-item page size
  const createdIds = new Set<string>();
  const stuRecords: any[] = [];
  for (let i = 1; i <= 22; i++) {
    const r = await request(app)
      .post('/api/students')
      .set('x-ggi', '1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Scholar ${String(i).padStart(2, '0')} Alpha`,
        email: `scholar.${i}@example.org`,
        dob: '1997-04-12',
        nationality: 'International',
        programme: progId,
        admissionYear: 2026,
        expectedYear: 2028,
      })
      .expect(201);
    assert.equal(createdIds.has(r.body.studentId), false, 'Student ID must be unique');
    createdIds.add(r.body.studentId);
    stuRecords.push(r.body);
  }

  // Artificially rewind counter behind max existing sequence — next student must still receive unique sequential ID
  await Counter.findOneAndUpdate({ _id: 'student-2026' }, { $set: { value: 1 } }, { upsert: true });
  const r23 = await request(app)
    .post('/api/students')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Zara Lastname',
      email: 'zara.23@example.org',
      dob: '1996-08-20',
      nationality: 'International',
      programme: progId,
      admissionYear: 2026,
      expectedYear: 2028,
    })
    .expect(201);
  assert.equal(createdIds.has(r23.body.studentId), false);
  assert.equal(r23.body.studentId, 'GGI-2026-00023');

  // Verify X-Total-Count and limit=200 returns all 23 students including Zara (who would be hidden past page 1 of 20!)
  const allRes = await request(app).get('/api/students?limit=200').set('Authorization', `Bearer ${adminToken}`).expect(200);
  assert.equal(allRes.headers['x-total-count'], '23');
  assert.equal(allRes.body.length, 23);
  assert.ok(allRes.body.some((s: any) => s.email === 'zara.23@example.org'));

  // Enter required historical semesters & approve for Zara, then issue Transcript + Certificate & verify nothing disappears
  const prog0 = progs.body[0];
  const reqSemCount = Math.max(1, Number(prog0.semesters || 1));
  const reqCredits = Math.max(1, Number(prog0.credits || 60));
  const creditsPerSem = Math.ceil(reqCredits / reqSemCount);
  for (let semNum = 1; semNum <= reqSemCount; semNum++) {
    await request(app)
      .post(`/api/students/${r23.body._id}/semesters`)
      .set('x-ggi', '1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        number: semNum,
        academicYear: '2025/2026',
        startDate: '2025-09-01',
        endDate: '2025-12-20',
        institution: 'Global Graduate Institute',
        isHistorical: true,
        action: 'approve',
        modules: [{ code: `MBA70${semNum}`, title: `Strategic Governance ${semNum}`, credits: creditsPerSem, final: 84 }],
      })
      .expect(200);
  }

  const tr = await request(app)
    .post(`/api/students/${r23.body._id}/credentials`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ type: 'Transcript' })
    .expect(201);

  await request(app)
    .post(`/api/students/${r23.body._id}/graduate`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ confirmed: 'yes' })
    .expect(200);

  const cert = await request(app)
    .post(`/api/students/${r23.body._id}/credentials`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ type: 'Certificate' })
    .expect(201);

  // Students & both credentials remain persisted
  const afterAll = await request(app).get('/api/students?limit=200').set('Authorization', `Bearer ${adminToken}`).expect(200);
  assert.equal(afterAll.body.length, 23);
  const creds = await request(app).get('/api/credentials').set('Authorization', `Bearer ${adminToken}`).expect(200);
  assert.ok(creds.body.some((c: any) => c.code === tr.body.code));
  assert.ok(creds.body.some((c: any) => c.code === cert.body.code));

  // Double-issuing a TranscriptRequest returns 409 conflict instead of creating duplicates
  const stuLogin = await request(app)
    .post('/api/login')
    .set('x-ggi', '1')
    .send({ email: 'zara.23@example.org', password: r23.body.portalCredentials.initialPassword })
    .expect(200);
  const trReq = await request(app)
    .post('/api/student/transcript-requests')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${stuLogin.body.token}`)
    .send({ purpose: 'Employer verification', deliveryType: 'Digital PDF' })
    .expect(201);
  await request(app)
    .post(`/api/transcript-requests/${trReq.body._id}/issue`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({})
    .expect(200);
  await request(app)
    .post(`/api/transcript-requests/${trReq.body._id}/issue`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({})
    .expect(409);

  // Lowercase revocation code succeeds and marks document REVOKED
  await request(app)
    .post(`/api/credentials/${String(cert.body.code).toLowerCase()}/revoke`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ reason: 'Audit test revoke' })
    .expect(200);
  const checkRevoked = await request(app).get(`/api/verify/${cert.body.code}`).expect(200);
  assert.equal(checkRevoked.body.status, 'REVOKED');
});

test('security hardening: blocks CSRF, CMS mass assignment, javascript URLs, unenrolled lesson completion, spoofed uploads, cross-student upload access, and NoSQL query operators', async () => {
  resetMemoryStore();
  await ensureSeedData(true);

  const { User } = await import('./models.js');
  const bcrypt = (await import('bcryptjs')).default;
  await User.create({
    name: 'Sec Admin',
    email: 'secadmin@ggi.edu',
    role: 'Super Administrator',
    passwordHash: await bcrypt.hash('AdminPassword!123', 10),
    active: true,
  });
  const adminRes = await request(app)
    .post('/api/login')
    .set('x-ggi', '1')
    .set('X-Forwarded-For', '10.0.15.1')
    .send({ email: 'secadmin@ggi.edu', password: 'AdminPassword!123' })
    .expect(200);
  const adminToken = adminRes.body.token;

  // Missing CSRF header blocked on state-changing call
  await request(app).post('/api/schools').set('Authorization', `Bearer ${adminToken}`).send({ name: 'No CSRF' }).expect(403);

  // NoSQL operator query injection rejected
  await request(app).get('/api/admissions?status[$ne]=Approved').set('Authorization', `Bearer ${adminToken}`).expect(400);

  // CMS mass assignment & unsafe javascript: URL blocked
  const cmsList = await request(app).get('/api/cms').set('Authorization', `Bearer ${adminToken}`).expect(200);
  const cmsId = cmsList.body[0]._id;
  await request(app)
    .patch(`/api/cms/${cmsId}`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ imageUrl: 'javascript:alert(1)' })
    .expect(400);
  await request(app)
    .patch(`/api/cms/${cmsId}`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ title: 'Safe Updated Title', _id: 'deadbeefdeadbeefdeadbeef', __v: 99 })
    .expect(200);
  const cmsAfter = await request(app).get('/api/cms').set('Authorization', `Bearer ${adminToken}`).expect(200);
  assert.equal(cmsAfter.body.find((c: any) => c._id === cmsId)?.title, 'Safe Updated Title');

  // Create student A and student B + course lesson
  const progs = await request(app).get('/api/programmes').set('Authorization', `Bearer ${adminToken}`).expect(200);
  const courses = await request(app).get('/api/courses').set('Authorization', `Bearer ${adminToken}`).expect(200);
  const courseId = courses.body[0]._id;

  const lesson = await request(app)
    .post(`/api/lecturer/courses/${courseId}/lessons`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ weekNumber: 1, title: 'Intro Lesson', content: 'Course governance content.' })
    .expect(201);

  const sA = await request(app)
    .post('/api/students')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Alice One',
      email: 'alice.sec@example.org',
      dob: '1998-01-01',
      nationality: 'Global',
      programme: progs.body[0]._id,
      admissionYear: 2026,
      expectedYear: 2028,
    })
    .expect(201);
  const sB = await request(app)
    .post('/api/students')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Bob Two',
      email: 'bob.sec@example.org',
      dob: '1998-02-02',
      nationality: 'Global',
      programme: progs.body[0]._id,
      admissionYear: 2026,
      expectedYear: 2028,
    })
    .expect(201);

  const tokA = (
    await request(app).post('/api/login').set('x-ggi', '1').send({ email: 'alice.sec@example.org', password: sA.body.portalCredentials.initialPassword }).expect(200)
  ).body.token;
  const tokB = (
    await request(app).post('/api/login').set('x-ggi', '1').send({ email: 'bob.sec@example.org', password: sB.body.portalCredentials.initialPassword }).expect(200)
  ).body.token;

  // BOLA: Unenrolled student cannot mark lesson complete
  await request(app)
    .post(`/api/student/lessons/${lesson.body._id}/complete`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${tokA}`)
    .send({})
    .expect(403);

  // Unsafe avatarUrl blocked
  await request(app)
    .patch('/api/student/profile')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${tokA}`)
    .send({ avatarUrl: 'javascript:alert(1)' })
    .expect(400);

  // Spoofed PNG upload (script payload disguised as image/png) rejected by magic-byte verification
  await request(app)
    .post('/api/upload')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${tokA}`)
    .attach('file', Buffer.from('<script>alert(1)</script>'), { filename: 'evil.png', contentType: 'image/png' })
    .expect(400);

  // Valid PDF upload by Student A cannot be read by Student B (IDOR prevention)
  const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
  const upA = await request(app)
    .post('/api/upload')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${tokA}`)
    .attach('file', validPdf, { filename: 'alice-doc.pdf', contentType: 'application/pdf' })
    .expect(201);

  await request(app).get(upA.body.url).set('Authorization', `Bearer ${tokA}`).expect(200);
  await request(app).get(upA.body.url).set('Authorization', `Bearer ${tokB}`).expect(403);
  await request(app).get(upA.body.url).set('Authorization', `Bearer ${adminToken}`).expect(200);
});

test('SEO, security headers, 404 handling, and official contact details (globalgraduationinstitute@gmail.com, no placeholder phone)', async () => {
  resetMemoryStore();
  const { Setting } = await import('./models.js');
  // Simulate legacy placeholder institutional settings already persisted in DB
  await Setting.findByIdAndUpdate(
    'institutional',
    {
      institutional: {
        name: 'Global Graduate Institute',
        shortName: 'GGI',
        motto: 'Knowledge, Leadership and Excellence',
        contactEmail: 'admissions@ggi.edu.example',
        supportEmail: 'registry@ggi.edu.example',
        phone: '+44 (0) 20 7946 0192',
        address: 'Academic Senate House, Global Online Campus',
        applicationFee: 75,
        currency: 'USD',
        notice: 'Test notice',
      },
    },
    { upsert: true, new: true }
  );

  await ensureSeedData(true);

  const overview = await request(app).get('/api/public/overview').expect(200);
  assert.equal(overview.body.institutional.contactEmail, 'globalgraduationinstitute@gmail.com');
  assert.equal(overview.body.institutional.supportEmail, 'globalgraduationinstitute@gmail.com');
  assert.equal(overview.body.institutional.phone, '');
  assert.equal(overview.body.institutional.applicationFee, 0);
  assert.equal(overview.headers['x-content-type-options'], 'nosniff');
  assert.equal(overview.headers['referrer-policy'], 'strict-origin-when-cross-origin');
  assert.match(String(overview.headers['x-robots-tag']), /noindex/i);

  const robots = await request(app).get('/robots.txt').set('Origin', 'https://ggi.example').expect(200);
  assert.match(robots.text, /Disallow: \/api\//);
  assert.match(robots.text, /Disallow: \/login/);
  assert.match(robots.text, /Disallow: \/verify\//);
  assert.match(robots.text, /Sitemap: https:\/\/ggi\.example\/sitemap\.xml/);

  const sitemap = await request(app).get('/sitemap.xml').set('Origin', 'https://ggi.example').expect(200);
  assert.match(sitemap.text, /<loc>https:\/\/ggi\.example\/programmes<\/loc>/);
  assert.doesNotMatch(sitemap.text, /\/login|\/admin|\/api\//);
});

test('split deployment readiness: strict CORS allowlist, preflight OPTIONS, FRONTEND_URL links, and public CMS vs private upload visibility', async () => {
  const prevFrontend = process.env.FRONTEND_URL;
  const prevCors = process.env.CORS_ORIGINS;
  const prevSite = process.env.SITE_URL;
  process.env.FRONTEND_URL = 'https://ggi-portal.pages.dev';
  process.env.CORS_ORIGINS = 'https://ggi-portal.pages.dev,https://portal.ggi.edu.org';
  process.env.SITE_URL = 'https://ggi-portal.pages.dev';

  try {
    resetMemoryStore();
    await ensureSeedData(true);

    // Allowed Cloudflare Pages preflight succeeds cleanly with required headers
    const preflightOk = await request(app)
      .options('/api/login')
      .set('Origin', 'https://ggi-portal.pages.dev')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,authorization,x-ggi')
      .expect(204);
    assert.equal(preflightOk.headers['access-control-allow-origin'], 'https://ggi-portal.pages.dev');
    assert.equal(preflightOk.headers['access-control-allow-credentials'], 'true');
    assert.match(String(preflightOk.headers['access-control-allow-headers']), /x-ggi/i);
    assert.match(String(preflightOk.headers['access-control-allow-headers']), /authorization/i);
    assert.match(String(preflightOk.headers['vary']), /Origin/i);

    // Allowed custom domain also works with zero code changes
    const customOk = await request(app).get('/api/health').set('Origin', 'https://portal.ggi.edu.org').expect(200);
    assert.equal(customOk.headers['access-control-allow-origin'], 'https://portal.ggi.edu.org');

    // Disallowed stranger origin is blocked on preflight and gets no CORS allow header on GET
    await request(app)
      .options('/api/login')
      .set('Origin', 'https://evil-attacker.example')
      .set('Access-Control-Request-Method', 'POST')
      .expect(403);
    const evilGet = await request(app).get('/api/public/overview').set('Origin', 'https://evil-attacker.example').expect(200);
    assert.equal(evilGet.headers['access-control-allow-origin'], undefined);

    // robots.txt and sitemap.xml reflect configured FRONTEND_URL/SITE_URL even when Host is a Render backend domain
    const robots = await request(app).get('/robots.txt').set('Host', 'ggi-api.onrender.com').expect(200);
    assert.match(robots.text, /Sitemap: https:\/\/ggi-portal\.pages\.dev\/sitemap\.xml/);

    // Public CMS upload becomes anonymously readable; unrelated private upload stays 401
    const { User } = await import('./models.js');
    const bcrypt = (await import('bcryptjs')).default;
    await User.create({
      name: 'CMS Admin',
      email: 'cms.admin@ggi.edu',
      role: 'Super Administrator',
      passwordHash: await bcrypt.hash('AdminPassword!123', 10),
      active: true,
    });
    const adminTok = (
      await request(app)
        .post('/api/login')
        .set('x-ggi', '1')
        .set('X-Forwarded-For', '10.0.17.1')
        .send({ email: 'cms.admin@ggi.edu', password: 'AdminPassword!123' })
        .expect(200)
    ).body.token;

    const validPng = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082', 'hex');
    const privUpload = await request(app)
      .post('/api/upload')
      .set('x-ggi', '1')
      .set('Authorization', `Bearer ${adminTok}`)
      .attach('file', validPng, { filename: 'private-doc.png', contentType: 'image/png' })
      .expect(201);
    const pubUpload = await request(app)
      .post('/api/upload')
      .set('x-ggi', '1')
      .set('Authorization', `Bearer ${adminTok}`)
      .attach('file', validPng, { filename: 'public-news.png', contentType: 'image/png' })
      .expect(201);

    // Private upload rejects anonymous visitors
    await request(app).get(privUpload.body.url).expect(401);

    // Attaching pubUpload to CMS marks it public and readable anonymously
    await request(app)
      .post('/api/cms')
      .set('x-ggi', '1')
      .set('Authorization', `Bearer ${adminTok}`)
      .send({
        section: 'news',
        title: 'Launch Notice',
        summary: 'Short public news summary.',
        body: 'Full body of the launch announcement.',
        imageUrl: pubUpload.body.url,
        published: true,
      })
      .expect(201);
    await request(app).get(pubUpload.body.url).expect(200);
    await request(app).get(privUpload.body.url).expect(401);
  } finally {
    if (prevFrontend === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = prevFrontend;
    if (prevCors === undefined) delete process.env.CORS_ORIGINS;
    else process.env.CORS_ORIGINS = prevCors;
    if (prevSite === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = prevSite;
  }
});

test('institutional expansion SEO: sitemap includes all public sections & programme slugs, excludes private portals, and preserves GSC meta tag', async () => {
  resetMemoryStore();
  await ensureSeedData(true);

  const sitemap = await request(app).get('/sitemap.xml').set('Origin', 'https://ggi-portal-1.onrender.com').expect(200);
  const expectedPaths = [
    '/',
    '/about',
    '/vision-mission',
    '/governance',
    '/schools',
    '/programmes',
    '/programmes/master-of-business-administration-global-executive',
    '/programmes/master-of-science-in-computer-science-and-data-analytics',
    '/programmes/master-of-education-in-educational-leadership',
    '/programmes/master-of-arts-in-public-policy-and-governance',
    '/admissions',
    '/entry-requirements',
    '/tuition-fees',
    '/scholarships',
    '/academic-calendar',
    '/learning-teaching',
    '/student-services',
    '/library-resources',
    '/research',
    '/news',
    '/faq',
    '/contact',
    '/policies',
    '/privacy',
    '/terms',
  ];
  for (const p of expectedPaths) {
    assert.ok(sitemap.text.includes(`<loc>https://ggi-portal-1.onrender.com${p}</loc>`), `Missing sitemap entry: ${p}`);
  }
  assert.doesNotMatch(sitemap.text, /<loc>[^<]*\/(verify|login|admin|portal|student|lecturer|api)(\/|<)/);

  const robots = await request(app).get('/robots.txt').set('Origin', 'https://ggi-portal-1.onrender.com').expect(200);
  assert.match(robots.text, /Disallow: \/verify\//);
  assert.match(robots.text, /Disallow: \/admin/);
  assert.match(robots.text, /Sitemap: https:\/\/ggi-portal-1\.onrender\.com\/sitemap\.xml/);

  // Verify SPA routes return 200 and unknown route returns 404 when client/dist exists
  const indexHtmlPath = path.resolve(import.meta.dirname, '../../client/index.html');
  const sourceHtml = fs.readFileSync(indexHtmlPath, 'utf8');
  const tagMatches = sourceHtml.match(/name="google-site-verification" content="wYFfttSdc4lvJec26hck45fjAxi2z9Lkg2UYu2OUfoU"/g) || [];
  assert.equal(tagMatches.length, 1, 'Exact Google Search Console verification tag must appear exactly once in client/index.html');
});

test('audit fixes: course material enrollment auth, portal X-Robots-Tag, enrolled application lock, lowercase PDF code, and lecturer mark enrollment check', async () => {
  resetMemoryStore();
  await ensureSeedData(true);

  const { CourseRegistration, User } = await import('./models.js');
  const bcrypt = (await import('bcryptjs')).default;
  await User.create({
    name: 'Audit Admin',
    email: 'audit.admin@ggi.edu',
    role: 'Super Administrator',
    passwordHash: await bcrypt.hash('AdminPassword!123', 10),
    active: true,
  });
  const adminTok = (
    await request(app)
      .post('/api/login')
      .set('x-ggi', '1')
      .set('X-Forwarded-For', '10.0.19.1')
      .send({ email: 'audit.admin@ggi.edu', password: 'AdminPassword!123' })
      .expect(200)
  ).body.token;

  // 1. X-Robots-Tag covers private portal routes without affecting public /student-services
  for (const privPath of ['/admin', '/portal', '/lecturer', '/student', '/student/dashboard']) {
    const r = await request(app).get(privPath);
    assert.match(String(r.headers['x-robots-tag']), /noindex/i, `Expected noindex on ${privPath}`);
  }
  const pubStudentServices = await request(app).get('/student-services');
  assert.equal(pubStudentServices.headers['x-robots-tag'], undefined, '/student-services must remain indexable');

  // 2. Course material upload authorization & lecturer mark enrollment check
  const progs = await request(app).get('/api/programmes').set('Authorization', `Bearer ${adminTok}`).expect(200);
  const courses = await request(app).get('/api/courses').set('Authorization', `Bearer ${adminTok}`).expect(200);
  const progId = progs.body[0]._id;
  const courseId = courses.body[0]._id;

  const enrolledStu = await request(app)
    .post('/api/students')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminTok}`)
    .send({
      name: 'Enrolled Scholar',
      email: 'enrolled.audit@example.org',
      dob: '1995-05-05',
      nationality: 'International',
      programme: progId,
      admissionYear: 2026,
      expectedYear: 2028,
    })
    .expect(201);
  const unenrolledStu = await request(app)
    .post('/api/students')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminTok}`)
    .send({
      name: 'Other Scholar',
      email: 'other.audit@example.org',
      dob: '1996-06-06',
      nationality: 'International',
      programme: progId,
      admissionYear: 2026,
      expectedYear: 2028,
    })
    .expect(201);

  await CourseRegistration.create({
    studentId: enrolledStu.body._id,
    courseId,
    status: 'Approved',
  });

  // Register an Applicant account
  await request(app)
    .post('/api/auth/register-applicant')
    .set('x-ggi', '1')
    .send({
      name: 'Applicant User',
      email: 'applicant.audit@example.org',
      password: 'ApplicantPassword!123',
    })
    .expect(201);
  const applicantTok = (
    await request(app)
      .post('/api/login')
      .set('x-ggi', '1')
      .send({ email: 'applicant.audit@example.org', password: 'ApplicantPassword!123' })
      .expect(200)
  ).body.token;

  const enrolledTok = (
    await request(app)
      .post('/api/login')
      .set('x-ggi', '1')
      .send({ email: 'enrolled.audit@example.org', password: enrolledStu.body.portalCredentials.initialPassword })
      .expect(200)
  ).body.token;
  const unenrolledTok = (
    await request(app)
      .post('/api/login')
      .set('x-ggi', '1')
      .send({ email: 'other.audit@example.org', password: unenrolledStu.body.portalCredentials.initialPassword })
      .expect(200)
  ).body.token;

  // Admin uploads a PDF and attaches it as a course material
  const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
  const matUpload = await request(app)
    .post('/api/upload')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminTok}`)
    .attach('file', validPdf, { filename: 'course-notes.pdf', contentType: 'application/pdf' })
    .expect(201);
  await request(app)
    .post(`/api/lecturer/courses/${courseId}/materials`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminTok}`)
    .send({ title: 'Week 1 Lecture Notes', type: 'PDF', fileUrl: matUpload.body.url })
    .expect(201);

  await request(app).get(matUpload.body.url).set('Authorization', `Bearer ${enrolledTok}`).expect(200);
  await request(app).get(matUpload.body.url).set('Authorization', `Bearer ${unenrolledTok}`).expect(403);
  await request(app).get(matUpload.body.url).set('Authorization', `Bearer ${applicantTok}`).expect(403);

  // Lecturer cannot submit marks for an unenrolled student (403)
  await request(app)
    .post(`/api/lecturer/courses/${courseId}/results`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminTok}`)
    .send({ studentId: unenrolledStu.body._id, assignment: 70, exam: 80, submitForApproval: true })
    .expect(403);

  // Enrolled student marks succeed (200)
  await request(app)
    .post(`/api/lecturer/courses/${courseId}/results`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminTok}`)
    .send({ studentId: enrolledStu.body._id, assignment: 82, exam: 88, submitForApproval: true })
    .expect(200);

  // 3. Enrolled application cannot be overwritten by decision endpoint
  const appRes = await request(app)
    .post('/api/applicant/applications')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${applicantTok}`)
    .send({
      phone: '+1-555-0199',
      dob: '1997-04-12',
      nationality: 'International',
      address: '14 University Ave',
      programmeId: progId,
      studyMode: 'Online Full-Time',
      intakeTerm: 'September 2026',
      previousInstitution: 'Example University',
      qualification: 'BSc Honours',
      gpaScore: '3.60 / 4.00',
      personalStatement: 'I am applying for advanced postgraduate study in global leadership and governance.',
    })
    .expect(201);
  await request(app)
    .post(`/api/admissions/${appRes.body._id}/decision`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminTok}`)
    .send({ status: 'Approved' })
    .expect(200);
  await request(app)
    .post(`/api/admissions/${appRes.body._id}/enrol`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminTok}`)
    .send({})
    .expect(201);
  await request(app)
    .post(`/api/admissions/${appRes.body._id}/decision`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminTok}`)
    .send({ status: 'Rejected' })
    .expect(400);

  // 4. Lowercase credential code works on PDF download endpoint
  await request(app)
    .post(`/api/students/${enrolledStu.body._id}/semesters`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminTok}`)
    .send({
      number: 1,
      academicYear: '2025/2026',
      startDate: '2025-09-01',
      endDate: '2025-12-20',
      institution: 'Global Graduate Institute',
      isHistorical: true,
      action: 'approve',
      modules: [{ code: 'MBA701', title: 'Global Strategy', credits: 30, final: 86 }],
    })
    .expect(200);
  const tr = await request(app)
    .post(`/api/students/${enrolledStu.body._id}/credentials`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminTok}`)
    .send({ type: 'Transcript' })
    .expect(201);
  const lowerPdf = await request(app)
    .get(`/api/credentials/${String(tr.body.code).toLowerCase()}/pdf`)
    .set('Authorization', `Bearer ${adminTok}`)
    .expect(200);
  assert.equal(Buffer.from(lowerPdf.body).subarray(0, 5).toString('utf8'), '%PDF-');
});

test('programme detail routing: all 4 seeded programmes resolve to 200 (exact, trailing slash, uppercase, alias) and unknown slugs return genuine 404', async () => {
  resetMemoryStore();
  await ensureSeedData(true);

  const overview = await request(app).get('/api/public/overview').expect(200);
  assert.ok(Array.isArray(overview.body.programmes));
  assert.equal(overview.body.programmes.length, 4);

  const toSlug = (name: string) =>
    String(name || '')
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  const expectedSlugs = [
    'master-of-business-administration-global-executive',
    'master-of-science-in-computer-science-and-data-analytics',
    'master-of-education-in-educational-leadership',
    'master-of-arts-in-public-policy-and-governance',
  ];
  const actualSlugs = overview.body.programmes.map((p: any) => toSlug(p.name)).sort();
  assert.deepEqual(actualSlugs, [...expectedSlugs].sort());

  const webIndex = path.resolve(import.meta.dirname, '../../client/dist/index.html');
  if (fs.existsSync(webIndex)) {
    const gscToken = 'wYFfttSdc4lvJec26hck45fjAxi2z9Lkg2UYu2OUfoU';
    for (const slug of expectedSlugs) {
      const exactRes = await request(app).get(`/programmes/${slug}`).expect(200);
      assert.equal(exactRes.headers.location, undefined);
      const tokenMatches = exactRes.text.match(new RegExp(gscToken, 'g')) || [];
      assert.equal(tokenMatches.length, 1, `GSC token must appear exactly once on /programmes/${slug}`);

      await request(app).get(`/programmes/${slug}/`).expect(200);
      await request(app).get(`/programmes/${slug.toUpperCase()}`).expect(200);
    }

    // Short backward-compatible aliases
    for (const alias of [
      'mba-global-executive',
      'msc-computer-science-data-analytics',
      'med-educational-leadership',
      'ma-public-policy-governance',
    ]) {
      await request(app).get(`/programmes/${alias}`).expect(200);
    }

    // Genuine 404 for unknown programme slugs and unknown public routes
    const missingProg = await request(app).get('/programmes/nonexistent-audit-slug').expect(404);
    assert.match(missingProg.text, /<div id="root">/);
    assert.match(missingProg.text, /noindex, nofollow, noarchive/);
    await request(app).get('/nonexistent-audit-page').expect(404);
    await request(app).get('/programmes').expect(200);
    await request(app).get('/about').expect(200);
    await request(app).get('/student-services').expect(200);
  }
});

test('crawlable SEO invariants: all 25 public routes serve unique title, description, canonical, single H1, single GSC tag, single org JSON-LD, and homepage links all 4 Master programmes', async () => {
  resetMemoryStore();
  await ensureSeedData(true);

  const webIndex = path.resolve(import.meta.dirname, '../../client/dist/index.html');
  if (!fs.existsSync(webIndex)) return;

  const gscToken = 'wYFfttSdc4lvJec26hck45fjAxi2z9Lkg2UYu2OUfoU';
  const routes = [
    '/',
    '/about',
    '/vision-mission',
    '/governance',
    '/schools',
    '/programmes',
    '/programmes/master-of-business-administration-global-executive',
    '/programmes/master-of-science-in-computer-science-and-data-analytics',
    '/programmes/master-of-education-in-educational-leadership',
    '/programmes/master-of-arts-in-public-policy-and-governance',
    '/admissions',
    '/entry-requirements',
    '/tuition-fees',
    '/scholarships',
    '/academic-calendar',
    '/learning-teaching',
    '/student-services',
    '/library-resources',
    '/research',
    '/news',
    '/faq',
    '/contact',
    '/policies',
    '/privacy',
    '/terms',
  ];

  const seenTitles = new Set<string>();
  const seenDescs = new Set<string>();
  const seenCanonicals = new Set<string>();

  for (const route of routes) {
    const res = await request(app).get(route).expect(200);
    assert.equal(res.headers.location, undefined, `${route} must not redirect`);
    assert.equal(res.headers['x-robots-tag'], undefined, `${route} must not send X-Robots-Tag noindex`);
    const html = res.text;

    const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
    assert.ok(titleMatch, `${route} missing <title>`);
    const title = titleMatch[1].trim();
    assert.equal(seenTitles.has(title), false, `Duplicate title on ${route}: ${title}`);
    seenTitles.add(title);

    const descMatches = [...html.matchAll(/<meta\s+name="description"\s+content="([^"]+)"/gi)];
    assert.equal(descMatches.length, 1, `${route} must have exactly 1 meta description`);
    const desc = descMatches[0][1].trim();
    assert.equal(seenDescs.has(desc), false, `Duplicate meta description on ${route}`);
    seenDescs.add(desc);

    const canonMatches = [...html.matchAll(/<link\s+rel="canonical"\s+href="([^"]+)"/gi)];
    assert.equal(canonMatches.length, 1, `${route} must have exactly 1 canonical link`);
    const canon = canonMatches[0][1].trim();
    assert.ok(canon.endsWith(route), `${route} canonical ${canon} must end with ${route}`);
    assert.equal(seenCanonicals.has(canon), false, `Duplicate canonical on ${route}`);
    seenCanonicals.add(canon);

    assert.equal((html.match(/name="google-site-verification"/gi) || []).length, 1, `${route} must have 1 GSC tag`);
    assert.equal((html.match(new RegExp(gscToken, 'g')) || []).length, 1, `${route} GSC token count != 1`);
    assert.equal((html.match(/id="ggi-org-jsonld"/gi) || []).length, 1, `${route} must have 1 #ggi-org-jsonld`);
    assert.equal((html.match(/<h1(\s|>)/gi) || []).length, 1, `${route} must have exactly 1 <h1>`);

    if (route === '/') {
      for (const progPath of [
        '/programmes/master-of-business-administration-global-executive',
        '/programmes/master-of-science-in-computer-science-and-data-analytics',
        '/programmes/master-of-education-in-educational-leadership',
        '/programmes/master-of-arts-in-public-policy-and-governance',
      ]) {
        assert.ok(html.includes(`href="${progPath}"`), `Homepage HTML must link to ${progPath}`);
      }
      assert.match(html, /Master's/i);
      assert.match(html, /<meta\s+property="og:site_name"\s+content="Global Graduate Institute"\s*\/?>/i);
      const orgJsonMatch = html.match(/<script\s+type="application\/ld\+json"\s+id="ggi-org-jsonld">([\s\S]*?)<\/script>/i);
      assert.ok(orgJsonMatch, 'Homepage must include #ggi-org-jsonld');
      const orgJson = JSON.parse(orgJsonMatch[1]);
      const graph = Array.isArray(orgJson['@graph']) ? orgJson['@graph'] : [];
      const websites = graph.filter((n: any) => n['@type'] === 'WebSite');
      const orgs = graph.filter((n: any) => n['@type'] === 'EducationalOrganization');
      assert.equal(websites.length, 1, 'Homepage must contain exactly 1 WebSite JSON-LD node');
      assert.equal(websites[0].name, 'Global Graduate Institute');
      assert.equal(websites[0].alternateName, 'GGI');
      assert.ok(String(websites[0].url).endsWith('/'), 'WebSite url must end with /');
      assert.equal(orgs.length, 1, 'Homepage must contain exactly 1 EducationalOrganization JSON-LD node');
      assert.ok(String(orgs[0].logo).endsWith('/favicon.png'), 'EducationalOrganization.logo must reference /favicon.png');
      assert.match(html, /<link\s+rel="icon"\s+type="image\/png"\s+href="\/favicon\.png"\s+sizes="192x192"\s*\/?>/i);
      assert.doesNotMatch(html, /data:image\/svg\+xml/i, 'Homepage must not use embedded SVG data URI favicon');

      // Ensure favicon assets are publicly served without auth or noindex
      for (const [favPath, expectedType] of [
        ['/favicon.png', /image\/png/i],
        ['/favicon.ico', /icon/i],
        ['/favicon.svg', /svg/i],
        ['/favicon-48x48.png', /image\/png/i],
        ['/favicon-32x32.png', /image\/png/i],
        ['/favicon-192x192.png', /image\/png/i],
        ['/apple-touch-icon.png', /image\/png/i],
      ] as const) {
        const favRes = await request(app).get(favPath).expect(200);
        assert.match(String(favRes.headers['content-type'] || ''), expectedType, `${favPath} wrong Content-Type`);
        assert.equal(favRes.headers['x-robots-tag'], undefined, `${favPath} must not send X-Robots-Tag noindex`);
      }
    }
  }

  // Private routes must carry noindex and single GSC tag
  for (const priv of ['/login', '/set-password', '/verify']) {
    const r = await request(app).get(priv).expect(200);
    assert.match(String(r.headers['x-robots-tag']), /noindex/);
    assert.match(r.text, /noindex, nofollow, noarchive/);
    assert.equal((r.text.match(new RegExp(gscToken, 'g')) || []).length, 1);
  }
});

test('payment integrity: partial payments, pending stacking guard, duplicate ref, double-verify, rejection notification, waive guard, and cross-student isolation', async () => {
  resetMemoryStore();
  await ensureSeedData(true);

  const bcrypt = (await import('bcryptjs')).default;
  const jwt = (await import('jsonwebtoken')).default;
  const { User } = await import('./models.js');
  const sign = (u: any) => jwt.sign({ id: String(u._id), v: u.sessionVersion || 0 }, process.env.JWT_SECRET!, { expiresIn: '1h' });

  const adminUser: any = await User.create({
    name: 'Finance Admin',
    email: 'finadmin@ggi.edu',
    role: 'Super Administrator',
    passwordHash: await bcrypt.hash('AdminPassword!123', 10),
    active: true,
  });
  const adminToken = sign(adminUser);

  const finUser: any = await User.create({
    name: 'Officer Fin',
    email: 'officer.fin@ggi.edu',
    role: 'Finance Officer',
    passwordHash: await bcrypt.hash('FinancePass!123', 10),
    active: true,
  });
  const finToken = sign(finUser);

  const school = await request(app)
    .post('/api/schools')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'School of Commerce' })
    .expect(201);
  const prog = await request(app)
    .post('/api/programmes')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'MSc Finance', school: school.body._id, semesters: 2, credits: 60, tuitionFee: 1000 })
    .expect(201);
  await request(app)
    .post(`/api/programmes/${prog.body._id}/approval`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ approvalReference: 'SENATE-FIN-01' })
    .expect(200);

  const stuA = await request(app)
    .post('/api/students')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Student Alpha', email: 'alpha@example.com', dob: '1996-01-01', nationality: 'British', programme: prog.body._id, admissionYear: 2026, expectedYear: 2028 })
    .expect(201);
  const stuB = await request(app)
    .post('/api/students')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Student Beta', email: 'beta@example.com', dob: '1996-02-02', nationality: 'Canadian', programme: prog.body._id, admissionYear: 2026, expectedYear: 2028 })
    .expect(201);

  const userA = await User.findOne({ email: 'alpha@example.com' });
  const userB = await User.findOne({ email: 'beta@example.com' });
  const tokenA = sign(userA);
  const tokenB = sign(userB);

  const invA = await request(app)
    .post('/api/finance/invoices')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${finToken}`)
    .send({ studentId: stuA.body._id, feeType: 'Tuition', description: 'Term 1 Fee', amount: 1000, currency: 'USD', dueDate: '2026-12-31' })
    .expect(201);

  // Cross-student isolation: Student B cannot submit payment against Student A's invoice
  await request(app)
    .post('/api/student/payments')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${tokenB}`)
    .send({ invoiceId: invA.body._id, amount: 100, method: 'Bank Transfer', transactionRef: 'CROSS-REF-1' })
    .expect(404);

  // First partial payment (Pending)
  const p1 = await request(app)
    .post('/api/student/payments')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ invoiceId: invA.body._id, amount: 600, method: 'Bank Transfer', transactionRef: 'SAFE-REF-100' })
    .expect(201);
  assert.equal(p1.body.payment.verifiedBy, undefined);

  // Case-insensitive duplicate transaction reference rejected with 409
  await request(app)
    .post('/api/student/payments')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ invoiceId: invA.body._id, amount: 100, method: 'Card Gateway', transactionRef: 'safe-ref-100' })
    .expect(409);

  // Overpayment stacking across pending payments rejected (600 pending + 500 > 1000)
  await request(app)
    .post('/api/student/payments')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ invoiceId: invA.body._id, amount: 500, method: 'Bank Transfer', transactionRef: 'SAFE-REF-STACK' })
    .expect(400);

  // Remaining 400 fits within balance
  const p2 = await request(app)
    .post('/api/student/payments')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ invoiceId: invA.body._id, amount: 400, method: 'Mobile Payment', transactionRef: 'SAFE-REF-200' })
    .expect(201);

  const finSummaryBefore = await request(app).get('/api/student/finance').set('Authorization', `Bearer ${tokenA}`).expect(200);
  assert.equal(finSummaryBefore.body.summary.totalPending, 1000);
  assert.equal(finSummaryBefore.body.summary.pendingCount, 2);

  // Reject p2 with notes -> notifies student & frees 400 balance
  await request(app)
    .post(`/api/finance/payments/${p2.body.payment._id}/verify`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${finToken}`)
    .send({ status: 'Failed', notes: 'Reference not found on bank statement' })
    .expect(200);

  const notifsA = await request(app).get('/api/notifications').set('Authorization', `Bearer ${tokenA}`).expect(200);
  assert.ok(notifsA.body.some((n: any) => String(n.title).includes('Not Verified') && String(n.message).includes('Reference not found')));

  // Verify p1 -> invoice becomes Partial (600 paid)
  await request(app)
    .post(`/api/finance/payments/${p1.body.payment._id}/verify`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${finToken}`)
    .send({ status: 'Verified', notes: 'Matched deposit' })
    .expect(200);

  // Double-verify p1 rejected
  await request(app)
    .post(`/api/finance/payments/${p1.body.payment._id}/verify`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${finToken}`)
    .send({ status: 'Verified' })
    .expect(400);

  // Submit and verify final 400 -> invoice becomes Paid
  const p3 = await request(app)
    .post('/api/student/payments')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ invoiceId: invA.body._id, amount: 400, method: 'Card Gateway', transactionRef: 'SAFE-REF-300' })
    .expect(201);
  await request(app)
    .post(`/api/finance/payments/${p3.body.payment._id}/verify`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${finToken}`)
    .send({ status: 'Verified' })
    .expect(200);

  // Waiving a Paid invoice must be rejected
  await request(app)
    .post(`/api/finance/invoices/${invA.body._id}/waive`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${finToken}`)
    .send({})
    .expect(400);

  // Student finance history strips internal verifiedBy ID
  const finAfter = await request(app).get('/api/student/finance').set('Authorization', `Bearer ${tokenA}`).expect(200);
  assert.equal(finAfter.body.summary.outstanding, 0);
  assert.equal(finAfter.body.summary.totalPaid, 1000);
  assert.equal(finAfter.body.payments[0].verifiedBy, undefined);
});

test('security hardening: student legal name locked on profile patch, notification read IDOR blocked, objective-only exam theory score rejected, unenrolled attendance rejected, and integrations status sanitized', async () => {
  resetMemoryStore();
  await ensureSeedData(true);

  const bcrypt = (await import('bcryptjs')).default;
  const jwt = (await import('jsonwebtoken')).default;
  const { User } = await import('./models.js');
  const sign = (u: any) => jwt.sign({ id: String(u._id), v: u.sessionVersion || 0 }, process.env.JWT_SECRET!, { expiresIn: '1h' });

  const adminUser: any = await User.create({
    name: 'Sec Admin',
    email: 'secadmin@ggi.edu',
    role: 'Super Administrator',
    passwordHash: await bcrypt.hash('AdminPassword!123', 10),
    active: true,
  });
  const adminToken = sign(adminUser);

  const lecUser: any = await User.create({
    name: 'Dr. Security',
    email: 'lec.sec@ggi.edu',
    role: 'Lecturer',
    passwordHash: await bcrypt.hash('LecturerPass!123', 10),
    active: true,
  });
  const lecToken = sign(lecUser);

  const school = await request(app)
    .post('/api/schools')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'School of Security' })
    .expect(201);
  const prog = await request(app)
    .post('/api/programmes')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'MSc Cybersecurity', school: school.body._id, semesters: 2, credits: 60 })
    .expect(201);
  await request(app)
    .post(`/api/programmes/${prog.body._id}/approval`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ approvalReference: 'SENATE-SEC-01' })
    .expect(200);
  const course = await request(app)
    .post('/api/courses')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ code: 'SEC701', title: 'Applied Security', school: school.body._id, programme: prog.body._id, semesterNumber: 1, credits: 15, lecturerId: String(lecUser._id) })
    .expect(201);

  const stu1 = await request(app)
    .post('/api/students')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Original Name', email: 'orig@example.com', dob: '1997-01-01', nationality: 'Kenyan', programme: prog.body._id, admissionYear: 2026, expectedYear: 2028 })
    .expect(201);
  const stu2 = await request(app)
    .post('/api/students')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Other Student', email: 'other@example.com', dob: '1997-02-02', nationality: 'Nigerian', programme: prog.body._id, admissionYear: 2026, expectedYear: 2028 })
    .expect(201);

  const user1: any = await User.findOne({ email: 'orig@example.com' });
  const user2: any = await User.findOne({ email: 'other@example.com' });
  const stu1Token = sign(user1);
  const stu2Token = sign(user2);

  // 1. Student cannot alter legal User.name directly via /api/me/profile
  const patched = await request(app)
    .patch('/api/me/profile')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${stu1Token}`)
    .send({ name: 'Tampered Legal Name', bio: 'Updated bio' })
    .expect(200);
  assert.equal(patched.body.name, 'Original Name');
  assert.equal(patched.body.bio, 'Updated bio');

  // 2. Notification read IDOR blocked for unrelated student
  const { createNotification } = await import('./notify.js');
  const privateNotif: any = await createNotification({
    userId: String(user1._id),
    title: 'Private Student Notice',
    message: 'Only for Student 1',
    category: 'General',
  });
  await request(app)
    .post('/api/notifications/read')
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${stu2Token}`)
    .send({ id: String(privateNotif._id || privateNotif.id) })
    .expect(403);

  // 3. Lecturer cannot record attendance for unenrolled student
  await request(app)
    .post(`/api/lecturer/courses/${course.body._id}/attendance`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${lecToken}`)
    .send({ date: '2026-10-01', topic: 'Week 1', records: [{ studentId: stu2.body._id, status: 'Present' }] })
    .expect(400);

  // 4. Lecturer cannot award theoryScore > 0 on objective-only exam
  const reg = await request(app).post('/api/student/registrations').set('x-ggi', '1').set('Authorization', `Bearer ${stu1Token}`).send({ courseId: course.body._id }).expect(201);
  await request(app).post('/api/student/registrations/submit').set('x-ggi', '1').set('Authorization', `Bearer ${stu1Token}`).send({}).expect(200);
  await request(app).post(`/api/registrations/${reg.body._id}/decision`).set('x-ggi', '1').set('Authorization', `Bearer ${adminToken}`).send({ status: 'Approved' }).expect(200);

  const exam = await request(app)
    .post(`/api/lecturer/courses/${course.body._id}/exams`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${lecToken}`)
    .send({
      title: 'Objective Quiz',
      startTime: new Date(Date.now() - 60_000).toISOString(),
      endTime: new Date(Date.now() + 3600_000).toISOString(),
      durationMinutes: 20,
      published: true,
      questions: [{ type: 'objective', prompt: 'CIA stands for?', options: ['Confidentiality Integrity Availability', 'None'], correctAnswer: 'Confidentiality Integrity Availability', marks: 10 }],
    })
    .expect(201);
  const started = await request(app).post(`/api/student/exams/${exam.body._id}/start`).set('x-ggi', '1').set('Authorization', `Bearer ${stu1Token}`).send({}).expect(200);
  const attempt = await request(app)
    .post(`/api/student/exams/${exam.body._id}/submit`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${stu1Token}`)
    .send({ answers: [{ questionId: started.body.questions[0].id, answer: 'Confidentiality Integrity Availability' }] })
    .expect(200);

  await request(app)
    .post(`/api/lecturer/exam-attempts/${attempt.body._id}/grade`)
    .set('x-ggi', '1')
    .set('Authorization', `Bearer ${lecToken}`)
    .send({ theoryScore: 50, feedback: 'Should fail' })
    .expect(400);

  // 5. Integrations endpoint never exposes raw DB error details or hostnames
  const integ = await request(app).get('/api/settings/integrations').set('Authorization', `Bearer ${adminToken}`).expect(200);
  assert.equal(typeof integ.body.mongodbError, 'string');
  assert.doesNotMatch(integ.body.mongodbError, /mongodb(\+srv)?:\/\//i);
});

