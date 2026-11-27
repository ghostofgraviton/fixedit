import { api, errMsg } from '../api.js';
import { S } from '../state.js';
import { $, esc, ic, spinnerSVG, toast } from '../ui.js';
import { handleUnauthorized, navigateTo, renderAccountPanel, viewEnter } from '../main.js';
import { renderRail } from './desk.js';

export async function renderUsersView() {
  renderRail();
  renderAccountPanel();

  const mv = $('#mainView');
  if (!mv || S.user?.role !== 'admin') return;

  mv.innerHTML = `
    <section class="page-sheet">
      <div class="sheet-bar">
        <button type="button" class="btn sm" id="usersBackBtn">${ic('back')} Back to issues</button>
        <span class="role-badge admin">Admin tools</span>
      </div>
      <div class="sheet-body">
        <h1 class="sheet-title">Manage users</h1>

        <form id="createUserForm" novalidate>
          <label class="f-label">Create student or admin account</label>
          <div class="grid-2">
            <select id="cuRole" aria-label="Role">
              <option value="student">Student</option>
              <option value="admin">Admin</option>
            </select>
            <input id="cuRoll" class="mono" placeholder="Roll / ID (e.g. IC2026099)">
          </div>
          <div class="grid-2" style="margin-top:10px;">
            <input id="cuName" placeholder="Full name">
            <input id="cuPw" type="password" placeholder="Initial password (min 4 chars)">
          </div>
          <div style="margin-top:14px;">
            <button type="submit" class="btn primary" id="cuBtn">${ic('plus')} Create account</button>
          </div>
        </form>

        <hr class="hr-soft">

        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <label class="f-label" for="userFilterInput" style="margin:0;">Directory</label>
          <input id="userFilterInput" placeholder="Filter by roll or name..." style="max-width:260px;">
        </div>

        <div id="usersTableMount" style="margin-top:10px;">
          <div style="display:flex;align-items:center;gap:8px;color:var(--ink-muted);font-size:13px;">
            ${spinnerSVG()} <span>Loading users...</span>
          </div>
        </div>
      </div>
    </section>`;

  viewEnter();
  $('#usersBackBtn').onclick = () => navigateTo('desk');

  let allUsers = [];
  const mount = $('#usersTableMount');

  function drawTable() {
    const q = ($('#userFilterInput')?.value || '').trim().toLowerCase();
    const rows = allUsers.filter(u => !q || u.roll.toLowerCase().includes(q) || (u.name || '').toLowerCase().includes(q));
    if (!mount) return;
    if (!rows.length) {
      mount.innerHTML = `<p style="color:var(--ink-muted);font-size:13px;">No matching users.</p>`;
      return;
    }

    mount.innerHTML = `
      <div class="users-table-wrap">
        <table class="users-table">
          <thead>
            <tr>
              <th>Roll / ID</th>
              <th>Role</th>
              <th>Name</th>
              <th>Raised</th>
              <th>Watched</th>
              <th>Presence</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(u => `
              <tr>
                <td class="mono">${esc(u.roll)}</td>
                <td><span class="role-badge ${esc(u.role)}">${esc(u.role)}</span></td>
                <td>${esc(u.name || '—')}</td>
                <td class="mono">${u.raised_count}</td>
                <td class="mono">${u.subscribed_count}</td>
                <td>${(() => {
                  const p = (u.roll === S.user?.roll ? S.status : 'online') || 'online';
                  const dotColor = p === 'away' ? '#e0a818' : p === 'busy' ? '#d63e32' : '#22a05a';
                  const lbl = p === 'away' ? 'Away' : p === 'busy' ? 'Busy' : 'Online';
                  return `<span class="mono" style="display:inline-flex;align-items:center;gap:6px;font-size:12px;"><i style="width:8px;height:8px;border-radius:50%;background:${dotColor};display:inline-block;"></i>${lbl}</span>`;
                })()}</td>
                <td>${u.role === 'student' && u.banned ? `<span class="prio-chip urgent">Banned</span>` : `<span class="status-chip open">Active</span>`}</td>
                <td style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${u.role === 'student' ? `
                    <button type="button" class="btn sm ${u.banned ? 'aqua' : 'danger'}" data-ban-roll="${esc(u.roll)}" data-ban-next="${!u.banned}">
                      ${ic(u.banned ? 'check' : 'ban')} ${u.banned ? 'Unban' : 'Ban'}
                    </button>` : ''}
                  <button type="button" class="btn sm" data-reset-roll="${esc(u.roll)}">
                    ${ic('key')} Reset pw
                  </button>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  async function loadUsers() {
    const r = await api('GET', '/users');
    if (!r.ok) {
      if (r.status === 401 || r.status === 403) return handleUnauthorized();
      if (mount) mount.innerHTML = `<div class="login-error">${esc(errMsg(r.data))}</div>`;
      return;
    }
    allUsers = Array.isArray(r.data) ? r.data : [];
    drawTable();
  }

  $('#userFilterInput')?.addEventListener('input', drawTable);

  mount?.addEventListener('click', async e => {
    const banBtn = e.target.closest('[data-ban-roll]');
    if (banBtn) {
      const target = banBtn.dataset.banRoll;
      const banned = banBtn.dataset.banNext === 'true';
      banBtn.disabled = true;
      const r = await api('PATCH', `/users/${encodeURIComponent(target)}/ban`, { banned });
      banBtn.disabled = false;
      if (r.ok) {
        toast(`${target} ${banned ? 'banned' : 'unbanned'}.`, 'ok');
        await loadUsers();
      } else {
        toast(errMsg(r.data), 'bad');
      }
      return;
    }

    const resetBtn = e.target.closest('[data-reset-roll]');
    if (resetBtn) {
      const target = resetBtn.dataset.resetRoll;
      const nextPw = window.prompt(`New password for ${target} (min 4 chars):`);
      if (!nextPw) return;
      if (nextPw.length < 4) return toast('Password must be at least 4 characters.', 'warn');
      resetBtn.disabled = true;
      const r = await api('POST', `/users/${encodeURIComponent(target)}/reset-password`, { new_password: nextPw });
      resetBtn.disabled = false;
      if (r.ok) toast(`Password reset for ${target}.`, 'ok');
      else toast(errMsg(r.data), 'bad');
    }
  });

  $('#createUserForm').onsubmit = async e => {
    e.preventDefault();
    const role = $('#cuRole').value;
    const roll = ($('#cuRoll').value || '').trim();
    const name = ($('#cuName').value || '').trim();
    const password = ($('#cuPw').value || '').trim();
    if (!roll) return toast('Enter a roll number or admin ID.', 'warn');
    if (password.length < 4) return toast('Initial password needs at least 4 characters.', 'warn');

    const btn = $('#cuBtn');
    btn.disabled = true;
    btn.innerHTML = `${spinnerSVG()} Creating...`;
    const r = await api('POST', '/users', { roll, role, name, password });
    btn.disabled = false;
    btn.innerHTML = `${ic('plus')} Create account`;

    if (r.ok) {
      toast(`Created ${role} ${roll}.`, 'ok');
      $('#cuRoll').value = '';
      $('#cuName').value = '';
      $('#cuPw').value = '';
      await loadUsers();
    } else {
      toast(errMsg(r.data), 'bad');
    }
  };

  await loadUsers();
}
