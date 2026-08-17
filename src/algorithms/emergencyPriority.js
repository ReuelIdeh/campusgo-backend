// Emergency Priority Algorithm
// ----------------------------------------------------------------
// Sorts open SOS alerts so the admin Reports queue surfaces the most
// urgent ones first, rather than in raw creation order. This directly
// implements the original Phase 10 spec's intent unchanged — it already
// fit the real system without reinterpretation.
//
// Priority order (highest first): emergency > harassment > breakdown > other.
// Within the same alert_type, older alerts rank first — an emergency that's
// been open for ten minutes needs attention before one open for ten seconds.

const SEVERITY_RANK = {
  emergency: 0,
  harassment: 1,
  breakdown: 2,
  other: 3,
};

/**
 * @param {Array} alerts - [{ alert_id, alert_type, created_at, ... }]
 * @returns {Array} same alerts, sorted by priority (does not mutate input)
 */
function sortAlertsByPriority(alerts) {
  return [...alerts].sort((a, b) => {
    const rankA = SEVERITY_RANK[a.alert_type] ?? 99;
    const rankB = SEVERITY_RANK[b.alert_type] ?? 99;
    if (rankA !== rankB) return rankA - rankB;
    return new Date(a.created_at) - new Date(b.created_at); // older first, within same severity
  });
}

module.exports = { sortAlertsByPriority, SEVERITY_RANK };
