const express = require('express');
const { body } = require('express-validator');
const authController = require('../controllers/authController');
const dashboardController = require('../controllers/dashboardController');
const { redirectIfLoggedIn, requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const registrationValidation = [
  body('name').trim().notEmpty().withMessage('Name is required.'),
  body('email').trim().isEmail().withMessage('Enter a valid email address.').normalizeEmail(),
  body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long.')
    .matches(/^(?=.*[A-Za-z])(?=.*\d).+$/)
    .withMessage('Password must contain at least one letter and one number.'),
  body('role').isIn(['student', 'employer']).withMessage('Choose a valid account type.')
];

const loginValidation = [
  body('email').trim().isEmail().withMessage('Enter a valid email address.').normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required.')
];

router.get('/register', redirectIfLoggedIn, authController.showRegister);
router.post('/register', redirectIfLoggedIn, registrationValidation, authController.register);
router.get('/login', redirectIfLoggedIn, authController.showLogin);
router.post('/login', redirectIfLoggedIn, loginValidation, authController.login);
router.post('/logout', requireAuth, authController.logout);

router.get('/', authController.redirectByRole);
router.get('/student/dashboard', requireAuth, requireRole('student'), dashboardController.showStudentDashboard);
router.get('/employer/dashboard', requireAuth, requireRole('employer'), dashboardController.showEmployerDashboard);
router.get('/officer/dashboard', requireAuth, requireRole('officer'), dashboardController.showOfficerDashboard);

module.exports = router;
