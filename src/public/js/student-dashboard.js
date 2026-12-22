(function () {
  const chartCanvas = document.querySelector('[data-student-status-chart]');
  const dataElement = document.getElementById('student-chart-data');
  if (!chartCanvas || !dataElement || !window.Chart) {
    return;
  }

  const chartData = JSON.parse(dataElement.textContent);
  const chart = new window.Chart(chartCanvas, {
    type: 'doughnut',
    data: {
      labels: chartData.labels,
      datasets: [{
        data: chartData.values,
        backgroundColor: [],
        borderColor: [],
        borderWidth: 2,
        hoverOffset: 5
      }]
    },
    options: {
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, padding: 18 }
        },
        tooltip: { borderWidth: 1 }
      }
    }
  });

  function updateChartTheme() {
    const styles = getComputedStyle(document.documentElement);
    const palette = Array.from({ length: 6 }, (_, index) =>
      styles.getPropertyValue(`--chart-color-${index + 1}`).trim());
    const textColor = styles.getPropertyValue('--text-muted').trim();
    const surfaceColor = styles.getPropertyValue('--surface-elevated').trim();

    chart.data.datasets[0].backgroundColor = chartData.values.map((value, index) =>
      palette[index % palette.length]);
    chart.data.datasets[0].borderColor = surfaceColor;
    chart.options.plugins.legend.labels.color = textColor;
    chart.options.plugins.tooltip.backgroundColor = surfaceColor;
    chart.options.plugins.tooltip.titleColor = styles.getPropertyValue('--text').trim();
    chart.options.plugins.tooltip.bodyColor = styles.getPropertyValue('--text').trim();
    chart.options.plugins.tooltip.borderColor = styles.getPropertyValue('--border').trim();
    chart.update('none');
  }

  updateChartTheme();
  document.addEventListener('internship-theme-change', updateChartTheme);
}());
