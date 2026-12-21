const {
  STATUSES,
  TRANSITIONS,
  isValidTransition,
  isFinal
} = require('../src/services/statusTransitions');

describe('application status transitions', () => {
  test('defines the supported statuses and transitions', () => {
    expect(STATUSES).toEqual([
      'Submitted',
      'Under Review',
      'Shortlisted',
      'Interview Scheduled',
      'Selected',
      'Rejected',
      'Withdrawn'
    ]);
    expect(TRANSITIONS).toEqual({
      Submitted: ['Under Review', 'Rejected', 'Withdrawn'],
      'Under Review': ['Shortlisted', 'Rejected', 'Withdrawn'],
      Shortlisted: ['Interview Scheduled', 'Rejected', 'Withdrawn'],
      'Interview Scheduled': ['Selected', 'Rejected', 'Withdrawn'],
      Selected: [],
      Rejected: [],
      Withdrawn: []
    });
  });

  test.each([
    ['Submitted', 'Under Review'],
    ['Submitted', 'Rejected'],
    ['Under Review', 'Shortlisted'],
    ['Shortlisted', 'Interview Scheduled'],
    ['Interview Scheduled', 'Selected'],
    ['Interview Scheduled', 'Withdrawn']
  ])('allows %s -> %s', (from, to) => {
    expect(isValidTransition(from, to)).toBe(true);
  });

  test.each([
    ['Submitted', 'Shortlisted'],
    ['Under Review', 'Selected'],
    ['Selected', 'Under Review'],
    ['Rejected', 'Submitted'],
    ['Withdrawn', 'Submitted'],
    ['Unknown', 'Submitted'],
    ['toString', 'Submitted']
  ])('rejects %s -> %s', (from, to) => {
    expect(isValidTransition(from, to)).toBe(false);
  });

  test.each(['Selected', 'Rejected', 'Withdrawn'])(
    'identifies %s as final',
    (status) => {
      expect(isFinal(status)).toBe(true);
    }
  );

  test('identifies active statuses and unknown statuses as non-final', () => {
    expect(isFinal('Submitted')).toBe(false);
    expect(isFinal('Unknown')).toBe(false);
    expect(isFinal('toString')).toBe(false);
  });
});
