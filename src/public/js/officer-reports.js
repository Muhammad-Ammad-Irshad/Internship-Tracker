(function () {
  const dataElement = document.getElementById('officer-report-data');
  if (!dataElement || !window.Chart) {
    return;
  }

  const report = JSON.parse(dataElement.textContent);
  const charts = [];

  function chartContext(type) {
    const canvas = document.querySelector(`[data-chart="${type}"]`);
    return canvas ? canvas.getContext('2d') : null;
  }

  const statusContext = chartContext('status');
  if (statusContext) {
    const chart = new window.Chart(statusContext, {
      type: 'doughnut',
      data: {
        labels: report.applicationsPerStatus.labels,
        datasets: [{
          data: report.applicationsPerStatus.values,
          backgroundColor: [],
          borderWidth: 0
        }]
      },
      options: {
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: { padding: 16 }
          }
        },
        tooltip: { borderWidth: 1 }
      }
    });
    charts.push({ chart, type: 'status' });
  }

  const companyContext = chartContext('company');
  if (companyContext) {
    const chart = new window.Chart(companyContext, {
      type: 'bar',
      data: {
        labels: report.selectedStudentsPerCompany.labels,
        datasets: [{
          label: 'Selected students',
          data: report.selectedStudentsPerCompany.values,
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
            grid: {}
          },
          y: {
            ticks: {},
            grid: { display: false }
          }
        },
        plugins: { legend: { display: false }, tooltip: { borderWidth: 1 } }
      }
    });
    charts.push({ chart, type: 'company' });
  }

  const weekContext = chartContext('week');
  if (weekContext) {
    const chart = new window.Chart(weekContext, {
      type: 'line',
      data: {
        labels: report.applicationsPerWeek.labels,
        datasets: [{
          label: 'Applications',
          data: report.applicationsPerWeek.values,
          borderColor: '',
          backgroundColor: '',
          fill: true,
          tension: 0.3
        }]
      },
      options: {
        maintainAspectRatio: false,
        scales: {
          x: {
            ticks: {},
            grid: { display: false }
          },
          y: {
            beginAtZero: true,
            ticks: { precision: 0 },
            grid: {}
          }
        }
      }
    });
    charts.push({ chart, type: 'week' });
  }

  function updateChartTheme() {
    const styles = getComputedStyle(document.documentElement);
    const palette = Array.from({ length: 6 }, (_, index) =>
      styles.getPropertyValue(`--chart-color-${index + 1}`).trim());
    const textColor = styles.getPropertyValue('--text-muted').trim();
    const text = styles.getPropertyValue('--text').trim();
    const surface = styles.getPropertyValue('--surface-elevated').trim();
    const border = styles.getPropertyValue('--border').trim();

    charts.forEach(({ chart, type }) => {
      chart.options.plugins.tooltip.backgroundColor = surface;
      chart.options.plugins.tooltip.titleColor = text;
      chart.options.plugins.tooltip.bodyColor = text;
      chart.options.plugins.tooltip.borderColor = border;
      if (chart.options.plugins.legend.labels) {
        chart.options.plugins.legend.labels.color = textColor;
      }
      if (chart.options.scales) {
        Object.values(chart.options.scales).forEach((scale) => {
          scale.ticks.color = textColor;
          if (scale.grid.display !== false) {
            scale.grid.color = styles.getPropertyValue('--chart-grid').trim();
          }
        });
      }
      if (type === 'status') {
        chart.data.datasets[0].backgroundColor = report.applicationsPerStatus.values.map((value, index) =>
          palette[index % palette.length]);
      } else if (type === 'company') {
        chart.data.datasets[0].backgroundColor = palette[1];
      } else {
        chart.data.datasets[0].borderColor = palette[1];
        chart.data.datasets[0].backgroundColor = styles.getPropertyValue('--chart-fill').trim();
      }
      chart.update('none');
    });
  }

  updateChartTheme();
  document.addEventListener('internship-theme-change', updateChartTheme);
}());
