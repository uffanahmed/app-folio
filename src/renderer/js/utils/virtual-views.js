// Virtual views are file lists that are not a real folder: "recents" or "tag:<Name>".
export const TAG_PREFIX = 'tag:';

export const tagVirtualId = (tag) => `${TAG_PREFIX}${tag}`;

export const virtualTitle = (virtual) => {
  if (!virtual) return null;
  if (virtual === 'recents') return 'Recents';
  if (virtual.startsWith(TAG_PREFIX)) return virtual.slice(TAG_PREFIX.length);
  return null;
};
