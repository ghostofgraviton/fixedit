import { api, errMsg } from '../api.js';
import { DEFAULT_TAGS, S, tagMeta } from '../state.js';
import { $, EMPTY_ART, avatarSVG, esc, ic, spinnerSVG } from '../ui.js';
import { handleUnauthorized, navigateTo, renderAccountPanel, updateTopBadge, viewEnter } from '../main.js';
import {
  SWIPE_TABS,
  attachSwipeStage,
  consumeSwipeClickSuppression,
  selectSwipeTab,
  syncSwipeVisuals,
} from '../physics/swipeTabs.js';

let _cleanupStage = null;

export async function loadIssues() {
  if (!S.user) return;
  S.loadingIssues = true;
  S.issuesError = null;
  updateTopBadge();
  if (S.view === 'desk') renderIssueStream();

  const r = await api('GET', '/issues?limit=200');
  S.loadingIssues = false;

  if (!r.ok) {
    if (r.status === 401 || r.status === 403) {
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

function getAllTags() {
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
      <div class="rail-title">Workspace</div>
      <div class="rail-nav">
        <button class="rail-item ${S.view === 'desk' && S.tag === 'all' ? 'active' : ''}" data-nav="desk">
          ${ic('inbox')} <span>Issue Desk</span> <span class="rail-cnt">${total}</span>
        </button>
        ${S.user.role === 'student' ? `
          <button class="rail-item ${S.view === 'new' ? 'active' : ''}" data-nav="new">
            ${ic('plus')} <span>Raise issue</span>
          </button>` : ''}
        ${S.user.role === 'admin' ? `
          <button class="rail-item ${S.view === 'users' ? 'active' : ''}" data-nav="users">
            ${ic('users')} <span>Manage users</span>
          </button>` : ''}
      </div>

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
      </div>
    </div>

    <div class="pulse-card" aria-label="Resolution summary">
      <div class="pulse-head">
        <span>Resolved rate</span>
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
      if (nav.dataset.nav === 'desk') navigateTo('desk', null, { resetFilters: true });
      else navigateTo(nav.dataset.nav);
      return;
    }
    const tg = e.target.closest('[data-tag]');
    if (tg) {
      S.tag = tg.dataset.tag;
      navigateTo('desk');
    }
  };
}

function renderTagPills(tags) {
  if (!tags || !tags.length) return '';
  return `<span class="tag-group">${tags.map(t => {
    const m = tagMeta(t);
    return `<button type="button" class="tag-pill" data-pick-tag="${esc(m.id)}" title="Filter by ${esc(m.label)}"><span class="tag-dot" style="--tc:${m.color}"></span>${esc(m.label)}</button>`;
  }).join('')}</span>`;
}

function filterSortIssuesForStatus(statusKey) {
  const q = S.q.trim().toLowerCase();
  let items = S.issues.filter(i => {
    const statusOk = statusKey === 'all' || i.status === statusKey;
    const tagsLower = (i.tags || []).map(t => String(t).toLowerCase());
    const tagOk = S.tag === 'all' || tagsLower.includes(S.tag);
    const hay = `${i.uid} #${i.uid} ${i.title} ${i.author} ${i.block || ''} ${i.room || ''} ${tagsLower.join(' ')}`.toLowerCase();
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

function buildIssueCardsMarkup(items) {
  return items.map(i => {
    const isSub = i.is_subscribed || S.subscribedUids.has(Number(i.uid));
    const loc = [i.block, i.floor, i.room].filter(Boolean).join('/');
    return `
      <article class="ticket-card ${i.status === 'closed' ? 'is-closed' : ''}" data-uid="${i.uid}" tabindex="0">
        <div class="uid-badge">#${String(i.uid).padStart(3, '0')}</div>
        <div class="ticket-main">
          <div class="ticket-title">${esc(i.title)}</div>
          <div class="ticket-meta">
            <span class="author-tag">${avatarSVG(i.author, 18)} ${esc(i.author)}</span>
            ${loc ? `<span class="mono" style="font-size:11.5px;">${esc(loc)}</span>` : ''}
            ${i.accepted_comment_no ? `<span class="acc-badge">${ic('check')} Solved</span>` : ''}
            ${renderTagPills(i.tags)}
          </div>
        </div>
        <div class="ticket-right">
          ${i.priority && i.priority !== 'normal' ? `<span class="prio-chip ${esc(i.priority)}">${esc(i.priority)}</span>` : ''}
          <span class="sub-metric" title="${i.subs_count} watching">${ic('bell')} ${i.subs_count}${isSub ? ' ·' : ''}</span>
          <span class="status-chip ${esc(i.status)}">${esc(i.status)}</span>
          <span class="row-arrow">${ic('chevron')}</span>
        </div>
      </article>`;
  }).join('');
}

function renderPaneMarkup(statusKey) {
  if (S.loadingIssues && !S.issues.length) {
    return `<div class="ticket-stream">` + [1, 2, 3, 4].map(() => `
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
    const filtered = statusKey !== 'all' || S.tag !== 'all' || Boolean(S.q.trim());
    return `
      <div class="state-card">
        ${EMPTY_ART}
        <h3>${filtered ? 'No matching issues' : 'All quiet at the desk'}</h3>
        <p>${filtered
          ? 'No issues in this view match your active tag or search.'
          : 'Nothing has been logged yet. Raise an issue whenever something needs attention.'}</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:6px;">
          ${filtered ? `<button class="btn sm" data-reset-pane="1">${ic('x')} Reset filters</button>` : ''}
          ${S.user?.role === 'student' ? `<button class="btn primary sm" data-raise-pane="1">${ic('plus')} Raise an issue</button>` : ''}
        </div>
      </div>`;
  }

  return `<div class="ticket-stream">${buildIssueCardsMarkup(items)}</div>`;
}

export function renderIssueStream() {
  for (const t of SWIPE_TABS) {
    const pane = $(`#swipePane-${t.id}`);
    if (pane) pane.innerHTML = renderPaneMarkup(t.id);
  }

  const retryBtn = $('#retryBtn');
  if (retryBtn) retryBtn.onclick = () => loadIssues();

  document.querySelectorAll('[data-reset-pane]').forEach(btn => {
    btn.onclick = () => navigateTo('desk', null, { resetFilters: true });
  });

  document.querySelectorAll('[data-raise-pane]').forEach(btn => {
    btn.onclick = () => navigateTo('new');
  });
}

export function renderDeskView() {
  if (_cleanupStage) {
    _cleanupStage();
    _cleanupStage = null;
  }
  renderRail();
  renderAccountPanel();

  const mv = $('#mainView');
  if (!mv) return;

  const totalCount = S.issues.length;
  const openCount = S.issues.filter(i => i.status === 'open').length;
  const closedCount = totalCount - openCount;
  const countsMap = { all: totalCount, open: openCount, closed: closedCount };
  const activeTag = S.tag !== 'all' ? tagMeta(S.tag) : null;
  const activeIdx = Math.max(0, SWIPE_TABS.findIndex(t => t.id === S.filter));

  mv.innerHTML = `
    <section class="control-dock" aria-label="Filter and sort issues">
      <div class="swipe-tablist-row">
        <div class="swipe-tablist" id="swipeTablist" role="tablist" aria-label="Issue views: All, Open, Closed">
          ${SWIPE_TABS.map((t, idx) => `
            <button type="button" class="swipe-tab-btn" role="tab" aria-selected="${idx === activeIdx}" tabindex="${idx === activeIdx ? 0 : -1}" data-swipe-idx="${idx}">
              ${ic(t.icon)} <span>${t.title}</span> <span class="seg-cnt">${countsMap[t.id]}</span>
            </button>`).join('')}
          <div class="swipe-overlay" id="swipeOverlay" aria-hidden="true" style="background:var(--plum);">
            ${SWIPE_TABS.map(t => `
              <span class="swipe-overlay-item" style="color:#ffffff;">
                ${ic(t.icon)} <span>${t.title}</span> <span class="seg-cnt" style="background:rgba(255,255,255,0.22);color:#ffffff;">${countsMap[t.id]}</span>
              </span>`).join('')}
          </div>
        </div>

        <div class="dock-controls" style="flex:1;justify-content:flex-end;">
          <div class="search-wrap">
            ${ic('search')}
            <input id="searchInput" placeholder="Search #id, title, roll, or tag..." value="${esc(S.q)}" aria-label="Search issues">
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
      </div>

      ${activeTag ? `
        <div class="active-tag-strip">
          <span style="display:inline-flex;align-items:center;gap:8px;">
            <span class="tag-dot" style="--tc:${activeTag.color}"></span>
            <span>Showing issues tagged <strong>${esc(activeTag.label)}</strong></span>
          </span>
          <button class="btn ghost sm" id="clearTagBtn">${ic('x')} Clear</button>
        </div>` : ''}
    </section>

    <div class="swipe-stage" id="swipeStage">
      <div class="swipe-track" id="swipeTrack" style="width:${SWIPE_TABS.length * 100}%;transform:translate3d(${(-activeIdx * 100) / SWIPE_TABS.length}%,0,0);">
        ${SWIPE_TABS.map((t, idx) => `
          <div class="swipe-pane" id="swipePane-${t.id}" data-pane-idx="${idx}" style="width:${100 / SWIPE_TABS.length}%;opacity:${idx === activeIdx ? 1 : 0.35};"></div>`).join('')}
      </div>
    </div>`;

  viewEnter();

  $('#swipeTablist').onclick = e => {
    const btn = e.target.closest('[data-swipe-idx]');
    if (!btn) return;
    selectSwipeTab(Number(btn.dataset.swipeIdx), true, () => renderRail());
  };

  $('#searchInput').oninput = e => {
    S.q = e.target.value;
    renderIssueStream();
  };

  $('#sortSelect').onchange = e => {
    S.sort = e.target.value;
    renderIssueStream();
  };

  $('#refreshBtn').onclick = () => loadIssues();

  $('#clearTagBtn')?.addEventListener('click', () => {
    S.tag = 'all';
    navigateTo('desk');
  });

  const stage = $('#swipeStage');
  if (stage) {
    _cleanupStage = attachSwipeStage(stage, () => renderRail());

    stage.onclick = e => {
      if (consumeSwipeClickSuppression()) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const tagBtn = e.target.closest('[data-pick-tag]');
      if (tagBtn) {
        e.stopPropagation();
        S.tag = tagBtn.dataset.pickTag;
        navigateTo('desk');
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
