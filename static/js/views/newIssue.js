import { api, errMsg } from '../api.js';
import { DEFAULT_TAGS, S, prefersReduced } from '../state.js';
import { $, esc, ic, spinnerSVG, toast } from '../ui.js';
import { handleUnauthorized, navigateTo, refreshSubscriptions, renderAccountPanel, viewEnter } from '../main.js';
import { loadIssues, renderRail } from './desk.js';

export function renderNewIssueView() {
  renderRail();
  renderAccountPanel();

  const mv = $('#mainView');
  if (!mv || !S.user) return;
  const chosenTags = new Set();
  let simTimer = null;

  mv.innerHTML = `
    <section class="page-sheet">
      <div class="sheet-bar">
        <button type="button" class="btn sm" id="newBackBtn">${ic('back')} Back to issues</button>
        <span class="role-badge student">New ticket</span>
      </div>
      <div class="sheet-body">
        <h1 class="sheet-title">Raise an issue</h1>
        <p style="color:var(--ink-muted);font-size:13.5px;margin-bottom:16px;">
          Include block, floor, room, and priority so maintenance can triage and resolve it fast.
        </p>

        <form id="newIssueForm" novalidate>
          <label class="f-label" for="newTitle">Title (3-100 characters)</label>
          <input id="newTitle" maxlength="100" placeholder="e.g. Hot water tap leaking in B-block 2nd floor washroom">
          <div class="field-hint">
            <span>Clear summary of the problem</span>
            <span id="titleCount">0 / 100</span>
          </div>

          <div id="similarMatchesMount"></div>

          <label class="f-label">Location & priority</label>
          <div class="grid-3">
            <input id="newBlock" maxlength="32" placeholder="Block (e.g. B)">
            <input id="newFloor" maxlength="16" placeholder="Floor (e.g. 2)">
            <input id="newRoom" maxlength="16" placeholder="Room / area">
          </div>
          <div style="margin-top:10px;max-width:240px;">
            <select id="newPriority" aria-label="Priority">
              <option value="normal" selected>Priority: Normal</option>
              <option value="urgent">Priority: Urgent</option>
              <option value="low">Priority: Low</option>
            </select>
          </div>

          <label class="f-label">Tags</label>
          <div class="tag-group" id="newTagPicker" style="gap:7px;">
            ${DEFAULT_TAGS.map(t => `
              <button type="button" class="tag-pill pick" data-pick="${t.id}">
                <span class="tag-dot" style="--tc:${t.color}"></span>${esc(t.label)}
              </button>`).join('')}
          </div>

          <label class="f-label" for="newBody">Details (minimum 5 characters)</label>
          <textarea id="newBody" placeholder="Describe what happened, exact location, and since when..."></textarea>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:20px;">
            <div class="stc-wrap" id="stcWrap">
              <div class="stc-track" id="stcTrack">
                <span class="stc-label-base" id="stcLabelBase">Slide to raise issue</span>
                <div class="stc-ink-fill" id="stcInkFill">
                  <span class="stc-ink-label" id="stcInkLabel">Slide to raise issue</span>
                </div>
                <button type="button" class="stc-thumb" id="stcThumb" aria-label="Slide to raise issue">
                  <span class="stc-icon-slot">
                    <span class="stc-arrow">${ic('arrow')}</span>
                    <span class="stc-check">${ic('check')}</span>
                    <span class="stc-spin">${spinnerSVG()}</span>
                  </span>
                </button>
              </div>
            </div>
            <button type="button" class="btn ghost" id="cancelNewBtn">Cancel</button>
          </div>
        </form>
      </div>
    </section>`;

  viewEnter();
  $('#newBackBtn').onclick = () => navigateTo('desk');
  $('#cancelNewBtn').onclick = () => navigateTo('desk');

  const titleEl = $('#newTitle');
  const bodyEl = $('#newBody');
  const countEl = $('#titleCount');

  async function checkSimilar() {
    const tVal = (titleEl?.value || '').trim();
    const bVal = (bodyEl?.value || '').trim();
    const mount = $('#similarMatchesMount');
    if (!mount) return;
    if (tVal.length < 4 && bVal.length < 6) {
      mount.innerHTML = '';
      return;
    }
    const r = await api('POST', '/issues/similar', { title: tVal || bVal, body: bVal, limit: 3 });
    if (!r.ok || !Array.isArray(r.data) || !r.data.length) {
      mount.innerHTML = '';
      return;
    }
    mount.innerHTML = `
      <div class="similar-box" role="region" aria-label="Similar existing issues">
        <div style="font-family:var(--f-mono);font-size:11px;font-weight:600;text-transform:uppercase;color:var(--tangerine-deep);margin-bottom:6px;">
          Similar open issues already reported
        </div>
        ${r.data.map(m => `
          <div class="similar-row">
            <span style="font-size:13px;"><strong>#${esc(m.uid)}</strong> ${esc(m.title)} <span class="status-chip ${esc(m.status)}">${esc(m.status)}</span></span>
            <button type="button" class="btn sm" data-open-sim="${esc(m.uid)}">View</button>
          </div>`).join('')}
      </div>`;

    mount.querySelectorAll('[data-open-sim]').forEach(b => {
      b.onclick = () => navigateTo('issue', Number(b.dataset.openSim));
    });
  }

  function scheduleSimilarCheck() {
    if (countEl && titleEl) countEl.textContent = `${titleEl.value.length} / 100`;
    clearTimeout(simTimer);
    simTimer = setTimeout(checkSimilar, 280);
  }

  titleEl?.addEventListener('input', scheduleSimilarCheck);
  bodyEl?.addEventListener('input', scheduleSimilarCheck);

  $('#newTagPicker').onclick = e => {
    const btn = e.target.closest('[data-pick]');
    if (!btn) return;
    const id = btn.dataset.pick;
    if (chosenTags.has(id)) {
      chosenTags.delete(id);
      btn.classList.remove('selected');
    } else {
      chosenTags.add(id);
      btn.classList.add('selected');
    }
  };

  let submitting = false;
  async function submitNewIssue() {
    if (submitting) return;
    const title = (titleEl?.value || '').trim();
    const body = (bodyEl?.value || '').trim();
    const block = ($('#newBlock')?.value || '').trim();
    const floor = ($('#newFloor')?.value || '').trim();
    const room = ($('#newRoom')?.value || '').trim();
    const priority = $('#newPriority')?.value || 'normal';

    if (title.length < 3) {
      toast('Title needs at least 3 characters.', 'warn');
      return;
    }
    if (body.length < 5) {
      toast('Details need at least 5 characters.', 'warn');
      return;
    }

    submitting = true;
    const wrap = $('#stcWrap');
    const inkLabel = $('#stcInkLabel');
    wrap?.classList.add('is-confirming');
    if (inkLabel) inkLabel.textContent = 'Raising';

    const r = await api('POST', '/issues', {
      title,
      body,
      tags: [...chosenTags],
      block,
      floor,
      room,
      priority,
    });

    submitting = false;
    if (!r.ok) {
      wrap?.classList.remove('is-confirming');
      if (inkLabel) inkLabel.textContent = 'Slide to raise issue';
      if (r.status === 401 || r.status === 403) handleUnauthorized();
      else toast(errMsg(r.data), 'bad');
      return;
    }

    wrap?.classList.remove('is-confirming');
    wrap?.classList.add('is-done');
    if (inkLabel) inkLabel.textContent = 'Raised';
    toast(`Issue #${r.data.uid} created — printing receipt.`, 'ok');
    S.justCreatedIssue = r.data;
    await Promise.all([loadIssues(), refreshSubscriptions()]);
    navigateTo('issue', r.data.uid);
  }

  // Slide-to-confirm gesture
  const track = $('#stcTrack');
  const thumb = $('#stcThumb');
  const inkFill = $('#stcInkFill');
  const labelBase = $('#stcLabelBase');
  if (track && thumb && inkFill) {
    let dragging = false;
    let startX = 0;
    let curX = 0;

    const maxTravel = () => Math.max(1, track.clientWidth - thumb.offsetWidth - 6);
    const setProg = px => {
      const m = maxTravel();
      curX = Math.max(0, Math.min(m, px));
      const ratio = curX / m;
      thumb.style.transform = `translate3d(${curX.toFixed(1)}px, 0, 0)`;
      const rightInset = Math.max(0, track.clientWidth - (curX + thumb.offsetWidth + 3));
      inkFill.style.opacity = String(Math.min(1, ratio * 1.35));
      inkFill.style.clipPath = `inset(0px ${rightInset.toFixed(1)}px 0px 0px round 999px)`;
      if (labelBase) labelBase.style.opacity = String(Math.max(0, 1 - ratio * 1.4));
    };

    thumb.onpointerdown = e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragging = true;
      startX = e.clientX - curX;
      thumb.classList.add('is-dragging');
      thumb.setPointerCapture?.(e.pointerId);
    };

    thumb.onpointermove = e => {
      if (!dragging) return;
      setProg(e.clientX - startX);
    };

    const endDrag = async () => {
      if (!dragging) return;
      dragging = false;
      thumb.classList.remove('is-dragging');
      const ratio = curX / maxTravel();
      if (ratio >= 0.82) {
        setProg(maxTravel());
        await submitNewIssue();
      } else {
        setProg(0);
      }
    };

    thumb.onpointerup = endDrag;
    thumb.onpointercancel = endDrag;
    thumb.onclick = () => {
      if (prefersReduced() || curX === 0) submitNewIssue();
    };
  }

  $('#newIssueForm').onsubmit = e => {
    e.preventDefault();
    submitNewIssue();
  };
}
