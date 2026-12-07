const storageKey = 'timetoshop.household';

export function readHouseholdSelection(): string {
  try {
    return localStorage.getItem(storageKey) ?? '';
  } catch {
    return '';
  }
}

export function saveHouseholdSelection(name: string): string {
  const normalizedDisplayName = name.trim().replace(/\s+/g, ' ');
  try {
    localStorage.setItem(storageKey, normalizedDisplayName);
  } catch {
    // The current session still uses the selection if storage is unavailable.
  }
  return normalizedDisplayName;
}
