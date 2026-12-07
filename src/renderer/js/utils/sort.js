// Folders always come first, regardless of sort key.
export const sortEntries = (entries, { key, desc }) => {
  const dir = desc ? -1 : 1;
  return [...entries].sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    const av = a[key] ?? '';
    const bv = b[key] ?? '';
    if (typeof av === 'string' || typeof bv === 'string') {
      return String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' }) * dir;
    }
    return ((av || 0) - (bv || 0)) * dir;
  });
};

const DAY = 86400000;
const DATE_BUCKETS = ['Earlier', 'Previous 30 Days', 'Previous 7 Days', 'Yesterday', 'Today'];
const SIZE_BUCKETS = ['Empty', 'Small (under 1 MB)', 'Medium (1–100 MB)', 'Large (100 MB–1 GB)', 'Huge (over 1 GB)'];

const dateBucket = (ms, now) => {
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const age = startOfToday - ms;
  if (ms >= startOfToday) return 4;
  if (age <= DAY) return 3;
  if (age <= 7 * DAY) return 2;
  if (age <= 30 * DAY) return 1;
  return 0;
};

const sizeBucket = (size) => {
  if (!size) return 0;
  if (size < 1024 ** 2) return 1;
  if (size < 100 * 1024 ** 2) return 2;
  if (size < 1024 ** 3) return 3;
  return 4;
};

// Returns { rank, label } where rank orders the groups (ascending).
const GROUPERS = {
  type: (e) => (e.isDirectory ? { rank: '', label: 'Folders' } : {
    rank: (e.extension || '~').toLowerCase(),
    label: e.extension ? `${e.extension.replace(/^\./, '').toUpperCase()} files` : 'Other files',
  }),
  size: (e) => (e.isDirectory ? { rank: -1, label: 'Folders' } : { rank: sizeBucket(e.size), label: SIZE_BUCKETS[sizeBucket(e.size)] }),
  created: (e, now) => ({ rank: dateBucket(e.createdMs, now), label: DATE_BUCKETS[dateBucket(e.createdMs, now)] }),
  modified: (e, now) => ({ rank: dateBucket(e.modifiedMs, now), label: DATE_BUCKETS[dateBucket(e.modifiedMs, now)] }),
};

// Sorts entries and splits them into labelled groups. Without a group key there is one unlabelled group.
export const arrangeEntries = (entries, { key, desc, groupKey = 'none', groupDesc = false }, now = Date.now()) => {
  const sorted = sortEntries(entries, { key, desc });
  const grouper = GROUPERS[groupKey];
  if (!grouper) return [{ label: null, entries: sorted }];

  const groups = new Map();
  sorted.forEach((entry) => {
    const { rank, label } = grouper(entry, now);
    if (!groups.has(label)) groups.set(label, { label, rank, entries: [] });
    groups.get(label).entries.push(entry);
  });
  const dir = groupDesc ? -1 : 1;
  return [...groups.values()].sort((a, b) => (a.rank < b.rank ? -dir : a.rank > b.rank ? dir : 0));
};

export const flattenGroups = (groups) => groups.flatMap((g) => g.entries);
