'use strict';
// v1.5.1 — sidebar menu collapse state.
// hidden=true folds every menu button away (compact clean sidebar);
// folded.<section>=true folds only that section. Saved in settings,
// so the choice is remembered on the next start.
const MENU_SECTIONS = ['tools', 'filters', 'more'];
function cleanMenuState(m){
  m = m && typeof m === 'object' ? m : {};
  const folded = m.folded && typeof m.folded === 'object' ? m.folded : {};
  const out = { hidden: m.hidden === true, folded: {} };
  for(const s of MENU_SECTIONS) out.folded[s] = folded[s] === true;
  return out;
}
// Pure toggle: no section => master hide/show, section => fold/unfold it.
function toggleMenuState(m, section){
  const next = cleanMenuState(m);
  if(section && MENU_SECTIONS.includes(section)) next.folded[section] = !next.folded[section];
  else if(!section) next.hidden = !next.hidden;
  return next;
}
// A section body shows only when the master menu is shown and it is not folded.
function menuSectionVisible(m, section){
  const s = cleanMenuState(m);
  return !s.hidden && !s.folded[section];
}
module.exports = { MENU_SECTIONS, cleanMenuState, toggleMenuState, menuSectionVisible };
