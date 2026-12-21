const fs = require('fs/promises');
const path = require('path');
const { Op } = require('sequelize');
const {
  Application,
  Company,
  Interview,
  Internship,
  StatusHistory,
  StudentProfile,
  User,
  sequelize
} = require('../models');
const { NotFoundError, ValidationError } = require('../errors/AppError');
const { STATUSES, isValidTransition } = require('./statusTransitions');
const applicationService = require('./applicationService');

const projectRoot = path.resolve(__dirname, '..', '..');
const cvsRoot = path.resolve(projectRoot, 'uploads', 'cvs');
const activeStatuses = ['Submitted', 'Under Review', 'Shortlisted', 'Interview Scheduled'];

function assertId(id, label) {
  if (!Number.isInteger(id) || id < 1) {
    throw new ValidationError(`${label} must be a positive integer.`);
  }
}

function parseSkills(value) {
  const skills = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];
  return [...new Set(skills.map((skill) => String(skill).trim()).filter(Boolean))];
}

function profileCompletion(profile) {
  const completed = [
    Boolean(profile.program && profile.program.trim()),
    profile.semester !== null && profile.semester !== undefined,
    profile.cgpa !== null && profile.cgpa !== undefined,
    Array.isArray(profile.skills) && profile.skills.length > 0,
    Boolean(profile.phone && profile.phone.trim()),
    Boolean(profile.cv_path)
  ].filter(Boolean).length;
  return {
    percent: Math.round((completed / 6) * 100),
    completed,
    total: 6
  };
}

function applicationIncludes() {
  return [
    {
      model: Internship,
      as: 'internship',
      include: [{ model: Company, as: 'company' }]
    },
    {
      model: StatusHistory,
      as: 'statusHistory',
      separate: true,
      order: [['created_at', 'ASC'], ['id', 'ASC']],
      include: [{ model: User, as: 'actor', attributes: ['id', 'name', 'role'] }]
    },
    {
      model: Interview,
      as: 'interviews',
      separate: true,
      order: [['scheduled_at', 'ASC'], ['id', 'ASC']]
    }
  ];
}

function presentApplication(application) {
  const record = application.get({ plain: true });
  return {
    ...record,
    canWithdraw: isValidTransition(record.status, 'Withdrawn')
  };
}

function resolveCvPath(storedPath) {
  if (typeof storedPath !== 'string' || !storedPath.trim()) {
    throw new NotFoundError('CV not found.');
  }
  const filePath = path.resolve(projectRoot, storedPath);
  const relativePath = path.relative(cvsRoot, filePath);
  if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new ValidationError('The stored CV path is invalid.');
  }
  return filePath;
}

async function removeFile(filePath) {
  if (!filePath) {
    return;
  }
  try {
    await fs.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
  }
}

async function validatePdfUpload(file) {
  if (!file) {
    return;
  }
  if (file.mimetype !== 'application/pdf'
    || path.extname(file.originalname || '').toLowerCase() !== '.pdf'
    || file.size > 2 * 1024 * 1024) {
    throw new ValidationError('Upload a PDF file no larger than 2 MB.');
  }
  const fileHandle = await fs.open(file.path, 'r');
  let signature;
  try {
    signature = Buffer.alloc(5);
    await fileHandle.read(signature, 0, signature.length, 0);
  } finally {
    await fileHandle.close();
  }
  if (signature.toString('ascii') !== '%PDF-') {
    throw new ValidationError('The uploaded file is not a valid PDF.');
  }
}

