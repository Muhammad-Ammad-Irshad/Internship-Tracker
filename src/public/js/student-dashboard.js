(function () {
  const chartCanvas = document.querySelector('[data-student-status-chart]');
  const dataElement = document.getElementById('student-chart-data');
  if (!chartCanvas || !dataElement || !window.Chart) {
    return;
  }

  const chartData = JSON.parse(dataElement.textContent);
  new window.Chart(chartCanvas, {
    type: 'doughnut',
    data: {
      labels: chartData.labels,
      datasets: [{
        data: chartData.values,
        backgroundColor: ['#64748b', '#2563eb', '#7c3aed', '#d97706', '#15803d', '#dc2626', '#475569'],
        borderColor: 'transparent',
        hoverOffset: 5
      }]
    },
    options: {
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, padding: 18 }
        }
      }
    }
  });
}());
