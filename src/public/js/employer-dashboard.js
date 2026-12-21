(function () {
  const dataElement = document.getElementById('employer-chart-data');
  const canvas = document.querySelector('[data-employer-applicant-chart]');
  if (!dataElement || !canvas || !window.Chart) {
    return;
  }

  const applicants = JSON.parse(dataElement.textContent);
  const textColor = getComputedStyle(document.documentElement)
    .getPropertyValue('--color-text-muted')
    .trim();
  const borderColor = getComputedStyle(document.documentElement)
    .getPropertyValue('--color-border')
    .trim();

  new window.Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: applicants.labels,
      datasets: [{
        label: 'Applicants',
        data: applicants.values,
        backgroundColor: '#5667e8',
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
}());