function normalizeProfileData(profileData) {
  if (!profileData || typeof profileData !== 'object' || Array.isArray(profileData)) {
    throw new ValidationError('Profile information is invalid.');
  }
  const program = typeof profileData.program === 'string' ? profileData.program.trim() : '';
  const semesterInput = profileData.semester === undefined ? '' : String(profileData.semester).trim();
  const cgpaInput = profileData.cgpa === undefined ? '' : String(profileData.cgpa).trim();
  const phone = typeof profileData.phone === 'string' ? profileData.phone.trim() : '';
  const skills = parseSkills(profileData.skills);
  if (program.length > 150) {
    throw new ValidationError('Program must be 150 characters or fewer.');
  }
  if (semesterInput
    && (!/^\d+$/.test(semesterInput) || Number(semesterInput) < 1 || Number(semesterInput) > 30)) {
    throw new ValidationError('Semester must be a whole number between 1 and 30.');
  }
  const cgpa = cgpaInput ? Number(cgpaInput) : null;
  if (cgpaInput && (!Number.isFinite(cgpa) || cgpa < 0 || cgpa > 4)) {
    throw new ValidationError('CGPA must be between 0 and 4.');
  }
  if (phone.length > 40) {
    throw new ValidationError('Phone must be 40 characters or fewer.');
  }
  if (skills.some((skill) => skill.length > 80) || skills.length > 30) {
    throw new ValidationError('Enter up to 30 skills, each 80 characters or fewer.');
  }
  return {
    program: program || null,
    semester: semesterInput ? Number(semesterInput) : null,
    cgpa,
    skills,
    phone: phone || null
  };
}

/**
 * Load the student's profile and calculate its completion progress.
 *
 * @param {number} studentId - Authenticated student's user ID.
 * @returns {Promise<object>} Profile, account details, and completion data.
 * @throws {ValidationError} If the student ID is invalid.
 * @throws {NotFoundError} If the student profile does not exist.
 */
async function getProfile(studentId) {
  assertId(studentId, 'Student ID');
  const profile = await StudentProfile.findOne({
    where: { user_id: studentId },
    include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email'] }]
  });
  if (!profile) {
    throw new NotFoundError('Student profile not found.');
  }
  return {
    profile,
    completion: profileCompletion(profile)
  };
}

/**
 * Save student profile fields and optionally replace the student's PDF CV.
 *
 * @param {number} studentId - Authenticated student's user ID.
 * @param {{program?: string, semester?: string|number, cgpa?: string|number, skills?: string|string[], phone?: string}} profileData - Submitted profile values.
 * @param {object} [uploadedFile] - Multer file saved under uploads/cvs.
 * @returns {Promise<object>} Updated profile and completion data.
 * @throws {ValidationError} If profile values or the uploaded PDF are invalid.
 * @throws {NotFoundError} If the student profile does not exist.
 */
async function updateProfile(studentId, profileData, uploadedFile) {
  assertId(studentId, 'Student ID');
  let updatedProfile;
  let oldCvPath;
  try {
    const values = normalizeProfileData(profileData);
    await validatePdfUpload(uploadedFile);
    updatedProfile = await sequelize.transaction(async (transaction) => {
      const profile = await StudentProfile.findOne({
        where: { user_id: studentId },
        transaction,
        lock: transaction.LOCK.UPDATE
      });
      if (!profile) {
        throw new NotFoundError('Student profile not found.');
      }

      const profileValues = { ...values };
      if (uploadedFile) {
        oldCvPath = profile.cv_path;
        profileValues.cv_path = `uploads/cvs/${path.basename(uploadedFile.filename)}`;
        profileValues.cv_original_name = path.basename(uploadedFile.originalname);
      }
      await profile.update(profileValues, { transaction });
      return profile;
    });
  } catch (error) {
    if (uploadedFile) {
      try {
        await removeFile(uploadedFile.path);
      } catch (cleanupError) {
        error.cleanupError = cleanupError;
        console.error('Unable to remove rejected CV upload.', cleanupError);
      }
    }
    throw error;
  }

  if (uploadedFile && oldCvPath) {
    try {
      await removeFile(resolveCvPath(oldCvPath));
    } catch (cleanupError) {
      console.error('Unable to remove the replaced CV file.', cleanupError);
    }
  }
  return {
    profile: updatedProfile,
    completion: profileCompletion(updatedProfile)
  };
}

/**
 * Resolve the authenticated student's saved CV for download.
 *
 * @param {number} studentId - Authenticated student's user ID.
 * @returns {Promise<{filePath: string, downloadName: string}>} CV file and original download name.
 * @throws {ValidationError} If the student ID or stored path is invalid.
 * @throws {NotFoundError} If no profile or CV exists.
 */
async function getCvDownload(studentId) {
  const { profile } = await getProfile(studentId);
  const filePath = resolveCvPath(profile.cv_path);
  try {
    await fs.access(filePath);
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new NotFoundError('CV not found.');
    }
    throw error;
  }
  return {
    filePath,
    downloadName: path.basename(profile.cv_original_name || filePath)
  };
}

