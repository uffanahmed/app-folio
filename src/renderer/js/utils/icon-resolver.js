// Icon sets come from the main process as { id, label, isDefault, icons: { key: absolutePath } }.
// Keys are lowercase: "folder", "file", extensions ("png") and named folders ("folder:downloads").

export const pickIconSet = (sets, id) => sets.find((s) => s.id === id) ?? sets.find((s) => s.isDefault) ?? sets[0] ?? null;

const specificIcon = (icons, entry) => {
  if (entry.isDirectory) return icons[`folder:${entry.name.toLowerCase()}`];
  const extension = entry.extension ?? entry.name.split('.').pop();
  return entry.name.includes('.') && extension ? icons[extension.toLowerCase()] : undefined;
};

const genericIcon = (icons, entry) => (entry.isDirectory ? icons.folder : icons.file);

// Active set's specific icon, then its generic folder/file icon, then the default set's generic icon.
export const resolveIconPath = (entry, activeSet, defaultSet) =>
  (activeSet && (specificIcon(activeSet.icons, entry) ?? genericIcon(activeSet.icons, entry))) ??
  (defaultSet && genericIcon(defaultSet.icons, entry)) ??
  null;
