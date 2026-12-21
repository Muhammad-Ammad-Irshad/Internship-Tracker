function showStudentDashboard(req, res) {
  res.render('student/dashboard');
}

function showEmployerDashboard(req, res) {
  res.render('employer/dashboard');
}

module.exports = {
  showEmployerDashboard,
  showStudentDashboard
};
