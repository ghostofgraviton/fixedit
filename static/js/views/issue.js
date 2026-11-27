import { api, errMsg } from '../api.js';
import { S, tagMeta } from '../state.js';
import { $, actionStrip, avatarSVG, esc, ic, pressPop, spinnerSVG, toast } from '../ui.js';
import { handleUnauthorized, navigateTo, refreshSubscriptions, renderAccountPanel, viewEnter } from '../main.js';
import { attachBellPhysics, bellButtonHTML } from '../physics/bell.js';
import { attachHoldToDelete } from '../physics/holdDelete.js';
import { mountReceiptPrinter } from '../physics/receipt.js';
import { loadIssues, renderRail } from './desk.js';

let _cleanupBell = null;
let _cleanupHold = null;
let _cleanupReceipt = null;

function cleanupIssueEffects() {
  if (_cleanupBell) { _cleanupBell(); _cleanupBell = null; }
  if (_cleanupHold) { _cleanupHold(); _cleanupHold = null; }
  if (_cleanupReceipt) { _cleanupReceipt(); _cleanupReceipt = null; }
}

function renderTagPills(tags) {
  if (!tags || !tags.length) return '';
  return `<span class="tag-group">${tags.map(t => {
    const m = tagMeta(t);
    return `<button type="button" class="tag-pill" data-pick-tag="${esc(m.id)}"><span class="tag-dot" style="--tc:${m.color}"></span>${esc(m.label)}</button>`;
  }).join('')}</span>`;
}

