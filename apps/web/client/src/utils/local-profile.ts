export type LocalProfile = {
    displayName: string;
    avatarUrl: string | null;
};

const STORAGE_KEY = 'onlook.local.profile';

export function getLocalProfile(): LocalProfile {
    if (typeof window === 'undefined') return { displayName: 'Local workspace', avatarUrl: null };
    try {
        const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<LocalProfile> | null;
        return {
            displayName: typeof stored?.displayName === 'string' && stored.displayName.trim() ? stored.displayName : 'Local workspace',
            avatarUrl: typeof stored?.avatarUrl === 'string' ? stored.avatarUrl : null,
        };
    } catch {
        return { displayName: 'Local workspace', avatarUrl: null };
    }
}

export function saveLocalProfile(profile: LocalProfile): LocalProfile {
    const next = { displayName: profile.displayName.trim() || 'Local workspace', avatarUrl: profile.avatarUrl || null };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('local-profile-changed'));
    return next;
}

export function getProfileInitials(name: string): string {
    const words = name.trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}`.toUpperCase();
    return (words[0] ?? 'LW').slice(0, 2).toUpperCase();
}
