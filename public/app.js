const LABEL = { lesson: 'Woodland Trail lesson leader', activity: 'Navigators & Adventurers activity leader', games: 'Games', ceremony: 'Ceremony roles' };
let state;
const $ = s => document.querySelector(s);
const okUrl = u => typeof u === 'string' && u.startsWith('https://www.traillifeconnect.com/');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const say = t => { $('#msg').textContent = t; if (t) setTimeout(() => { if ($('#msg').textContent === t) $('#msg').textContent = ''; }, 4000); };

async function api(path, data) {
  const res = await fetch(path, data ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) } : {});
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `error ${res.status}`);
  return out;
}

function dateParts(d) {
  const dt = new Date(d + 'T12:00:00');
  return {
    dow: dt.toLocaleDateString('en-US', { weekday: 'short' }),
    day: dt.toLocaleDateString('en-US', { day: 'numeric' }),
    mon: dt.toLocaleDateString('en-US', { month: 'short' }),
    full: dt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }),
  };
}

function planText(r) {
  const plan = [r.branch && r.branch !== 'TBD' ? r.branch : '', r.step_number && r.step_number !== 'TBD' ? `Step ${r.step_number}` : '', r.step_name && r.step_name !== 'TBD' ? r.step_name : '']
    .filter(Boolean).join(' · ');
  if (plan) return plan;
  if (r.slot_type === 'games' || r.slot_type === 'ceremony') return '';
  return 'Branch & Step TBD';
}

function kindLabel(kind) {
  if (kind === 'no_meeting') return 'No meeting';
  if (kind === 'court_of_honor') return 'Court of Honor';
  return kind.replace(/_/g, ' ');
}

function isHtt(ev) {
  const k = (ev.kind || '').toLowerCase();
  return k === 'hit_the_trail' || k === 'campout';
}

function eventTag(ev) {
  if (isHtt(ev)) return 'Hit the Trail';
  if (ev.kind === 'court_of_honor') return 'Court of Honor';
  if (ev.kind === 'service') return 'Service project';
  return 'Event';
}

function eventWhen(ev) {
  if (ev.start_time && ev.end_time && ev.end_time !== ev.start_time) return `${ev.start_time}–${ev.end_time}`;
  return ev.start_time || '';
}

function eventCard(ev) {
  const htt = isHtt(ev);
  const d = dateParts(ev.date);
  const dateLabel = ev.end_date && ev.end_date !== ev.date
    ? `${esc(d.full)} – ${esc(dateParts(ev.end_date).full)}`
    : esc(d.full);
  const when = eventWhen(ev);
  const meta = [when, ev.location].filter(Boolean).join(' · ');
  const link = okUrl(ev.connect_event_url)
    ? `<div class="docs"><a href="${esc(ev.connect_event_url)}" target="_blank" rel="noopener noreferrer">View in Trail Life Connect</a><span class="note">Sign in to Trail Life Connect to open.</span></div>`
    : '';
  return `<section class="mtg event${htt ? ' htt' : ''}">
    <div class="mtg-head">
      <div class="date-badge" aria-hidden="true"><span class="dow">${esc(d.dow)}</span><span class="day">${esc(d.day)}</span><span class="mon">${esc(d.mon)}</span></div>
      <div class="mtg-titles">
        <h2>${dateLabel}</h2>
        <div class="tags"><span class="tag ${htt ? 'tag-htt' : 'tag-event'}">${esc(eventTag(ev))}</span></div>
        <p class="subtitle">${esc(ev.title)}</p>
        ${meta ? `<div class="meta">${esc(meta)}</div>` : ''}
        ${link}
      </div>
    </div>
  </section>`;
}

function meetingVisible(m, byMeeting, slotsByRole) {
  return m.date >= state.today || (byMeeting[m.id] || []).some(r => (slotsByRole[r.id] || []).length);
}

function eventVisible(ev) {
  return ev.date >= state.today || (ev.end_date && ev.end_date >= state.today);
}

