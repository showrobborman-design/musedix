'use strict';
// v1.6.13: profile selection helpers (pure, unit-tested).
// Bulk actions must run on SELECTED profiles only — never on all.
function toggleSelected(selected, id) {
  const next = new Set(selected || []);
  if (next.has(id)) next.delete(id); else next.add(id);
  return next;
}
function selectVisible(selected, visibleIds) {
  const next = new Set(selected || []);
  for (const id of visibleIds || []) next.add(id);
  return next;
}
function pruneSelected(selected, existingIds) {
  const keep = new Set(existingIds || []);
  return new Set([...(selected || [])].filter(id => keep.has(id)));
}
// Ids a bulk action may touch: selected ∩ existing, in account order.
function bulkIds(selected, accounts) {
  const sel = selected instanceof Set ? selected : new Set(selected || []);
  return (accounts || []).filter(a => sel.has(a.id)).map(a => a.id);
}
// Health check target: selected profiles if any are selected, else all.
function healthTargetIds(selected, accounts) {
  const ids = bulkIds(selected, accounts);
  return ids.length ? ids : (accounts || []).map(a => a.id);
}
module.exports = { toggleSelected, selectVisible, pruneSelected, bulkIds, healthTargetIds };