export async function renderIssueView(uid) {
  cleanupIssueEffects();
  renderRail();
  renderAccountPanel();

  const mv = $('#mainView');
  if (!mv || !S.user) return;

  mv.innerHTML = `
    <section class="page-sheet">
      <div class="sheet-bar">
        <button class="btn sm" id="loadBackBtn">${ic('back')} Back to issues</button>
        <span class="uid-badge">#${String(uid).padStart(3, '0')}</span>
      </div>
      <div class="state-card" style="border:0;box-shadow:none;">
        ${spinnerSVG()}
        <p>Loading ticket details and thread...</p>
      </div>
    </section>`;
  $('#loadBackBtn').onclick = () => navigateTo('desk');

  const [issueRes, commentsRes] = await Promise.all([
    api('GET', `/issues/${uid}`),
    api('GET', `/issues/${uid}/comments`),
  ]);

  if (issueRes.status === 401 || issueRes.status === 403 || commentsRes.status === 401 || commentsRes.status === 403) {
    handleUnauthorized();
    return;
  }

  if (!issueRes.ok) {
    mv.innerHTML = `
      <section class="page-sheet">
        <div class="sheet-bar">
          <button class="btn sm" id="errBackBtn">${ic('back')} Back to issues</button>
        </div>
        <div class="state-card error" style="border:0;box-shadow:none;border-radius:0;" role="alert">
          ${ic('alert')}
          <h3>Could not open issue #${esc(uid)}</h3>
          <p>${esc(errMsg(issueRes.data))}</p>
          <button class="btn primary sm" id="retryIssueBtn">${ic('refresh')} Retry</button>
        </div>
      </section>`;
    $('#errBackBtn').onclick = () => navigateTo('desk');
    $('#retryIssueBtn').onclick = () => renderIssueView(uid);
    return;
  }

  const issue = issueRes.data;
  const rawComments = commentsRes.ok && Array.isArray(commentsRes.data) ? commentsRes.data : [];
  const isOpen = issue.status === 'open';
  const isAdmin = S.user.role === 'admin';
  const isOwner = issue.author === S.user.roll;
  const canAccept = isOpen && (isAdmin || isOwner);
  const isSub = Boolean(issue.is_subscribed || S.subscribedUids.has(Number(issue.uid)));
  const locParts = [issue.block && `Block ${issue.block}`, issue.floor && `Floor ${issue.floor}`, issue.room && `Room ${issue.room}`].filter(Boolean);

  // Pin accepted solution first when present
  const comments = [...rawComments].sort((a, b) => {
    const aAcc = issue.accepted_comment_no === a.comment_no || a.is_accepted ? 1 : 0;
    const bAcc = issue.accepted_comment_no === b.comment_no || b.is_accepted ? 1 : 0;
    if (aAcc !== bAcc) return bAcc - aAcc;
    return a.comment_no - b.comment_no;
  });

  const showCreatedReceipt = Boolean(S.justCreatedIssue && Number(S.justCreatedIssue.uid) === Number(issue.uid));

  mv.innerHTML = `
    <div id="receiptMount"></div>
    <section class="page-sheet" id="issueDetail">
      <div class="sheet-bar">
        <button class="btn sm" id="backHomeBtn">${ic('back')} Back to issues</button>
        <span class="uid-badge">#${String(issue.uid).padStart(3, '0')}</span>
        <span class="status-chip ${esc(issue.status)}">${esc(issue.status)}</span>
        ${issue.priority ? `<span class="prio-chip ${esc(issue.priority)}">${esc(issue.priority)}</span>` : ''}
        <div class="spacer"></div>
        <span class="sub-metric">${ic('bell')} ${issue.subs_count} watching</span>
      </div>

      <div class="sheet-body">
        <h1 class="sheet-title">${esc(issue.title)}</h1>
        <div class="ticket-meta">
          <span class="author-tag">${avatarSVG(issue.author, 22)} Raised by ${esc(issue.author)}</span>
          ${locParts.length ? `<span class="mono" style="font-size:12px;">${esc(locParts.join(' · '))}</span>` : ''}
          ${renderTagPills(issue.tags)}
        </div>

        <div class="issue-prose">${issue.body ? esc(issue.body) : '<span style="color:var(--ink-muted)">No description provided.</span>'}</div>

        <div class="action-strip">
          ${bellButtonHTML(isSub, !isOpen && !isAdmin)}
          <button type="button" class="btn sm" id="reprintReceiptBtn">${ic('print')} Reprint receipt</button>
          ${isAdmin ? `
            <button type="button" class="btn sm" data-act="status">
              ${ic(isOpen ? 'lock' : 'unlock')} ${isOpen ? 'Close issue' : 'Reopen issue'}
            </button>
            <button type="button" class="hold-del-btn" id="holdDeleteIssueBtn" style="margin-left:auto" aria-label="Hold to delete issue">
              <span class="hold-del-fill" aria-hidden="true"></span>
              <span class="hold-del-label-inner">
                <span class="hold-del-icon" aria-hidden="true">${ic('trash')}</span>
                <span class="hold-del-text">Hold to delete</span>
              </span>
            </button>` : ''}
        </div>

        <h2 class="sec-title">Discussion <span class="rail-cnt" style="margin-left:0">${comments.length}</span></h2>
        ${!commentsRes.ok ? `
          <div class="login-error">${ic('alert')}<span>Could not load comments: ${esc(errMsg(commentsRes.data))}</span></div>
        ` : `
          <div class="comments-stack">
            ${comments.length ? comments.map(m => {
              const isAccepted = issue.accepted_comment_no === m.comment_no || Boolean(m.is_accepted);
              return `
                <article class="comment-card ${m.is_solution ? 'solution' : ''} ${isAccepted ? 'accepted' : ''}">
                  <div class="comment-head">
                    <span class="author-tag">${avatarSVG(m.roll, 22)} ${esc(m.roll)}</span>
                    <span class="mono" style="font-size:11.5px;color:var(--ink-muted)">#${m.comment_no}</span>
                    ${m.is_solution ? `<span class="sol-badge">${ic('check')} Proposed solution</span>` : ''}
                    ${isAccepted ? `<span class="acc-badge">${ic('check')} Accepted answer</span>` : ''}
                  </div>
                  <p class="comment-text">${m.body ? esc(m.body) : '<span style="color:var(--ink-muted)">(empty comment)</span>'}</p>
                  ${(m.is_solution || (m.comment_no > 1 && (S.user.roll === m.roll || isAdmin) && (isOpen || isAdmin))) ? `
                    <div class="vote-row">
                      ${m.is_solution ? `
                        <span class="vote-pill">${ic('up')} ${m.votes_count ?? 0} votes</span>
                        <button type="button" class="btn sm ${m.has_voted ? 'aqua' : ''}" data-act="toggle-vote" data-c="${m.comment_no}" ${!isOpen ? 'disabled' : ''}>
                          ${ic(m.has_voted ? 'down' : 'up')} ${m.has_voted ? 'Remove vote' : 'Vote'}
                        </button>
                        ${canAccept ? (isAccepted
                          ? `<button type="button" class="btn ghost sm" data-act="clear-accept">Unaccept</button>`
                          : `<button type="button" class="btn sm" data-act="accept" data-c="${m.comment_no}">${ic('check')} Accept solution</button>`) : ''}
                      ` : ''}
                      ${(m.comment_no > 1 && (S.user.roll === m.roll || isAdmin) && (isOpen || isAdmin)) ? `
                        <button type="button" class="btn danger sm" data-act="del_comment" data-c="${m.comment_no}" style="margin-left:auto">${ic('trash')} Delete</button>
                      ` : ''}
                    </div>` : ''}
                </article>`;
            }).join('') : '<p style="color:var(--ink-muted);font-size:13.5px;">No comments yet. Be the first to share an update or fix.</p>'}
          </div>`}

        <h2 class="sec-title">Add to thread</h2>
        ${isOpen ? `
          <div class="composer-box">
            <textarea id="commentInput" placeholder="Write a comment or suggest a solution (minimum 5 characters)..."></textarea>
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:12px;">
              <label class="check-toggle">
                <input type="checkbox" id="solutionCheck">
                <span>Mark as proposed solution</span>
              </label>
              <div class="spacer"></div>
              <button type="button" class="btn primary" data-act="comment">Post comment</button>
            </div>
          </div>
        ` : `
          <div class="closed-note">
            ${ic('lock')}
            <span>This issue is closed. Commenting, voting, and student subscriptions are paused until an admin reopens it.</span>
          </div>`}
      </div>
    </section>`;

  viewEnter();

  $('#backHomeBtn').onclick = () => {
    cleanupIssueEffects();
    navigateTo('desk');
  };

  $('#reprintReceiptBtn').onclick = () => {
    if (_cleanupReceipt) { _cleanupReceipt(); _cleanupReceipt = null; }
    _cleanupReceipt = mountReceiptPrinter($('#receiptMount'), issue);
  };

  if ($('#bellSubBtn')) {
    _cleanupBell = attachBellPhysics($('#bellSubBtn'), isSub);
  }

  if (isAdmin && $('#holdDeleteIssueBtn')) {
    _cleanupHold = attachHoldToDelete($('#holdDeleteIssueBtn'), {
      holdDuration: 1200,
      onComplete: async () => {
        const hBtn = $('#holdDeleteIssueBtn');
        if (hBtn) hBtn.disabled = true;
        const r = await api('DELETE', `/issues/${uid}`);
        if (r.ok) {
          toast(`Issue #${uid} deleted.`, 'ok');
          cleanupIssueEffects();
          await Promise.all([loadIssues(), refreshSubscriptions()]);
          navigateTo('desk');
        } else {
          if (hBtn) {
            hBtn.disabled = false;
            hBtn.classList.remove('is-complete');
          }
          toast(errMsg(r.data), 'bad');
        }
      },
    });
  }

  if (showCreatedReceipt) {
    S.justCreatedIssue = null;
    if (_cleanupReceipt) { _cleanupReceipt(); _cleanupReceipt = null; }
    _cleanupReceipt = mountReceiptPrinter($('#receiptMount'), issue);
  }

  $('#issueDetail').onclick = async e => {
    const tagBtn = e.target.closest('[data-pick-tag]');
    if (tagBtn) {
      S.tag = tagBtn.dataset.pickTag;
      cleanupIssueEffects();
      return navigateTo('desk');
    }

    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    btn.disabled = true;
    pressPop(btn);

    let r;
    let strip = null;

    if (act === 'sub') {
      const nowSub = !isSub;
      btn._triggerBellRing?.(nowSub);
      r = await api('POST', `/issues/${uid}/subscribe`);
      if (nowSub && r.ok) {
        strip = ['Subscribed to this issue', 'teal'];
      } else if (!nowSub) {
        r = await api('DELETE', `/issues/${uid}/subscribe`);
        strip = ['Unsubscribed', 'slate'];
      }
    } else if (act === 'del_comment') {
      r = await api('DELETE', `/issues/${uid}/comments/${btn.dataset.c}`);
      strip = ['Comment deleted', 'rose'];
    } else if (act === 'toggle-vote') {
      const cno = btn.dataset.c;
      const commentObj = comments.find(item => String(item.comment_no) === String(cno));
      if (commentObj?.has_voted) {
        r = await api('DELETE', `/issues/${uid}/comments/${cno}/vote`);
        strip = ['Vote removed', 'rose'];
      } else {
        r = await api('POST', `/issues/${uid}/comments/${cno}/vote`);
        strip = ['Vote added', 'amber'];
      }
    } else if (act === 'accept') {
      r = await api('PATCH', `/issues/${uid}/accept/${btn.dataset.c}`);
      strip = ['Accepted as solution', 'sage'];
    } else if (act === 'clear-accept') {
      r = await api('DELETE', `/issues/${uid}/accept`);
      strip = ['Cleared accepted solution', 'slate'];
    } else if (act === 'comment') {
      const body = ($('#commentInput')?.value || '').trim();
      const is_solution = Boolean($('#solutionCheck')?.checked);
      if (body.length < 5) {
        btn.disabled = false;
        return toast('Comment must be at least 5 characters.', 'warn');
      }
      r = await api('POST', `/issues/${uid}/comments`, { body, is_solution });
      strip = [is_solution ? 'Posted as solution' : 'Comment posted', is_solution ? 'sage' : 'teal'];
    } else if (act === 'status') {
      r = await api('PATCH', `/issues/${uid}/status`, { status: isOpen ? 'closed' : 'open' });
      strip = [isOpen ? 'Issue closed' : 'Issue reopened', isOpen ? 'rose' : 'sage'];
    }

    btn.disabled = false;
    if (r && r.ok) {
      if (strip) actionStrip(btn, strip[0], strip[1]);
      else toast('Updated', 'ok');
      await Promise.all([loadIssues(), refreshSubscriptions()]);
      renderIssueView(uid);
    } else if (r) {
      if (r.status === 401 || r.status === 403) handleUnauthorized();
      else toast(errMsg(r.data), 'bad');
    }
  };
}
