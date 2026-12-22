const express = require('express');
const { body, param, query } = require('express-validator');
const studentController = require('../controllers/studentController');
const { uploadCv } = require('../middleware/cvUpload');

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
const profileValidation = [
  body('program')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 150 })
    .withMessage('Program must be 150 characters or fewer.'),
  body('semester')
    .optional({ checkFalsy: true })
    .isInt({ min: 1, max: 30 })
    .withMessage('Semester must be a whole number between 1 and 30.')
    .toInt(),
  body('cgpa')
    .optional({ checkFalsy: true })
    .isFloat({ min: 0, max: 4 })
    .withMessage('CGPA must be between 0 and 4.')
    .toFloat(),
  body('skills')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 2000 })
    .withMessage('Skills must be 2000 characters or fewer.'),
  body('phone')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 40 })
    .withMessage('Phone must be 40 characters or fewer.')
];
const internshipSearchValidation = [
  query('q')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 100 })
    .withMessage('Search must be 100 characters or fewer.'),
  query('location')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 255 })
    .withMessage('Location filter must be 255 characters or fewer.'),
  query('skill')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 100 })
    .withMessage('Skill filter must be 100 characters or fewer.'),
  query('sort')
    .optional({ checkFalsy: true })
    .isIn(['closing', 'newest'])
    .withMessage('Choose a valid internship sort order.'),
  query('page')
    .optional({ checkFalsy: true })
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer.')
    .toInt()
];
const applicationPageValidation = [
  query('page')
    .optional({ checkFalsy: true })
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer.')
    .toInt()
];

router.get('/dashboard', studentController.showDashboard);
router.get('/profile', studentController.showProfile);
router.post('/profile', uploadCv, profileValidation, studentController.updateProfile);
router.get('/profile/cv', studentController.downloadCv);
router.get('/internships', internshipSearchValidation, studentController.showInternships);
router.get('/internships/search', internshipSearchValidation, studentController.searchInternships);
router.get('/internships/:internshipId', internshipIdValidation, studentController.showInternshipDetails);
router.post('/internships/:internshipId/apply', internshipIdValidation, studentController.apply);
router.get('/applications', applicationPageValidation, studentController.showApplications);
router.get('/applications/:applicationId', applicationIdValidation, studentController.showApplicationDetails);
router.post('/applications/:applicationId/withdraw', applicationIdValidation, studentController.withdrawApplication);

module.exports = router;
