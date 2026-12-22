(function () {
  const dataElement = document.getElementById('employer-chart-data');
  const canvas = document.querySelector('[data-employer-applicant-chart]');
  if (!dataElement || !canvas || !window.Chart) {
    return;
  }

  const applicants = JSON.parse(dataElement.textContent);
  const chart = new window.Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: applicants.labels,
      datasets: [{
        label: 'Applicants',
        data: applicants.values,
        backgroundColor: '',
        borderRadius: 6
      }]
    },
    options: {
      indexAxis: 'y',
      maintainAspectRatio: false,
      scales: {
        x: {
          beginAtZero: true,
          ticks: { precision: 0 },
          grid: { color: '' }
        },
        y: {
          ticks: { color: '' },
          grid: { display: false }
        }
      },
      plugins: { legend: { display: false }, tooltip: { borderWidth: 1 } }
    }
  });

  function updateChartTheme() {
    const styles = getComputedStyle(document.documentElement);
    chart.data.datasets[0].backgroundColor = styles.getPropertyValue('--chart-color-2').trim();
    chart.options.scales.x.ticks.color = styles.getPropertyValue('--text-muted').trim();
    chart.options.scales.x.grid.color = styles.getPropertyValue('--chart-grid').trim();
    chart.options.scales.y.ticks.color = styles.getPropertyValue('--text-muted').trim();
    chart.options.plugins.tooltip.backgroundColor = styles.getPropertyValue('--surface-elevated').trim();
    chart.options.plugins.tooltip.titleColor = styles.getPropertyValue('--text').trim();
    chart.options.plugins.tooltip.bodyColor = styles.getPropertyValue('--text').trim();
    chart.options.plugins.tooltip.borderColor = styles.getPropertyValue('--border').trim();
    chart.update('none');
  }

  updateChartTheme();
  document.addEventListener('internship-theme-change', updateChartTheme);
}());
