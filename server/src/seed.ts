import bcrypt from 'bcryptjs';
import {
  AcademicYear,
  CmsContent,
  Course,
  Programme,
  School,
  SemesterConfig,
  Setting,
  User,
} from './models.js';

let seeded = false;

export async function ensureSeedData(force = false) {
  if (seeded && !force) return;
  seeded = true;

  // Bootstrap Super Administrator from env vars if configured
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD && ADMIN_PASSWORD.length >= 12) {
    const existingAdmin = await User.exists({ role: 'Super Administrator' });
    if (!existingAdmin) {
      await User.create({
        name: 'Super Administrator',
        email: ADMIN_EMAIL.toLowerCase(),
        role: 'Super Administrator',
        passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 12),
        active: true,
      });
    }
  }

  // Default grading scale
  if (!(await Setting.findById('scale'))) {
    await Setting.findByIdAndUpdate(
      'scale',
      {
        scale: {
          assignmentWeight: 40,
          passMark: 50,
          bands: [
            { letter: 'A', min: 75, points: 4.0 },
            { letter: 'B+', min: 70, points: 3.5 },
            { letter: 'B', min: 65, points: 3.0 },
            { letter: 'C+', min: 60, points: 2.5 },
            { letter: 'C', min: 50, points: 2.0 },
            { letter: 'F', min: 0, points: 0.0 },
          ],
        },
      },
      { upsert: true, new: true }
    );
  }

  // Default GPA & graduation rules
  if (!(await Setting.findById('gpaRules'))) {
    await Setting.findByIdAndUpdate(
      'gpaRules',
      {
        gpaRules: {
          minGraduationCgpa: 2.0,
          requireFinancialClearance: true,
          roundingDecimals: 2,
          allowRetakeReplacement: true,
        },
      },
      { upsert: true, new: true }
    );
  }

  // Default institutional settings (configurable via Admin Settings & CMS)
  const OFFICIAL_EMAIL = 'globalgraduationinstitute@gmail.com';
  const LEGACY_PLACEHOLDER_EMAILS = new Set(['admissions@ggi.edu.example', 'registry@ggi.edu.example']);
  const LEGACY_PLACEHOLDER_PHONE = '+44 (0) 20 7946 0192';
  const existingInst: any = await Setting.findById('institutional');
  if (!existingInst) {
    await Setting.findByIdAndUpdate(
      'institutional',
      {
        institutional: {
          name: 'Global Graduate Institute',
          shortName: 'GGI',
          motto: 'Knowledge, Leadership and Excellence',
          contactEmail: OFFICIAL_EMAIL,
          supportEmail: OFFICIAL_EMAIL,
          phone: '',
          address: 'Academic Senate House, Global Online Campus',
          applicationFee: 0,
          currency: 'USD',
          notice:
            'Institutional programmes, regulatory status, and governance notices are maintained directly by authorised GGI administrators.',
        },
      },
      { upsert: true, new: true }
    );
  } else if (existingInst.institutional) {
    const inst = { ...existingInst.institutional };
    let changed = false;
    if (!inst.contactEmail || LEGACY_PLACEHOLDER_EMAILS.has(String(inst.contactEmail).toLowerCase())) {
      inst.contactEmail = OFFICIAL_EMAIL;
      changed = true;
    }
    if (!inst.supportEmail || LEGACY_PLACEHOLDER_EMAILS.has(String(inst.supportEmail).toLowerCase())) {
      inst.supportEmail = OFFICIAL_EMAIL;
      changed = true;
    }
    if (String(inst.phone || '').trim() === LEGACY_PLACEHOLDER_PHONE) {
      inst.phone = '';
      changed = true;
    }
    if (inst.applicationFee === 75 || inst.applicationFee === undefined || inst.applicationFee === null) {
      inst.applicationFee = 0;
      changed = true;
    }
    if (changed) {
      await Setting.findByIdAndUpdate('institutional', { institutional: inst }, { new: true });
    }
  }

  // Default academic year & semester config (safe to call repeatedly without duplicates)
  if ((await AcademicYear.countDocuments()) === 0 && !(await AcademicYear.exists({ name: '2026/2027' }))) {
    try {
      await AcademicYear.create({
        name: '2026/2027',
        startDate: '2026-09-01',
        endDate: '2027-07-31',
        current: true,
        events: [
          { title: 'Autumn Postgraduate Orientation', date: '2026-09-07', type: 'Orientation', description: 'Welcome convocation and LMS induction for incoming cohorts.' },
          { title: 'Semester 1 Course Registration Deadline', date: '2026-09-25', type: 'Registration', description: 'Final date for semester module registration and changes.' },
          { title: 'Semester 1 Examination Window', date: '2026-12-14', type: 'Examinations', description: 'Scheduled online assessments and dissertation progress reviews.' },
        ],
      });
    } catch (err: any) {
      if (err?.code !== 11000) throw err;
    }
  }

  if ((await SemesterConfig.countDocuments()) === 0 && !(await SemesterConfig.exists({ academicYear: '2026/2027', number: 1 }))) {
    await SemesterConfig.create({
      academicYear: '2026/2027',
      number: 1,
      name: 'Semester 1 (Autumn 2026)',
      startDate: '2026-09-07',
      endDate: '2026-12-22',
      registrationOpen: true,
      registrationDeadline: '2026-10-15',
      examPeriodStart: '2026-12-10',
      examPeriodEnd: '2026-12-22',
      current: true,
    });
  }

  // Seed academic schools & configurable postgraduate programmes if empty
  if ((await School.countDocuments()) === 0) {
    const sBus = await School.create({
      name: 'School of Business & Executive Leadership',
      code: 'SBEL',
      deanName: 'Office of the Dean (Configurable)',
      description: 'Postgraduate management, finance, governance, and global leadership studies.',
    });
    const sComp = await School.create({
      name: 'School of Computing & Data Science',
      code: 'SCDS',
      deanName: 'Office of the Dean (Configurable)',
      description: 'Applied computer science, machine intelligence, cybersecurity, and data engineering.',
    });
    const sEdu = await School.create({
      name: 'School of Education & Social Leadership',
      code: 'SESL',
      deanName: 'Office of the Dean (Configurable)',
      description: 'Educational leadership, curriculum research, and higher-education pedagogy.',
    });
    const sPol = await School.create({
      name: 'School of Public Policy & Global Governance',
      code: 'SPPG',
      deanName: 'Office of the Dean (Configurable)',
      description: 'International policy analysis, public administration, and sustainable development.',
    });

    const progs = [
      {
        school: sBus._id,
        name: 'Master of Business Administration (Global Executive)',
        code: 'MBA-GE',
        awardLevel: 'Master of Business Administration',
        description: 'Strategic leadership, corporate finance, organisational governance, and international operations for experienced professionals.',
        admissionRequirements: 'Recognised Bachelor degree (or equivalent) plus minimum two years of professional or managerial experience.',
        duration: '24 Months',
        studyMode: 'Blended Executive',
        semesters: 4,
        credits: 120,
        tuitionFee: 8400,
        currency: 'USD',
        imageUrl: '/assets/images/programme_business_exec_1797275954838.jpg',
        approvalReference: 'SEN-PROVISIONAL-MBA-01',
        curriculum: [
          { code: 'MBA701', title: 'Strategic Management & Governance', credits: 15, semesterNumber: 1, core: true },
          { code: 'MBA702', title: 'Managerial Economics & Quantitative Methods', credits: 15, semesterNumber: 1, core: true },
          { code: 'MBA711', title: 'Corporate Finance & Risk Architecture', credits: 15, semesterNumber: 2, core: true },
          { code: 'MBA799', title: 'Executive Capstone Dissertation', credits: 30, semesterNumber: 4, core: true },
        ],
      },
      {
        school: sComp._id,
        name: 'Master of Science in Computer Science & Data Analytics',
        code: 'MSC-CSDA',
        awardLevel: 'Master of Science',
        description: 'Advanced distributed systems, statistical learning, data engineering, and research methodology.',
        admissionRequirements: 'Honours degree in Computing, Engineering, Mathematics, or related quantitative discipline.',
        duration: '24 Months',
        studyMode: 'Online Full-Time',
        semesters: 4,
        credits: 120,
        tuitionFee: 7800,
        currency: 'USD',
        imageUrl: '/assets/images/programme_computing_lab_1797275953912.jpg',
        approvalReference: 'SEN-PROVISIONAL-MSC-02',
        curriculum: [
          { code: 'CS701', title: 'Advanced Algorithms & Distributed Systems', credits: 15, semesterNumber: 1, core: true },
          { code: 'CS704', title: 'Applied Machine Learning & Statistical Inference', credits: 15, semesterNumber: 1, core: true },
          { code: 'CS712', title: 'Research Methods & Ethics in Computing', credits: 15, semesterNumber: 2, core: true },
          { code: 'CS799', title: 'MSc Research Dissertation', credits: 30, semesterNumber: 4, core: true },
        ],
      },
      {
        school: sEdu._id,
        name: 'Master of Education in Educational Leadership',
        code: 'MED-EL',
        awardLevel: 'Master of Education',
        description: 'Academic quality assurance, institutional leadership, curriculum innovation, and comparative education policy.',
        admissionRequirements: 'Bachelor degree in Education or related field; teaching or institutional leadership background recommended.',
        duration: '18 Months',
        studyMode: 'Online Part-Time',
        semesters: 3,
        credits: 90,
        tuitionFee: 6200,
        currency: 'USD',
        imageUrl: '/assets/images/programme_education_seminar_1797275954758.jpg',
        approvalReference: 'SEN-PROVISIONAL-MED-03',
        curriculum: [
          { code: 'EDU701', title: 'Foundations of Educational Leadership', credits: 15, semesterNumber: 1, core: true },
          { code: 'EDU703', title: 'Curriculum Design & Assessment Standards', credits: 15, semesterNumber: 1, core: true },
          { code: 'EDU790', title: 'Educational Research Thesis', credits: 30, semesterNumber: 3, core: true },
        ],
      },
      {
        school: sPol._id,
        name: 'Master of Arts in Public Policy & Governance',
        code: 'MA-PPG',
        awardLevel: 'Master of Arts',
        description: 'Evidence-based policy design, regulatory ethics, fiscal governance, and international institutional frameworks.',
        admissionRequirements: 'Recognised Bachelor degree in Social Sciences, Law, Economics, or Humanities.',
        duration: '18 Months',
        studyMode: 'Online Full-Time',
        semesters: 3,
        credits: 90,
        tuitionFee: 6500,
        currency: 'USD',
        imageUrl: '/assets/images/research_innovation_hall_1797275954906.jpg',
        approvalReference: 'SEN-PROVISIONAL-MA-04',
        curriculum: [
          { code: 'POL701', title: 'Public Policy Analysis & Institutional Design', credits: 15, semesterNumber: 1, core: true },
          { code: 'POL705', title: 'Global Governance & Regulatory Law', credits: 15, semesterNumber: 1, core: true },
          { code: 'POL790', title: 'Policy Research Dissertation', credits: 30, semesterNumber: 3, core: true },
        ],
      },
    ];

    for (const p of progs) {
      let createdProg: any = await Programme.findOne({ name: p.name });
      if (!createdProg) {
        try {
          createdProg = await Programme.create(p);
        } catch (err: any) {
          if (err?.code === 11000) createdProg = await Programme.findOne({ name: p.name });
          else throw err;
        }
      }
      if (!createdProg) continue;
      for (const mod of p.curriculum) {
        if (await Course.exists({ code: mod.code })) continue;
        try {
          await Course.create({
            code: mod.code,
            title: mod.title,
            school: p.school,
            programme: createdProg._id,
            semesterNumber: mod.semesterNumber,
            credits: mod.credits,
            description: `Postgraduate module within ${p.name}.`,
            schedule: 'Weekly Seminar · Online Live & Asynchronous',
            roomOrLink: 'GGI Virtual Seminar Room',
            maxCapacity: 120,
          });
        } catch (err: any) {
          if (err?.code !== 11000) throw err;
        }
      }
    }
  }

  // Editable CMS content (no fabricated accreditation, partnerships, or fake testimonials)
  if ((await CmsContent.countDocuments()) === 0) {
    const items = [
      {
        section: 'about',
        title: 'Institutional Overview & Mission',
        category: 'Vision & Mission',
        summary: 'Advancing postgraduate scholarship through structured academic governance, accessible online delivery, and rigorous research standards.',
        body: 'Global Graduate Institute (GGI) is structured around four academic schools dedicated to postgraduate certificates, diplomas, taught master’s programmes, and doctoral research. This platform manages admissions, curriculum delivery, examinations, faculty supervision, and verifiable academic records. Administrators can update this statement and publish formal governance and accreditation documentation through the CMS console.',
        order: 1,
      },
      {
        section: 'about',
        title: 'Academic Philosophy & Governance Structure',
        category: 'Governance',
        summary: 'Separation of duties between teaching, examination marking, academic approval, and credential issuance.',
        body: 'GGI enforces clear academic integrity controls: lecturers record assessments and submit provisional grades, independent examination officers and academic directors review and approve official results, and graduation awards require verified credit completion and senate sign-off before certificates are generated.',
        order: 2,
      },
      {
        section: 'about',
        title: 'Core Institutional Values',
        category: 'Core Values',
        summary: 'Knowledge, Leadership and Excellence across global postgraduate communities.',
        body: '1. Scholarly Rigour: Evidence-based inquiry and transparent assessment.\n2. Ethical Leadership: Accountability in academic governance and professional practice.\n3. Global Access: Flexible online delivery engineered for working scholars worldwide.',
        order: 3,
      },
      {
        section: 'about',
        title: 'Institutional Leadership Directory',
        category: 'Leadership',
        summary: 'Academic Senate, Office of the President, Academic Directorate, and Office of the Registrar.',
        body: 'Leadership appointments, council members, and verified external accreditation references can be maintained directly by the Super Administrator in the CMS and Settings console without modifying source code.',
        order: 4,
      },
      {
        section: 'research',
        title: 'Applied Data Science & Algorithmic Governance',
        category: 'School of Computing & Data Science',
        summary: 'Graduate research cluster examining transparent statistical modelling, distributed computation, and responsible AI evaluation.',
        body: 'Postgraduate fellows collaborate with faculty supervisors on reproducible computational methodologies, secure systems design, and quantitative decision science.',
        imageUrl: '/assets/images/programme_computing_lab_1797275953912.jpg',
        order: 1,
      },
      {
        section: 'research',
        title: 'Sustainable Public Institutions & Executive Strategy',
        category: 'School of Business & Public Policy',
        summary: 'Cross-disciplinary research on fiscal resilience, educational access, and international governance standards.',
        body: 'Master’s and doctoral candidates examine institutional design, ethical corporate leadership, and measurable policy outcomes.',
        imageUrl: '/assets/images/research_innovation_hall_1797275954906.jpg',
        order: 2,
      },
      {
        section: 'news',
        title: '2026/2027 Postgraduate Admissions Open',
        category: 'Admissions',
        date: '2026-12-01',
        summary: 'Applications are now open through the online Admissions Portal for taught postgraduate programmes.',
        body: 'Prospective applicants can register an applicant account, select an approved postgraduate programme, upload supporting academic documentation, and track application decisions and offer letters online.',
        imageUrl: '/assets/images/hero_campus_graduates_1797275953593.jpg',
        order: 1,
      },
      {
        section: 'news',
        title: 'Online Document Verification & QR Registry Live',
        category: 'Academic Registry',
        date: '2026-12-10',
        summary: 'Employers and institutions can verify GGI transcripts and graduation certificates directly online.',
        body: 'Every official transcript and graduation certificate issued by the Academic Registry includes a unique cryptographic verification code and QR code linked to the public verification registry.',
        imageUrl: '/assets/images/programme_education_seminar_1797275954758.jpg',
        order: 2,
      },
      {
        section: 'faq',
        title: 'How do I apply for a postgraduate programme at GGI?',
        category: 'Admissions',
        summary: 'Create an applicant account, choose an available programme, and submit your online application.',
        body: 'Navigate to Apply Now or Admissions, create an applicant account, complete your personal and academic history details, and submit your application. You can sign in at any time to track review progress and download your offer letter once approved.',
        order: 1,
      },
      {
        section: 'faq',
        title: 'How are academic results and certificates verified?',
        category: 'Registry',
        summary: 'All official results undergo multi-stage academic approval, and certificates carry a QR verification number.',
        body: 'Only results formally approved by an Examination Officer or Academic Director appear on official transcripts. Any third party can validate a certificate or transcript number via the public Verify Document page without exposing private student grades.',
        order: 2,
      },
      {
        section: 'faq',
        title: 'What study modes are supported?',
        category: 'Programmes',
        summary: 'Online Full-Time, Online Part-Time, Blended Executive, and Research pathways.',
        body: 'Each programme specifies its study mode, duration, credit requirements, and curriculum in the Programmes directory. Course materials, weekly lessons, assignments, and timed examinations are delivered through the GGI Student Portal.',
        order: 3,
      },
    ];
    for (const item of items) {
      if (!(await CmsContent.exists({ section: item.section, title: item.title }))) {
        await CmsContent.create(item);
      }
    }
  }
}