function meetingCard(m, byMeeting, slotsByRole, meId) {
  const d = dateParts(m.date);
  const rolesList = byMeeting[m.id] || [];
  const subtitleSrc = rolesList.find(r => { const p = planText(r); return p && p !== 'Branch & Step TBD'; });
  const subtitle = subtitleSrc ? planText(subtitleSrc) : '';
  const htt = m.htt_title && m.kind !== 'no_meeting';
  const noMeetingTitle = m.kind === 'no_meeting' ? (m.no_meeting_title || 'No Meeting') : '';
  const kindTag = (m.kind !== 'meeting' && m.kind !== 'no_meeting' ? `<span class="tag kind-${esc(m.kind)}">${esc(kindLabel(m.kind))}</span>` : '') +
    (htt ? '<span class="tag tag-htt">Hit the Trail</span>' : '');
  const proposedTag = m.kind !== 'no_meeting' && rolesList.some(r => r.plan_status === 'proposed') ? '<span class="tag proposed">proposed</span>' : '';
  const head = `<div class="mtg-head">
      <div class="date-badge" aria-hidden="true"><span class="dow">${esc(d.dow)}</span><span class="day">${esc(d.day)}</span><span class="mon">${esc(d.mon)}</span></div>
      <div class="mtg-titles">
        <h2>${esc(d.full)}</h2>
        ${kindTag || proposedTag ? `<div class="tags">${kindTag}${proposedTag}</div>` : ''}
        ${noMeetingTitle ? `<p class="no-meeting-title">${esc(noMeetingTitle)}</p>` : ''}
        ${htt ? `<p class="htt-title">${esc(m.htt_title)}</p>` : ''}
        ${subtitle && m.kind !== 'no_meeting' ? `<p class="subtitle">${esc(subtitle)}</p>` : ''}
        ${m.kind !== 'no_meeting' ? `<div class="meta">${esc([m.start_time && `${m.start_time}–${m.end_time || ''}`, m.location].filter(Boolean).join(' · '))}</div>` : ''}
      </div>
    </div>`;
  const cardClass = m.kind === 'no_meeting' ? 'mtg none' : `${m.kind !== 'meeting' ? 'mtg special' : 'mtg'}${htt ? ' htt' : ''}`;
  if (m.kind === 'no_meeting') return `<section class="${cardClass}">${head}</section>`;
  const roles = rolesList.map(r => {
    const plan = planText(r);
    const showPlan = plan && plan !== subtitle;
    const extra = (slotsByRole[r.id] || []).length > (r.slots_needed ?? 0);
    const sl = (slotsByRole[r.id] || []).map(s => {
      if (s.historical) return `<span class="hist" title="Imported from SignUpGenius (read-only)">${esc(s.historical_name)} (SignUpGenius)</span>`;
      const p = s.pending ? '<span class="pending">pending sync</span>' : '';
      if (!s.leader_id) return `<span>${meId ? `<button class="open" data-claim="${s.id}">Open – take it</button>` : '<span class="hist">Open</span>'}${p}` +
        (meId && extra && !s.pending ? `<button class="small" data-remove="${s.id}" title="Remove this empty extra slot">×</button>` : '') + '</span>';
      const mine = s.leader_id === meId;
      return `<span><button class="${mine ? 'mine' : 'taken'}" ${mine ? `data-unclaim="${s.id}"` : 'disabled'}>${esc(s.leader_name)}${mine ? ' (give back)' : ''}</button>${p}</span>`;
    }).join('');
    return `<div class="role"><div class="role-info"><b>${esc(LABEL[r.slot_type] || r.slot_type)}</b>${r.slots_needed == null ? ' <span class="note">(number TBD)</span>' : ''}
        ${showPlan ? `<div class="plan">${esc(plan)}</div>` : ''}
        ${r.plan_signup_note ? `<div class="note">${esc(r.plan_signup_note)}</div>` : ''}
        ${r.slot_type === 'lesson' ? docs(r) : ''}</div>
        <div class="slots">${sl}${meId ? `<button class="small" data-add="${r.id}">+ add slot</button>` : ''}</div></div>`;
  }).join('');
  return `<section class="${cardClass}">${head}${roles}</section>`;
}

function render() {
  const meId = state.me ? state.me.id : null;
  $('#me').innerHTML = state.me ? `Signed in as <b>${esc(state.me.name)}</b>`
    : `<span class="offlist">You're not on the leader list, so you can't sign up for slots. Ask the troop committee to add your email.</span>`;
  const byMeeting = {};
  for (const r of state.roles) (byMeeting[r.meeting_id] ||= []).push(r);
  const slotsByRole = {};
  for (const s of state.slots) (slotsByRole[s.role_id] ||= []).push(s);
  const rows = [];
  for (const m of state.meetings) {
    if (meetingVisible(m, byMeeting, slotsByRole)) rows.push({ date: m.date, order: 0, html: meetingCard(m, byMeeting, slotsByRole, meId) });
  }
  for (const ev of state.events || []) {
    if (eventVisible(ev)) rows.push({ date: ev.date, order: 1, html: eventCard(ev) });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
  $('#list').innerHTML = rows.map(r => r.html).join('') || '<p class="empty">No meetings yet.</p>';

}

function docs(r) {
  const a = okUrl(r.activity_plan_url), h = okUrl(r.helps_url);
  if (!a && !h) return '<div class="docs note">Lesson not chosen yet.</div>';
  return `<div class="docs">${a ? `<a href="${esc(r.activity_plan_url)}" target="_blank" rel="noopener noreferrer">Activity Plan (Connect)</a>` : ''}` +
    `${h ? `<a href="${esc(r.helps_url)}" target="_blank" rel="noopener noreferrer">Step guide (Connect)</a>` : ''}` +
    `<span class="note">Sign in to Trail Life Connect to open.</span></div>`;
}

async function load() { state = await api('/api/schedule'); render(); }

$('#list').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  try {
    if (b.dataset.claim) { await api('/api/claim', { slot_id: +b.dataset.claim }); say('Signed up. Thank you!'); }
    else if (b.dataset.unclaim) { await api('/api/claim', { slot_id: +b.dataset.unclaim, unclaim: true }); say('Slot given back.'); }
    else if (b.dataset.add) { await api('/api/slots', { action: 'add', role_id: +b.dataset.add }); }
    else if (b.dataset.remove) { await api('/api/slots', { action: 'remove', slot_id: +b.dataset.remove }); }
    else return;
  } catch (err) { say(err.message); }
  load();
});
load().catch(err => { $('#list').innerHTML = `<p>${esc(err.message)}</p>`; });
