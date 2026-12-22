const ejs = require('ejs');
const path = require('path');

const badgePath = path.join(__dirname, '../src/views/partials/status-badge.ejs');

test.each([
  ['Submitted', 'status-submitted', 'send'],
  ['Under Review', 'status-under-review', 'eye'],
  ['Shortlisted', 'status-shortlisted', 'list-checks'],
  ['Interview Scheduled', 'status-interview-scheduled', 'calendar-clock'],
  ['Selected', 'status-selected', 'circle-check'],
  ['Rejected', 'status-rejected', 'x'],
  ['Withdrawn', 'status-withdrawn', 'undo-2']
])('renders %s with its label, class, and Lucide icon', async (status, badgeClass, icon) => {
  const markup = await ejs.renderFile(badgePath, { status });

  expect(markup).toContain(`class="status-badge ${badgeClass}"`);
  expect(markup).toContain(`data-lucide="${icon}"`);
  expect(markup).toContain(status);
});
