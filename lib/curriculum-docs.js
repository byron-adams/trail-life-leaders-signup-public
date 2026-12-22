// Optional read-time fallback map for lesson Activity Plan / Step guide links
// when roles.activity_plan_url / roles.helps_url are blank in D1.
// Populate locally with your own troop's document URLs or IDs; none are shipped here.
const BASE = '';
const DOCS = {
  // Example:
  // 'heritage|christian heritage': { a: '<activity-plan-id>', h: '<step-guide-id>' },
};

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function withCurriculumDocs(role) {
  if (!BASE || !role) return role;
  if (role.activity_plan_url && role.helps_url) return role;
  const key = `${norm(role.branch)}|${norm(role.step_name)}`;
  const entry = DOCS[key];
  if (!entry) return role;
  return {
    ...role,
    activity_plan_url: role.activity_plan_url || (entry.a ? `${BASE}${entry.a}` : null),
    helps_url: role.helps_url || (entry.h ? `${BASE}${entry.h}` : null),
  };
}
