(function () {
  const dataElement = document.getElementById('officer-report-data');
  if (!dataElement || !window.Chart) {
    return;
  }

  const report = JSON.parse(dataElement.textContent);
  const textColor = getComputedStyle(document.documentElement)
    .getPropertyValue('--color-text-muted')
    .trim();
  const borderColor = getComputedStyle(document.documentElement)
    .getPropertyValue('--color-border')
    .trim();
  const palette = ['#5667e8', '#11a6a0', '#f4a340', '#5aaf7a', '#a16be0', '#e36c83', '#8492a6'];

  function chartContext(type) {
    const canvas = document.querySelector(`[data-chart="${type}"]`);
    return canvas ? canvas.getContext('2d') : null;
  }

  const statusContext = chartContext('status');
  if (statusContext) {
    new window.Chart(statusContext, {
      type: 'doughnut',
      data: {
        labels: report.applicationsPerStatus.labels,
        datasets: [{
          data: report.applicationsPerStatus.values,
          backgroundColor: palette,
          borderWidth: 0
        }]
      },
      options: {
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: textColor, padding: 16 }
          }
        }
      }
    });
  }

  const companyContext = chartContext('company');
  if (companyContext) {
    new window.Chart(companyContext, {
      type: 'bar',
      data: {
        labels: report.selectedStudentsPerCompany.labels,
        datasets: [{
          label: 'Selected students',
          data: report.selectedStudentsPerCompany.values,
          backgroundColor: palette[0],
          borderRadius: 6
        }]
      },
      options: {
        indexAxis: 'y',
        maintainAspectRatio: false,
        scales: {
          x: {
            beginAtZero: true,
            ticks: { precision: 0, color: textColor },
            grid: { color: borderColor }
          },
          y: {
            ticks: { color: textColor },
            grid: { display: false }
          }
        },
        plugins: { legend: { display: false } }
      }
    });
  }

  const weekContext = chartContext('week');
  if (weekContext) {
    new window.Chart(weekContext, {
      type: 'line',
      data: {
        labels: report.applicationsPerWeek.labels,
        datasets: [{
          label: 'Applications',
          data: report.applicationsPerWeek.values,
          borderColor: palette[0],
          backgroundColor: 'rgba(86, 103, 232, 0.13)',
          fill: true,
          tension: 0.3
        }]
      },
      options: {
        maintainAspectRatio: false,
        scales: {
          x: {
            ticks: { color: textColor },
            grid: { display: false }
          },
          y: {
            beginAtZero: true,
            ticks: { precision: 0, color: textColor },
            grid: { color: borderColor }
          }
        }
      }
    });
  }
}());
