const express = require('express');
const { body, param, query } = require('express-validator');
const employerController = require('../controllers/employerController');
const interviewController = require('../controllers/interviewController');
const ensureOwnsInternship = require('../middleware/ensureOwnsInternship');
const { STATUSES } = require('../services/statusTransitions');

const router = express.Router();

const internshipIdValidation = [
  param('internshipId')
    .isInt({ min: 1 })
    .withMessage('Internship ID must be a positive integer.')
    .toInt()
];
const applicationIdValidation = [
  param('applicationId')
    .isInt({ min: 1 })
    .withMessage('Application ID must be a positive integer.')
    .toInt()
];
const companyProfileValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Company name is required.')
    .isLength({ max: 255 })
    .withMessage('Company name must be 255 characters or fewer.'),
  body('description')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 5000 })
    .withMessage('Company description must be 5000 characters or fewer.'),
  body('website')
    .optional({ checkFalsy: true })
    .trim()
    .isURL({ require_protocol: true, protocols: ['http', 'https'] })
    .withMessage('Enter a valid website URL beginning with http:// or https://.')
];
const postingValidation = [
  body('title')
    .trim()
    .notEmpty()
    .withMessage('Posting title is required.')
    .isLength({ max: 255 })
    .withMessage('Posting title must be 255 characters or fewer.'),
  body('description').trim().notEmpty().withMessage('Posting description is required.'),
  body('requiredSkills')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 2000 })
    .withMessage('Required skills must be 2000 characters or fewer.'),
  body('location')
    .trim()
    .notEmpty()
    .withMessage('Location is required.')
    .isLength({ max: 255 })
    .withMessage('Location must be 255 characters or fewer.'),
  body('positions')
    .isInt({ min: 1 })
    .withMessage('Positions must be a whole number of at least 1.')
    .toInt(),
  body('closes_at')
    .isISO8601()
    .withMessage('Enter a valid closing date and time.')
];
const applicantFilterValidation = [
  query('status')
    .optional({ checkFalsy: true })
    .isIn(STATUSES)
    .withMessage('Choose a valid application status.'),
  query('search')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 100 })
    .withMessage('Applicant search must be 100 characters or fewer.'),
  query('page')
    .optional({ checkFalsy: true })
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer.')
    .toInt()
];
const applicationStatusValidation = [
  body('status')
    .isIn(STATUSES)
    .withMessage('Choose a valid application status.')
];
const interviewValidation = [
  body('scheduledAt')
    .isISO8601()
    .withMessage('Enter a valid interview date and time.'),
  body('locationOrLink')
    .trim()
    .notEmpty()
    .withMessage('Interview location or meeting link is required.')
    .isLength({ max: 255 })
    .withMessage('Interview location or meeting link must be 255 characters or fewer.'),
  body('notes')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 5000 })
    .withMessage('Interview notes must be 5000 characters or fewer.')
];

router.get('/dashboard', employerController.showDashboard);
router.get('/company', employerController.showCompany);
router.post('/company', companyProfileValidation, employerController.updateCompany);
router.get('/postings', employerController.showPostings);
router.get('/postings/new', employerController.showNewPosting);
router.post('/postings/new', postingValidation, employerController.createPosting);
router.get('/postings/:internshipId/edit', [
  ...internshipIdValidation,
  ensureOwnsInternship()
], employerController.showEditPosting);
router.post('/postings/:internshipId/edit', [
  ...internshipIdValidation,
  ensureOwnsInternship(),
  ...postingValidation
], employerController.updatePosting);
router.get('/postings/:internshipId/applicants', [
  ...internshipIdValidation,
  ...applicantFilterValidation,
  ensureOwnsInternship()
], employerController.showApplicants);
router.get('/applications/:applicationId/cv', applicationIdValidation, employerController.downloadApplicationCv);
router.get('/applications/:applicationId', applicationIdValidation, employerController.showApplicationDetails);
router.post('/applications/:applicationId/status', [
  ...applicationIdValidation,
  ...applicationStatusValidation
], employerController.changeApplicationStatus);
router.post('/applications/:applicationId/interview', [
  ...applicationIdValidation,
  ...interviewValidation
], interviewController.scheduleInterview);

module.exports = router;
