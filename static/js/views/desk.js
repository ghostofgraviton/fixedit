import { api, errMsg } from '../api.js';
import { S, tagMeta } from '../state.js';
import { $, avatarSVG, esc, ic, spinnerSVG, toast } from '../ui.js';
import { handleUnauthorized, navigateTo, renderCurrentView, updateTopBadge, viewEnter } from '../main.js';

const DEFAULT_TAGS = [
  { id: 'water',       label: 'Water',       color: '#58718a' },
  { id: 'electricity', label: 'Electricity', color: '#c94538' },
  { id: 'cleaning',    label: 'Cleaning',    color: '#5b2556' },
  { id: 'wifi',        label: 'Wi-Fi',       color: '#46637d' },
  { id: 'maintenance', label: 'Maintenance', color: '#9c2f24' },
  { id: 'mess',        label: 'Mess',        color: '#7a3974' },
  { id: 'security',    label: 'Security',    color: '#394e63' },
  { id: 'sports',      label: 'Sports',      color: '#59525c' },
];

const SWIPE_TABS = [
  { id: 'all',    title: 'All',    icon: 'inbox' },
  { id: 'open',   title: 'Open',   icon: 'bell'  },
  { id: 'closed', title: 'Closed', icon: 'lock'  },
];

let _swipeDrag = null;
let _swipeSuppressClick = false;
let _browseExpanded = false;

export async function loadIssues() {
  S.loadingIssues = true;
  S.issuesError = null;
  updateTopBadge();
  if (S.view === 'desk' && _browseExpanded) renderIssueStream();

  const r = await api('GET', '/issues');
  S.loadingIssues = false;

  if (!r.ok) {
    if (r.status === 401) {
      handleUnauthorized();
      return;
    }
    S.issuesError = errMsg(r.data);
    updateTopBadge();
    renderRail();
    if (S.view === 'desk') renderDeskView();
    return;
  }

  S.issues = Array.isArray(r.data) ? r.data : [];
  updateTopBadge();
  renderRail();
  if (S.view === 'desk') renderDeskView();
}

export function getAllTags() {
  const seen = new Set(DEFAULT_TAGS.map(t => t.id));
  const extras = [];
  for (const issue of S.issues) {
    for (const t of (issue.tags || [])) {
      const clean = String(t).trim().toLowerCase();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        extras.push(tagMeta(clean));
      }
    }
  }
  return [...DEFAULT_TAGS, ...extras];
}

export function renderTagPills(tags) {
  if (!tags || !tags.length) return '';
  return `<span class="tag-group">${tags.map(t => {
    const m = tagMeta(t);
    return `<button type="button" class="tag-pill" data-pick-tag="${esc(m.id)}" title="Filter by ${esc(m.label)}"><span class="tag-dot" style="--tc:${m.color}"></span>${esc(m.label)}</button>`;
  }).join('')}</span>`;
}

