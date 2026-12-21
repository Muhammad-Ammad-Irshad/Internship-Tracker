const {
  Application,
  Company,
  Interview,
  Internship,
  Notification,
  sequelize
} = require('../models');
const { ForbiddenError, NotFoundError, ValidationError } = require('../errors/AppError');
const applicationService = require('./applicationService');
const notificationSocket = require('../sockets/notificationSocket');

function assertId(id, label) {
  if (!Number.isInteger(id) || id < 1) {
    throw new ValidationError(`${label} must be a positive integer.`);
  }
}

/**
 * Schedule or reschedule an interview for an employer-owned application.
 *
 * A first interview is allowed only for a Shortlisted application; the shared
 * application service records the transition to Interview Scheduled in the same
 * transaction as the interview write.
 *
 * @param {number} employerId - Authenticated employer's user ID.
 * @param {number} applicationId - Application ID for the interview.
 * @param {Date|string} scheduledAt - Future interview date and time.
 * @param {string} locationOrLink - Interview location or meeting URL.
 * @param {string} notes - Optional interview notes.
 * @returns {Promise<object>} The created or updated interview.
 * @throws {ValidationError} If the date, location, notes, or application status is invalid.
 * @throws {NotFoundError} If the application does not exist.
 * @throws {ForbiddenError} If another employer owns the application.
 */
async function scheduleInterview(employerId, applicationId, scheduledAt, locationOrLink, notes) {
  assertId(employerId, 'Employer ID');
  assertId(applicationId, 'Application ID');
  const interviewDate = new Date(scheduledAt);
  const location = typeof locationOrLink === 'string' ? locationOrLink.trim() : '';
  const interviewNotes = typeof notes === 'string' ? notes.trim() : '';
  if (Number.isNaN(interviewDate.getTime()) || interviewDate <= new Date()) {
    throw new ValidationError('The interview date and time must be in the future.');
  }
  if (!location || location.length > 255) {
    throw new ValidationError('Enter an interview location or meeting link of 1 to 255 characters.');
  }
  if (interviewNotes.length > 5000) {
    throw new ValidationError('Interview notes must be 5000 characters or fewer.');
  }

  const result = await sequelize.transaction(async (transaction) => {
    const application = await Application.findByPk(applicationId, {
      include: [{
        model: Internship,
        as: 'internship',
        include: [{ model: Company, as: 'company' }]
      }],
      transaction,
      lock: {
        level: transaction.LOCK.UPDATE,
        of: Application
      }
    });
    if (!application) {
      throw new NotFoundError('Application not found.');
    }
    if (!application.internship?.company
      || application.internship.company.user_id !== employerId) {
      throw new ForbiddenError('You are not allowed to schedule an interview for this application.');
    }
    if (interviewDate <= new Date()) {
      throw new ValidationError('The interview date and time must be in the future.');
    }

    const interview = await Interview.findOne({
      where: { application_id: application.id },
      order: [['scheduled_at', 'DESC'], ['id', 'DESC']],
      transaction,
      lock: transaction.LOCK.UPDATE
    });
    if (application.status !== 'Shortlisted'
      && !(application.status === 'Interview Scheduled' && interview)) {
      throw new ValidationError('An interview can only be scheduled for a shortlisted application.');
    }

    const interviewData = {
      scheduled_at: interviewDate,
      location_or_link: location,
      notes: interviewNotes || null
    };
    let savedInterview;
    if (interview) {
      savedInterview = await interview.update(interviewData, { transaction });
    } else {
      savedInterview = await Interview.create({
        application_id: application.id,
        ...interviewData
      }, { transaction });
    }

    if (application.status === 'Shortlisted') {
      await applicationService.changeStatus(
        { id: employerId, role: 'employer' },
        application.id,
        'Interview Scheduled',
        { transaction }
      );
    }

    let notificationEvent = null;
    if (application.status === 'Interview Scheduled') {
      const notification = await Notification.create({
        user_id: application.student_id,
        message: `Interview rescheduled for ${application.internship.title}.`,
        link: `/student/applications/${application.id}`,
        created_at: new Date()
      }, { transaction });
      notificationEvent = {
        recipientId: application.student_id,
        notification,
        internshipTitle: application.internship.title
      };
    }

    return { interview: savedInterview, notificationEvent };
  });

  if (result.notificationEvent) {
    const { notification, recipientId, internshipTitle } = result.notificationEvent;
    notificationSocket.notifyUser(recipientId, {
      id: notification.id,
      message: notification.message,
      internshipTitle,
      status: 'Interview Scheduled',
      scheduledAt: result.interview.scheduled_at,
      link: notification.link,
      createdAt: notification.created_at,
      isRead: notification.is_read
    });
  }
  return result.interview;
}

module.exports = { scheduleInterview };
