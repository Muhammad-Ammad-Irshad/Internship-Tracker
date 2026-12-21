const STATUSES = [
  'Submitted',
  'Under Review',
  'Shortlisted',
  'Interview Scheduled',
  'Selected',
  'Rejected',
  'Withdrawn'
];

const TRANSITIONS = {
  Submitted: ['Under Review', 'Rejected', 'Withdrawn'],
  'Under Review': ['Shortlisted', 'Rejected', 'Withdrawn'],
  Shortlisted: ['Interview Scheduled', 'Rejected', 'Withdrawn'],
  'Interview Scheduled': ['Selected', 'Rejected', 'Withdrawn'],
  Selected: [],
  Rejected: [],
  Withdrawn: []
};

/**
 * Check whether an application may move from one status to another.
 *
 * @param {string} from - Current application status.
 * @param {string} to - Proposed application status.
 * @returns {boolean} Whether the transition is allowed.
 */
function isValidTransition(from, to) {
  return Object.prototype.hasOwnProperty.call(TRANSITIONS, from)
    && TRANSITIONS[from].includes(to);
}

/**
 * Check whether an application status is final.
 *
 * @param {string} status - Application status to check.
 * @returns {boolean} Whether the status is final.
 */
function isFinal(status) {
  return Object.prototype.hasOwnProperty.call(TRANSITIONS, status)
    && TRANSITIONS[status].length === 0;
}

module.exports = { STATUSES, TRANSITIONS, isValidTransition, isFinal };
