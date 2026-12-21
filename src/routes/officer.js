const express = require('express');
const { body, param, query } = require('express-validator');
const officerController = require('../controllers/officerController');

const router = express.Router();

const companyIdValidation = [
  param('companyId').isInt({ min: 1 }).withMessage('Company ID must be a positive integer.')
];
const internshipIdValidation = [
  param('internshipId').isInt({ min: 1 }).withMessage('Internship ID must be a positive integer.')
];
const rejectionReasonValidation = [
  body('reason')
    .trim()
    .notEmpty()
    .withMessage('A rejection reason is required.')
    .isLength({ max: 1000 })
    .withMessage('The rejection reason must be 1000 characters or fewer.')
];

router.get('/dashboard', officerController.showDashboard);
router.get('/approvals', [
  query('tab')
    .optional()
    .isIn(['companies', 'internships'])
    .withMessage('Choose a valid approvals tab.')
], officerController.showApprovals);
router.get('/approvals/internships/:internshipId', internshipIdValidation, officerController.showInternshipDetails);
router.post('/companies/:companyId/approve', companyIdValidation, officerController.approveCompany);
router.post('/companies/:companyId/reject', [
  ...companyIdValidation,
  ...rejectionReasonValidation
], officerController.rejectCompany);
router.post('/internships/:internshipId/approve', internshipIdValidation, officerController.approveInternship);
router.post('/internships/:internshipId/reject', [
  ...internshipIdValidation,
  ...rejectionReasonValidation
], officerController.rejectInternship);
router.get('/users', [
  query('search')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 100 })
    .withMessage('Search must be 100 characters or fewer.'),
  query('role')
    .optional({ checkFalsy: true })
    .isIn(['student', 'employer', 'officer'])
    .withMessage('Choose a valid user role.'),
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer.')
    .toInt()
], officerController.showUsers);
router.post('/users/:userId/status', [
  param('userId').isInt({ min: 1 }).withMessage('User ID must be a positive integer.'),
  body('isActive').isBoolean().withMessage('Account status must be true or false.').toBoolean()
], officerController.updateUserStatus);
router.get('/reports', officerController.showReports);
router.get('/reports/data', officerController.getReportsData);

module.exports = router;
