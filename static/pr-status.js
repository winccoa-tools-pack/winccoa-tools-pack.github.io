(function (root) {
  'use strict';

  function summarizeChecks(pr) {
    var failed = [], cancelled = [], pending = [], unknown = false, neutral = false;
    (pr.checks || []).forEach(function (check) {
      var conclusion = (check.conclusion || '').toUpperCase();
      var status = (check.status || '').toUpperCase();
      if (['FAILURE', 'ERROR', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'STALE'].indexOf(conclusion) !== -1) failed.push(check);
      else if (conclusion === 'CANCELLED') cancelled.push(check);
      else if (!status) unknown = true;
      else if (status !== 'COMPLETED' || ['PENDING', 'EXPECTED'].indexOf(conclusion) !== -1) pending.push(check);
      else if (['NEUTRAL', 'SKIPPED'].indexOf(conclusion) !== -1) neutral = true;
      else if (conclusion !== 'SUCCESS') unknown = true;
    });
    var state = (pr.checksState || '').toUpperCase();
    if (failed.length) return { kind: 'failed', label: 'Failed', checks: failed };
    if (cancelled.length) return { kind: 'cancelled', label: 'Cancelled', checks: cancelled };
    if (state === 'FAILURE' || state === 'ERROR') return { kind: 'failed', label: 'Failed', checks: [] };
    if (pending.length || state === 'PENDING' || state === 'EXPECTED') return { kind: 'pending', label: 'Pending', checks: pending };
    if (pr.checksIncomplete || unknown) return { kind: 'unknown', label: 'Incomplete or unknown checks', checks: [] };
    if (!(pr.checks || []).length && !state) return { kind: 'unknown', label: 'No checks reported', checks: [] };
    if (state && state !== 'SUCCESS') return { kind: 'unknown', label: 'Check status unknown', checks: [] };
    return { kind: 'success', label: neutral ? 'No failures (some skipped / neutral)' : 'Passed', checks: [] };
  }

  function assess(pr) {
    if (!pr) return { group: 'unknown', label: 'Status unavailable' };
    if (pr.stale) return { group: 'unknown', label: 'PR changed: update status' };
    var checks = summarizeChecks(pr);
    if (checks.kind === 'failed') return { group: 'action', label: 'Investigate failed checks' };
    if (checks.kind === 'cancelled') return { group: 'action', label: 'Investigate cancelled checks' };
    if (pr.mergeable === 'CONFLICTING' || pr.mergeState === 'DIRTY') return { group: 'action', label: 'Resolve conflicts' };
    if (pr.review === 'CHANGES_REQUESTED') return { group: 'action', label: 'Changes requested' };
    if (pr.draft) return { group: 'action', label: 'Draft: needs work' };
    if (pr.queuePosition !== null && pr.queuePosition !== undefined) return { group: 'waiting', label: 'In merge queue' };
    if (checks.kind === 'pending') return { group: 'waiting', label: pr.autoMerge ? 'Waiting for checks (auto-merge)' : 'Waiting for checks' };
    if (pr.review === 'REVIEW_REQUIRED') return { group: 'action', label: 'Review required' };
    if (pr.mergeState === 'BEHIND') return { group: 'action', label: 'Update branch' };
    if (pr.mergeState === 'BLOCKED') return { group: 'action', label: 'Blocked: inspect requirements' };
    if (pr.mergeState === 'UNSTABLE') return { group: 'action', label: 'Checks blocking merge: inspect PR' };
    if (checks.kind === 'unknown' || !pr.mergeState || ['UNKNOWN', 'HAS_HOOKS'].indexOf(pr.mergeState) !== -1) return { group: 'unknown', label: 'Inspect merge readiness' };
    if (pr.mergeState === 'CLEAN' && pr.autoMerge) return { group: 'waiting', label: 'Auto-merge enabled' };
    if (pr.mergeState === 'CLEAN') return { group: 'action', label: 'Ready: merge manually?' };
    return { group: 'unknown', label: 'Inspect merge readiness' };
  }

  function reviewLabel(pr) {
    var labels = {
      APPROVED: 'Approved',
      CHANGES_REQUESTED: 'Changes requested',
      REVIEW_REQUIRED: 'Review required',
      APPROVED_REPORTED: 'Approval reported',
      NO_REVIEW_REPORTED: 'No approval reported'
    };
    return labels[pr.review] || (pr.live ? 'Review unavailable' : 'No review decision');
  }

  function reviewFromRest(reviews) {
    var latest = {};
    reviews.forEach(function (review) {
      if (review.user && ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].indexOf(review.state) !== -1) latest[review.user.login] = review.state;
    });
    var states = Object.keys(latest).map(function (login) { return latest[login]; });
    if (states.indexOf('CHANGES_REQUESTED') !== -1) return 'CHANGES_REQUESTED';
    return states.indexOf('APPROVED') !== -1 ? 'APPROVED_REPORTED' : 'NO_REVIEW_REPORTED';
  }

  var api = { summarizeChecks: summarizeChecks, assess: assess, reviewLabel: reviewLabel, reviewFromRest: reviewFromRest };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PrStatus = api;
}(typeof window !== 'undefined' ? window : this));
