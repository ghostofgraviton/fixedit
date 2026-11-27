export const DEFAULT_TAGS = [
  { id: 'water',       label: 'Water',       color: '#1b6e72' },
  { id: 'electricity', label: 'Electricity', color: '#f27a24' },
  { id: 'cleaning',    label: 'Cleaning',    color: '#4f8a70' },
  { id: 'wifi',        label: 'Wi-Fi',       color: '#5b2556' },
  { id: 'maintenance', label: 'Maintenance', color: '#a72144' },
  { id: 'mess',        label: 'Mess',        color: '#c95a0d' },
  { id: 'security',    label: 'Security',    color: '#7f1531' },
  { id: 'sports',      label: 'Sports',      color: '#6b7862' },
];

export function tagMeta(id) {
  const key = String(id || '').trim().toLowerCase();
  return DEFAULT_TAGS.find(t => t.id === key) || {
    id: key,
    label: key ? key.charAt(0).toUpperCase() + key.slice(1) : 'General',
    color: '#72756c',
  };
}

export const S = {
  user: null,
  issues: [],
  subscribedUids: new Set(),
  loadingIssues: false,
  issuesError: null,
  filter: 'all',
  tag: 'all',
  sort: 'newest',
  q: '',
  view: 'hero',
  activeUid: null,
  justCreatedIssue: null,
  profileOpen: false,
  profilePage: 'main',
  status: 'online',
  theme: 'system',
  pwOpen: false,
};

export function prefersReduced() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
