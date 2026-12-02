// Folders always come first, regardless of sort key.
export const sortEntries = (entries, { key, desc }) => {
  const dir = desc ? -1 : 1;
  return [...entries].sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    const av = a[key];
    const bv = b[key];
    if (typeof av === 'string') {
      return av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' }) * dir;
    }
    return (av - bv) * dir;
  });
};
