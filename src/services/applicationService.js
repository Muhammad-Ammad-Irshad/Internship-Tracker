const fs = require('fs/promises');
const path = require('path');
const {
  Application,
  Company,
  Internship,
  Notification,
  StatusHistory,
  StudentProfile,
  User,
  sequelize
} = require('../models');
const { ConflictError, ForbiddenError, NotFoundError, ValidationError } = require('../errors/AppError');
const { isValidTransition } = require('./statusTransitions');
const notificationSocket = require('../sockets/notificationSocket');

const projectRoot = path.resolve(__dirname, '..', '..');
const uploadsRoot = path.join(projectRoot, 'uploads');

/**
 * Submit an application and save a point-in-time profile and CV snapshot.
 *
 * @param {number} studentId - ID of the student submitting the application.
 * @param {number} internshipId - ID of the internship being applied to.
 * @returns {Promise<object>} The created application.
 * @throws {NotFoundError} If the internship or student profile does not exist.
 * @throws {ValidationError} If the internship, profile, or CV is not eligible.
 * @throws {ConflictError} If the student has already applied to the internship.
 */
async function submitApplication(studentId, internshipId) {
  let copiedSnapshotFile;
  let employerNotification;
  let application;

  try {
    application = await sequelize.transaction(async (transaction) => {
      const internship = await Internship.findByPk(internshipId, {
        include: [{
          model: Company,
          as: 'company'
        }],
        transaction
      });

      if (!internship) {
        throw new NotFoundError('Internship not found.');
      }

      if (internship.approval_status !== 'approved'
        || internship.company?.approval_status !== 'approved') {
        throw new ValidationError('This internship is not approved for applications.');
      }

      const submittedAt = new Date();
      if (submittedAt >= new Date(internship.closes_at)) {
        throw new ValidationError('Applications must be submitted before the closing date and time.');
      }

      const profile = await StudentProfile.findOne({
        where: { user_id: studentId },
        include: [{
          model: User,
          as: 'user'
        }],
        transaction
      });

      if (!profile || !profile.user) {
        throw new NotFoundError('Student profile not found.');
      }
      if (!profile.cv_path || !String(profile.cv_path).trim()) {
        throw new ValidationError('A CV must be uploaded before applying.');
      }
      if (!profile.program || !String(profile.program).trim()
        || profile.semester === null
        || profile.semester === undefined
        || String(profile.semester).trim() === '') {
        throw new ValidationError('Program and semester are required before applying.');
      }

      const existingApplication = await Application.findOne({
        where: {
          student_id: studentId,
          internship_id: internshipId
        },
        transaction
      });
      if (existingApplication) {
        throw new ConflictError('You have already applied to this internship.');
      }

      const sourceCvPath = path.isAbsolute(profile.cv_path)
        ? profile.cv_path
        : path.resolve(projectRoot, profile.cv_path);
      const originalName = profile.cv_original_name || path.basename(profile.cv_path);
      const safeFilename = path.basename(String(originalName).replace(/[\\/]/g, path.sep));
      const snapshot = {
        student_name: profile.user.name,
        email: profile.user.email,
        program: profile.program,
        semester: profile.semester,
        cgpa: profile.cgpa,
        skills: Array.isArray(profile.skills) ? [...profile.skills] : [],
        phone: profile.phone,
        cv_original_name: originalName,
        submitted_at: submittedAt
      };

      const application = await Application.create({
        student_id: studentId,
        internship_id: internshipId,
        status: 'Submitted',
        snapshot
      }, { transaction });

      const snapshotDirectory = path.join(uploadsRoot, 'snapshots');
      await fs.mkdir(snapshotDirectory, { recursive: true });
      const snapshotFilename = `${application.id}-${safeFilename}`;
      const snapshotPath = path.join(snapshotDirectory, snapshotFilename);
      await fs.copyFile(sourceCvPath, snapshotPath, fs.constants.COPYFILE_EXCL);
      copiedSnapshotFile = snapshotPath;

      const storedSnapshotPath = `uploads/snapshots/${snapshotFilename}`;
      await application.update({
        cv_snapshot_path: storedSnapshotPath
      }, { transaction });

      await StatusHistory.create({
        application_id: application.id,
        from_status: null,
        to_status: 'Submitted',
        actor_id: studentId,
        created_at: submittedAt
      }, { transaction });
      const notification = await Notification.create({
        user_id: internship.company.user_id,
        message: `New application received for ${internship.title}.`,
        link: `/employer/applications/${application.id}`,
        created_at: submittedAt
      }, { transaction });
      employerNotification = {
        recipientId: internship.company.user_id,
        internshipTitle: internship.title,
        notification
      };

      return application;
    });
  } catch (error) {
    if (copiedSnapshotFile) {
      try {
        await fs.unlink(copiedSnapshotFile);
      } catch (cleanupError) {
        if (cleanupError.code !== 'ENOENT') {
          error.cleanupError = cleanupError;
        }
      }
    }

    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new ConflictError('You have already applied to this internship.');
    }
    throw error;
  }

  if (employerNotification) {
    const { notification, recipientId, internshipTitle } = employerNotification;
    notificationSocket.notifyUser(recipientId, {
      id: notification.id,
      message: notification.message,
      internshipTitle,
      status: 'Submitted',
      link: notification.link,
      createdAt: notification.created_at,
      isRead: notification.is_read
    });
  }
  return application;
}