export function renderRail() {
  const rail = $('#rail');
  if (!rail || !S.user) return;

  const tagCounts = {};
  for (const issue of S.issues) {
    for (const t of (issue.tags || [])) {
      const k = String(t).trim().toLowerCase();
      tagCounts[k] = (tagCounts[k] || 0) + 1;
    }
  }

  const allTags = getAllTags();
  const total = S.issues.length;
  const closed = S.issues.filter(i => i.status === 'closed').length;
  const open = total - closed;
  const resolvedPct = total ? Math.round((closed / total) * 100) : 0;

  rail.innerHTML = `
    <div class="rail-card">
      <div class="rail-title">Desk</div>
      <div class="rail-nav">
        <button class="rail-item ${S.view === 'desk' ? 'active' : ''}" data-nav="desk">
          ${ic('inbox')} <span>Main hub</span> <span class="rail-cnt">${total}</span>
        </button>
        ${S.user.role === 'student' ? `
          <button class="rail-item ${S.view === 'new' ? 'active' : ''}" data-nav="new">
            ${ic('plus')} <span>Create issue</span>
          </button>` : ''}
        ${S.user.role === 'admin' ? `
          <button class="rail-item ${S.view === 'users' ? 'active' : ''}" data-nav="users">
            ${ic('users')} <span>Manage users</span>
          </button>` : ''}
      </div>

      ${_browseExpanded ? `
        <div class="rail-title" style="margin-top:8px;">Tags</div>
        <div class="rail-nav">
          <button class="rail-item tag-mode ${S.view === 'desk' && S.tag === 'all' ? 'active' : ''}" data-tag="all">
            ${ic('tag')} <span>All tags</span> <span class="rail-cnt">${total}</span>
          </button>
          ${allTags.map(t => `
            <button class="rail-item tag-mode ${S.view === 'desk' && S.tag === t.id ? 'active' : ''}" data-tag="${esc(t.id)}">
              <span class="tag-dot" style="--tc:${t.color}"></span>
              <span>${esc(t.label)}</span>
              <span class="rail-cnt">${tagCounts[t.id] || 0}</span>
            </button>`).join('')}
        </div>` : ''}
    </div>

    <div class="pulse-card" aria-label="Resolution summary">
      <div class="pulse-head">
        <span>Resolved</span>
        <b>${resolvedPct}%</b>
      </div>
      <div class="pulse-track">
        <div class="pulse-fill" style="width:${resolvedPct}%"></div>
      </div>
      <div class="pulse-legend">
        <span>${open} open</span>
        <span>${closed} closed</span>
      </div>
    </div>`;

  rail.onclick = e => {
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      const target = nav.dataset.nav;
      if (target === 'desk') {
        _browseExpanded = false;
        return navigateTo('desk', null, { resetFilters: true });
      }
      if (target === 'new') return navigateTo('new');
      if (target === 'users') return navigateTo('users');
    }
    const tg = e.target.closest('[data-tag]');
    if (tg) {
      _browseExpanded = true;
      S.tag = tg.dataset.tag;
      navigateTo('desk');
    }
  };
}

function buildIssueCardsMarkup(items) {
  return items.map(i => {
    const locBits = [i.block && `Block ${i.block}`, i.floor && `Fl ${i.floor}`, i.room && `Rm ${i.room}`].filter(Boolean);
    return `
      <article class="ticket-card ${i.status === 'closed' ? 'is-closed' : ''}" data-uid="${i.uid}" tabindex="0">
        <div class="uid-badge">#${String(i.uid).padStart(3, '0')}</div>
        <div class="ticket-main">
          <div class="ticket-title">${esc(i.title)}</div>
          <div class="ticket-meta">
            <span class="author-tag">${avatarSVG(i.author, 18)} ${esc(i.author)}</span>
            ${locBits.length ? `<span class="mono" style="font-size:11.5px;">${esc(locBits.join(' · '))}</span>` : ''}
            ${renderTagPills(i.tags)}
          </div>
        </div>
        <div class="ticket-right">
          ${i.priority ? `<span class="prio-chip ${esc(i.priority)}">${esc(i.priority)}</span>` : ''}
          <span class="sub-metric" title="${i.subs_count} watching">${ic('bell')} ${i.subs_count}</span>
          <span class="status-chip ${esc(i.status)}">${esc(i.status)}</span>
          <span class="row-arrow">${ic('chevron')}</span>
        </div>
      </article>`;
  }).join('');
}