/**
 * List the student's applications with company, history, and interview details.
 *
 * @param {number} studentId - Authenticated student's user ID.
 * @returns {Promise<object[]>} Applications in newest-submission order.
 * @throws {ValidationError} If the student ID is invalid.
 */
async function getApplications(studentId) {
  assertId(studentId, 'Student ID');
  const applications = await Application.findAll({
    where: { student_id: studentId },
    include: applicationIncludes(),
    order: [['id', 'DESC']]
  });
  return applications.map(presentApplication);
}

/**
 * Load one student's application while concealing applications owned by others.
 *
 * @param {number} studentId - Authenticated student's user ID.
 * @param {number} applicationId - Application ID.
 * @returns {Promise<object>} Application with internship, history, and interview details.
 * @throws {ValidationError} If either ID is invalid.
 * @throws {NotFoundError} If the application does not exist or is not owned by the student.
 */
async function getApplicationDetails(studentId, applicationId) {
  assertId(studentId, 'Student ID');
  assertId(applicationId, 'Application ID');
  const application = await Application.findByPk(applicationId, {
    include: applicationIncludes()
  });
  if (!application || application.student_id !== studentId) {
    throw new NotFoundError('Application not found.');
  }
  return presentApplication(application);
}

/**
 * Get dashboard statistics, upcoming interviews, and internships closing soon.
 *
 * @param {number} studentId - Authenticated student's user ID.
 * @returns {Promise<object>} Dashboard statistics and student-specific activity.
 * @throws {ValidationError} If the student ID is invalid.
 */
async function getDashboardData(studentId) {
  const applications = await getApplications(studentId);
  const now = new Date();
  const upcomingInterviews = applications.flatMap((application) => (
    application.status === 'Interview Scheduled'
      ? (application.interviews || [])
        .filter((interview) => new Date(interview.scheduled_at) >= now)
        .map((interview) => ({ ...interview, application }))
      : []
  )).sort((left, right) => (
    new Date(left.scheduled_at) - new Date(right.scheduled_at)
  ));
  const applicationsByStatus = {
    labels: STATUSES,
    values: STATUSES.map((status) => (
      applications.filter((application) => application.status === status).length
    ))
  };
  const closingSoon = await Internship.findAll({
    where: {
      approval_status: 'approved',
      closes_at: { [Op.gt]: now }
    },
    include: [{
      model: Company,
      as: 'company',
      where: { approval_status: 'approved' },
      required: true
    }],
    order: [['closes_at', 'ASC']],
    limit: 5
  });

  return {
    totalApplications: applications.length,
    activeApplications: applications.filter((application) => activeStatuses.includes(application.status)).length,
    shortlisted: applications.filter((application) => application.status === 'Shortlisted').length,
    interviews: applications.filter((application) => application.status === 'Interview Scheduled').length,
    selected: applications.filter((application) => application.status === 'Selected').length,
    upcomingInterviews,
    applicationsByStatus,
    closingSoon
  };
}

/**
 * Submit an application through the shared application service.
 *
 * @param {number} studentId - Authenticated student's user ID.
 * @param {number} internshipId - Internship ID.
 * @returns {Promise<object>} The created application.
 * @throws {import('../errors/AppError').AppError} If application submission is not allowed.
 */
async function submitApplication(studentId, internshipId) {
  assertId(studentId, 'Student ID');
  assertId(internshipId, 'Internship ID');
  return applicationService.submitApplication(studentId, internshipId);
}

/**
 * Withdraw an application through the shared status transition service.
 *
 * @param {number} studentId - Authenticated student's user ID.
 * @param {number} applicationId - Application ID.
 * @returns {Promise<object>} The updated application.
 * @throws {import('../errors/AppError').AppError} If the application cannot be withdrawn.
 */
async function withdrawApplication(studentId, applicationId) {
  assertId(studentId, 'Student ID');
  assertId(applicationId, 'Application ID');
  return applicationService.changeStatus(
    { id: studentId, role: 'student' },
    applicationId,
    'Withdrawn'
  );
}

module.exports = {
  getApplicationDetails,
  getApplications,
  getCvDownload,
  getDashboardData,
  getProfile,
  submitApplication,
  updateProfile,
  withdrawApplication
};