/**
 * Change an application's status and record the status change and notification.
 *
 * @param {{id: number, role: string}} actor - Authenticated student or employer.
 * @param {number} applicationId - ID of the application to update.
 * @param {string} newStatus - Requested application status.
 * @param {{transaction?: import('sequelize').Transaction}} [options] - Existing transaction for a larger atomic workflow.
 * @returns {Promise<object>} The updated application.
 * @throws {NotFoundError} If the application does not exist.
 * @throws {ForbiddenError} If the actor is not authorized to change the status.
 * @throws {ValidationError} If the requested transition is not allowed.
 * @throws {ConflictError} If the internship has no remaining selection capacity.
 */
async function changeStatus(actor, applicationId, newStatus, { transaction: existingTransaction } = {}) {
  const notifications = [];
  const updateApplication = async (transaction) => {
    const currentApplication = await Application.findByPk(applicationId, {
      include: [{
        model: Internship,
        as: 'internship',
        include: [{
          model: Company,
          as: 'company'
        }]
      }],
      transaction,
      lock: {
        level: transaction.LOCK.UPDATE,
        of: Application
      }
    });

    if (!currentApplication) {
      throw new NotFoundError('Application not found.');
    }

    const isOwnerStudent = actor?.role === 'student'
      && currentApplication.student_id === actor.id;
    const isOwnerEmployer = newStatus !== 'Withdrawn'
      && actor?.role === 'employer'
      && currentApplication.internship?.company?.user_id === actor.id;
    if ((newStatus === 'Withdrawn' && !isOwnerStudent)
      || (newStatus !== 'Withdrawn' && !isOwnerEmployer)) {
      throw new ForbiddenError('You are not allowed to change this application status.');
    }

    if (!isValidTransition(currentApplication.status, newStatus)) {
      throw new ValidationError(
        `Cannot change application status from ${currentApplication.status} to ${newStatus}.`
      );
    }

    if (newStatus === 'Selected') {
      const internship = await Internship.findByPk(currentApplication.internship_id, {
        transaction,
        lock: transaction.LOCK.UPDATE
      });

      if (!internship) {
        throw new NotFoundError('Internship not found.');
      }

      const selectedCount = await Application.count({
        where: {
          internship_id: currentApplication.internship_id,
          status: 'Selected'
        },
        transaction
      });
      if (selectedCount >= internship.positions) {
        throw new ConflictError('All positions for this internship have been filled.');
      }
    }

    const fromStatus = currentApplication.status;
    const changedAt = new Date();
    await currentApplication.update({ status: newStatus }, { transaction });
    await StatusHistory.create({
      application_id: currentApplication.id,
      from_status: fromStatus,
      to_status: newStatus,
      actor_id: actor.id,
      created_at: changedAt
    }, { transaction });
    const statusMessage = newStatus === 'Interview Scheduled'
      ? `An interview has been scheduled for ${currentApplication.internship.title}.`
      : `Your application status has been updated to ${newStatus}.`;
    const statusNotification = await Notification.create({
      user_id: currentApplication.student_id,
      message: statusMessage,
      link: `/student/applications/${currentApplication.id}`,
      created_at: changedAt
    }, { transaction });
    notifications.push({
      userId: currentApplication.student_id,
      payload: {
        id: statusNotification.id,
        message: statusNotification.message,
        internshipTitle: currentApplication.internship.title,
        status: newStatus,
        link: statusNotification.link,
        createdAt: statusNotification.created_at,
        isRead: statusNotification.is_read
      }
    });

    if (newStatus === 'Withdrawn' && isOwnerStudent) {
      const employerNotification = await Notification.create({
        user_id: currentApplication.internship.company.user_id,
        message: `A student withdrew their application for ${currentApplication.internship.title}.`,
        link: `/employer/applications/${currentApplication.id}`,
        created_at: changedAt
      }, { transaction });
      notifications.push({
        userId: employerNotification.user_id,
        payload: {
          id: employerNotification.id,
          message: employerNotification.message,
          internshipTitle: currentApplication.internship.title,
          status: newStatus,
          link: employerNotification.link,
          createdAt: employerNotification.created_at,
          isRead: employerNotification.is_read
        }
      });
    }

    return currentApplication;
  };

  let application;
  if (existingTransaction) {
    application = await updateApplication(existingTransaction);
    existingTransaction.afterCommit(() => notifyStatusChange(notifications));
  } else {
    application = await sequelize.transaction(updateApplication);
    notifyStatusChange(notifications);
  }
  return application;
}

function notifyStatusChange(notifications) {
  notifications.forEach(({ userId, payload }) => {
    notificationSocket.notifyUser(userId, payload);
  });
}

/**
 * Get an application's status history in chronological order.
 *
 * @param {number} applicationId - ID of the application.
 * @returns {Promise<object[]>} Status history entries ordered by creation time.
 */
async function getApplicationHistory(applicationId) {
  return StatusHistory.findAll({
    where: { application_id: applicationId },
    order: [['created_at', 'ASC'], ['id', 'ASC']]
  });
}

module.exports = { submitApplication, changeStatus, getApplicationHistory };