function filterSortIssuesForStatus(statusKey) {
  const q = S.q.trim().toLowerCase();
  let items = S.issues.filter(i => {
    const statusOk = statusKey === 'all' || i.status === statusKey;
    const tagsLower = (i.tags || []).map(t => String(t).toLowerCase());
    const tagOk = S.tag === 'all' || tagsLower.includes(S.tag);
    const locStr = [i.block, i.floor, i.room].filter(Boolean).join(' ');
    const hay = `${i.uid} #${i.uid} ${i.title} ${i.author} ${locStr} ${i.priority || ''} ${tagsLower.join(' ')}`.toLowerCase();
    return statusOk && tagOk && (!q || hay.includes(q));
  });
  if (S.sort === 'subs') {
    items.sort((a, b) => (b.subs_count - a.subs_count) || (b.uid - a.uid));
  } else if (S.sort === 'tag') {
    items.sort((a, b) => ((a.tags?.[0] || 'zzz').localeCompare(b.tags?.[0] || 'zzz')) || (b.uid - a.uid));
  } else {
    items.sort((a, b) => b.uid - a.uid);
  }
  return items;
}

function syncSwipeVisuals(progressVal) {
  const count = SWIPE_TABS.length;
  const track = $('#swipeTrack');
  const overlay = $('#swipeOverlay');
  const tablist = $('#swipeTablist');
  const panes = [...document.querySelectorAll('.swipe-pane')];

  if (track) {
    track.style.transform = `translate3d(${(-progressVal * 100) / count}%, 0, 0)`;
  }
  panes.forEach((pane, idx) => {
    const dist = Math.min(Math.abs(progressVal - idx), 1);
    pane.style.opacity = String(1 - dist * (1 - 0.35));
  });

  if (overlay && tablist) {
    const btns = [...tablist.querySelectorAll('.swipe-tab-btn')];
    const tRect = tablist.getBoundingClientRect();
    if (btns.length === count && tRect.width > 0) {
      const clamped = Math.min(Math.max(progressVal, 0), count - 1);
      const i = Math.min(Math.floor(clamped), count - 2);
      const a = btns[i].getBoundingClientRect();
      const b = btns[Math.min(i + 1, count - 1)].getBoundingClientRect();
      const frac = clamped - i;
      const left = (a.left - tRect.left) + ((b.left - tRect.left) - (a.left - tRect.left)) * frac;
      const width = a.width + (b.width - a.width) * frac;
      const right = Math.max(0, tRect.width - left - width);
      overlay.style.clipPath = `inset(0px ${right.toFixed(1)}px 0px ${left.toFixed(1)}px round 999px)`;
    }
  }
}

function selectSwipeTab(index, animateTrack = true) {
  const clamped = Math.min(Math.max(index, 0), SWIPE_TABS.length - 1);
  const tabObj = SWIPE_TABS[clamped];
  S.filter = tabObj.id;

  const track = $('#swipeTrack');
  if (track) {
    track.style.transition = animateTrack
      ? 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)'
      : 'none';
  }
  syncSwipeVisuals(clamped);

  const btns = [...document.querySelectorAll('.swipe-tab-btn')];
  btns.forEach((btn, idx) => {
    btn.setAttribute('aria-selected', String(idx === clamped));
    btn.tabIndex = idx === clamped ? 0 : -1;
  });
}

function renderPaneMarkup(statusKey) {
  if (S.loadingIssues && !S.issues.length) {
    return `<div class="ticket-stream">` + [1, 2, 3].map(() => `
      <div class="skel-card">
        <div class="skel-line" style="height:28px;border-radius:10px;"></div>
        <div>
          <div class="skel-line" style="width:58%;margin-bottom:9px;"></div>
          <div class="skel-line" style="width:32%;height:9px;opacity:0.65;"></div>
        </div>
        <div class="skel-line" style="height:24px;"></div>
      </div>`).join('') + `</div>`;
  }

  if (S.issuesError) {
    return `
      <div class="state-card error" role="alert">
        ${ic('alert')}
        <h3>Could not reach the issue desk</h3>
        <p>${esc(S.issuesError)}</p>
        <button class="btn primary sm" id="retryBtn">${ic('refresh')} Try again</button>
      </div>`;
  }

  const items = filterSortIssuesForStatus(statusKey);
  if (!items.length) {
    return `
      <div class="state-card">
        <h3>No matching issues</h3>
        <p>Try another keyword, tag, or status tab.</p>
        <button class="btn sm" data-reset-pane="1">${ic('x')} Reset filters</button>
      </div>`;
  }

  return `<div class="ticket-stream">${buildIssueCardsMarkup(items)}</div>`;
}

