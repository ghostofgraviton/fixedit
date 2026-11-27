import { S } from './state.js';

export function parseHash() {
  const raw = (window.location.hash || '').replace(/^#/, '');
  if (!raw || raw === 'home') return { view: 'desk', uid: null, tag: 'all' };
  if (raw === 'new') return { view: 'new', uid: null, tag: 'all' };
  if (raw === 'users') return { view: 'users', uid: null, tag: 'all' };

  const issueMatch = raw.match(/^issue\/(\d+)$/);
  if (issueMatch) return { view: 'issue', uid: Number(issueMatch[1]), tag: 'all' };

  const tagMatch = raw.match(/^tag\/([a-z0-9_-]+)$/i);
  if (tagMatch) return { view: 'desk', uid: null, tag: tagMatch[1].toLowerCase() };

  return { view: 'desk', uid: null, tag: 'all' };
}

export function setHash(hashStr) {
  const next = hashStr.startsWith('#') ? hashStr : `#${hashStr}`;
  if (window.location.hash !== next) {
    window.location.hash = next;
  }
}

export function applyRouteFromHash(onRoute) {
  if (!S.user) return;
  const parsed = parseHash();
  if (parsed.view === 'users' && S.user.role !== 'admin') {
    S.view = 'desk';
    S.activeUid = null;
    onRoute();
    return;
  }
  if (parsed.view === 'new' && S.user.role !== 'student') {
    S.view = 'desk';
    S.activeUid = null;
    onRoute();
    return;
  }
  S.view = parsed.view;
  S.activeUid = parsed.uid;
  if (parsed.tag !== 'all') S.tag = parsed.tag;
  onRoute();
}
