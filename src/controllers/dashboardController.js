function showStudentDashboard(req, res) {
  res.render('student/dashboard');
}

function showEmployerDashboard(req, res) {
  res.render('employer/dashboard');
}

function showOfficerDashboard(req, res) {
  res.render('officer/dashboard');
}

module.exports = {
  showEmployerDashboard,
  showOfficerDashboard,
  showStudentDashboard
};