function renderIssueStream() {
  for (const t of SWIPE_TABS) {
    const pane = $(`#swipePane-${t.id}`);
    if (pane) pane.innerHTML = renderPaneMarkup(t.id);
  }
  $('#retryBtn')?.addEventListener('click', () => loadIssues());
  document.querySelectorAll('[data-reset-pane]').forEach(btn => {
    btn.onclick = () => {
      S.filter = 'all';
      S.tag = 'all';
      S.q = '';
      renderRail();
      renderDeskView();
    };
  });
}

export function renderDeskView() {
  renderRail();
  const bgEl = document.getElementById('mainMenuBg');
  if (bgEl) { bgEl.classList.add('is-active'); bgEl.style.backgroundImage = `url('/static/assets/${document.documentElement.classList.contains('dark') ? 'menu-dark.jpg' : 'menu.jpg'}')`; }
  const mv = $('#mainView');
  if (!mv) return;

  const isStudent = S.user?.role === 'student';
  const totalCount = S.issues.length;
  const openCount = S.issues.filter(i => i.status === 'open').length;
  const closedCount = S.issues.filter(i => i.status === 'closed').length;
  const countsMap = { all: totalCount, open: openCount, closed: closedCount };
  const activeTag = S.tag !== 'all' ? tagMeta(S.tag) : null;
  const activeIdx = Math.max(0, SWIPE_TABS.findIndex(t => t.id === S.filter));

  mv.innerHTML = `
    <section class="hub-launcher" aria-label="Primary actions">
      <button type="button" class="hub-action-card create" id="hubCreateBtn">
        <span class="hub-card-icon">${ic(isStudent ? 'plus' : 'users')}</span>
        <span class="hub-card-copy">
          <strong>${isStudent ? 'Create new issue' : 'Manage users'}</strong>
          <span>${isStudent ? 'Log a new hostel repair or facility ticket' : 'Create accounts or ban/unban students'}</span>
        </span>
        <span class="hub-card-arrow">${ic('arrow')}</span>
      </button>

      <button type="button" class="hub-action-card search ${_browseExpanded ? 'is-active' : ''}" id="hubSearchBtn">
        <span class="hub-card-icon">${ic('search')}</span>
        <span class="hub-card-copy">
          <strong>Search existing issues</strong>
          <span>${_browseExpanded ? 'Hide issue list' : `Browse or search ${totalCount} logged tickets`}</span>
        </span>
        <span class="hub-card-arrow">${ic('chevron')}</span>
      </button>
    </section>

    ${!_browseExpanded ? `
      <section class="hub-summary-band" aria-label="Desk overview">
        <div class="hub-stat-tile">
          <span class="lbl">Logged tickets</span>
          <span class="val">${totalCount}</span>
        </div>
        <div class="hub-stat-tile open-tile">
          <span class="lbl">Open issues</span>
          <span class="val">${openCount}</span>
        </div>
        <div class="hub-stat-tile resolved-tile">
          <span class="lbl">Resolution rate</span>
          <span class="val">${totalCount ? Math.round((closedCount / totalCount) * 100) : 0}%</span>
        </div>
      </section>

      <section class="hub-quick-tags" aria-label="Quick tag filters">
        <span class="hub-quick-tags-label">Jump by category</span>
        <div class="hub-quick-tags-list">
          ${DEFAULT_TAGS.slice(0, 6).map(t => `
            <button type="button" class="tag-pill pick" data-hub-tag="${esc(t.id)}">
              <span class="tag-dot" style="--tc:${t.color}"></span>${esc(t.label)}
            </button>`).join('')}
        </div>
      </section>` : ``}

    ${_browseExpanded ? `
      <section class="control-dock" aria-label="Search and filter issues">
        <div class="dock-controls">
          <div class="search-wrap">
            ${ic('search')}
            <input id="searchInput" placeholder="Search #id, title, block, roll, or tag..." value="${esc(S.q)}" aria-label="Search existing issues">
          </div>
          <select id="sortSelect" class="sort-sel" aria-label="Sort issues">
            <option value="newest" ${S.sort === 'newest' ? 'selected' : ''}>Newest first</option>
            <option value="subs" ${S.sort === 'subs' ? 'selected' : ''}>Most watched</option>
            <option value="tag" ${S.sort === 'tag' ? 'selected' : ''}>Tag A-Z</option>
          </select>
          <button class="btn icon-btn" id="refreshBtn" title="Refresh issues" aria-label="Refresh issues">
            ${ic('refresh')}
          </button>
        </div>

        <div class="swipe-tablist-row">
          <div class="swipe-tablist" id="swipeTablist" role="tablist" aria-label="Issue views: All, Open, Closed">
            ${SWIPE_TABS.map((t, idx) => `
              <button type="button" class="swipe-tab-btn" role="tab" aria-selected="${idx === activeIdx}" tabindex="${idx === activeIdx ? 0 : -1}" data-swipe-idx="${idx}">
                ${ic(t.icon)} <span>${t.title}</span> <span class="seg-cnt">${countsMap[t.id]}</span>
              </button>`).join('')}
            <div class="swipe-overlay" id="swipeOverlay" aria-hidden="true" style="background:var(--plum);">
              ${SWIPE_TABS.map(t => `
                <span class="swipe-overlay-item" style="color:#fffdf9;">
                  ${ic(t.icon)} <span>${t.title}</span> <span class="seg-cnt" style="background:rgba(255,253,249,0.22);color:#fffdf9;">${countsMap[t.id]}</span>
                </span>`).join('')}
            </div>
          </div>
        </div>

        ${activeTag ? `
          <div class="active-tag-strip">
            <span style="display:inline-flex;align-items:center;gap:8px;">
              <span class="tag-dot" style="--tc:${activeTag.color}"></span>
              <span>Tag: <strong>${esc(activeTag.label)}</strong></span>
            </span>
            <button class="btn ghost sm" id="clearTagBtn">${ic('x')} Clear</button>
          </div>` : ''}
      </section>

      <div class="swipe-stage" id="swipeStage">
        <div class="swipe-track" id="swipeTrack" style="width:${SWIPE_TABS.length * 100}%;transform:translate3d(${(-activeIdx * 100) / SWIPE_TABS.length}%,0,0);">
          ${SWIPE_TABS.map((t, idx) => `
            <div class="swipe-pane" id="swipePane-${t.id}" data-pane-idx="${idx}" style="width:${100 / SWIPE_TABS.length}%;opacity:${idx === activeIdx ? 1 : 0.35};"></div>`).join('')}
        </div>
      </div>` : ''}`;

  viewEnter();
  document.querySelector('#mainView, #login, #inkHeroRoot')?.classList.add('view-settle');

  $('#hubCreateBtn')?.addEventListener('click', () => {
    navigateTo(isStudent ? 'new' : 'users');
  });

  $('#hubSearchBtn')?.addEventListener('click', () => {
    _browseExpanded = !_browseExpanded;
    renderDeskView();
    if (_browseExpanded) {
      requestAnimationFrame(() => $('#searchInput')?.focus());
    }
  });

  mv.querySelectorAll('[data-hub-tag]').forEach(btn => {
    btn.addEventListener('click', () => {
      S.tag = btn.dataset.hubTag;
      _browseExpanded = true;
      renderDeskView();
      requestAnimationFrame(() => $('#searchInput')?.focus());
    });
  });

  if (!_browseExpanded) return;

  $('#swipeTablist')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-swipe-idx]');
    if (!btn) return;
    selectSwipeTab(Number(btn.dataset.swipeIdx), true);
  });

  $('#searchInput')?.addEventListener('input', e => {
    S.q = e.target.value;
    renderIssueStream();
  });

  $('#sortSelect')?.addEventListener('change', e => {
    S.sort = e.target.value;
    renderIssueStream();
  });

  $('#refreshBtn')?.addEventListener('click', () => loadIssues());

  $('#clearTagBtn')?.addEventListener('click', () => {
    S.tag = 'all';
    renderDeskView();
  });

  const stage = $('#swipeStage');
  if (stage) {
    stage.onpointerdown = e => {
      if (SWIPE_TABS.length < 2 || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (e.target.closest('button, input, select, textarea, a')) return;
      const curIdx = Math.max(0, SWIPE_TABS.findIndex(t => t.id === S.filter));
      const track = $('#swipeTrack');
      if (track) track.style.transition = 'none';
      _swipeDrag = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startProg: curIdx,
        axis: null,
        width: stage.clientWidth || 1,
        samples: [{ x: e.clientX, t: e.timeStamp }],
      };
    };

    stage.onpointermove = e => {
      const d = _swipeDrag;
      if (!d || d.pointerId !== e.pointerId) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (d.axis === null && Math.max(Math.abs(dx), Math.abs(dy)) >= 6) {
        d.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        if (d.axis === 'x') {
          stage.setPointerCapture?.(e.pointerId);
          stage.classList.add('dragging');
          d.startX = e.clientX;
        }
      }
      if (d.axis !== 'x') return;
      d.samples.push({ x: e.clientX, t: e.timeStamp });
      while (d.samples.length > 2 && e.timeStamp - d.samples[0].t > 100) d.samples.shift();
      const raw = d.startProg - (e.clientX - d.startX) / d.width;
      const last = SWIPE_TABS.length - 1;
      const banded = raw < 0 ? raw * 0.35 : raw > last ? last + (raw - last) * 0.35 : raw;
      syncSwipeVisuals(banded);
    };

    const finishSwipe = (e, cancelled) => {
      const d = _swipeDrag;
      if (!d || d.pointerId !== e.pointerId) return;
      _swipeDrag = null;
      stage.classList.remove('dragging');
      if (d.axis !== 'x') return;
      if (!cancelled) {
        _swipeSuppressClick = true;
        setTimeout(() => { _swipeSuppressClick = false; }, 0);
      }
      const first = d.samples[0] || { x: e.clientX, t: e.timeStamp };
      const vx = (e.clientX - first.x) / Math.max(e.timeStamp - first.t, 1);
      const curIdx = Math.max(0, SWIPE_TABS.findIndex(t => t.id === S.filter));
      const moved = (d.startX - e.clientX) / d.width;
      const approxProg = curIdx + moved;
      let next = Math.round(approxProg);
      if (!cancelled && Math.abs(vx) > 0.11) {
        next = vx < 0 ? Math.floor(approxProg) + 1 : Math.ceil(approxProg) - 1;
      }
      selectSwipeTab(next, true);
    };

    stage.onpointerup = e => finishSwipe(e, false);
    stage.onpointercancel = e => finishSwipe(e, true);
    stage.onlostpointercapture = e => finishSwipe(e, false);

    stage.onclick = e => {
      if (_swipeSuppressClick) {
        _swipeSuppressClick = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const tagBtn = e.target.closest('[data-pick-tag]');
      if (tagBtn) {
        e.stopPropagation();
        S.tag = tagBtn.dataset.pickTag;
        renderDeskView();
        return;
      }
      const card = e.target.closest('.ticket-card');
      if (card) navigateTo('issue', Number(card.dataset.uid));
    };

    stage.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') {
        const card = e.target.closest('.ticket-card');
        if (card && !e.target.closest('[data-pick-tag]')) {
          e.preventDefault();
          navigateTo('issue', Number(card.dataset.uid));
        }
      }
    };
  }

  renderIssueStream();
  requestAnimationFrame(() => syncSwipeVisuals(activeIdx));
}
