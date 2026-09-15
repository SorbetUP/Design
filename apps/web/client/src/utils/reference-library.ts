export type ReferenceKind = 'project' | 'component';

export type ReferenceEntry = {
    id: string;
    kind: ReferenceKind;
    name: string;
    source: string;
    notes: string;
    content?: string;
    mimeType?: string;
    size?: number;
    enabled: boolean;
    createdAt: string;
};

const STORAGE_PREFIX = 'onlook.reference-library:';

function storageKey(projectId: string): string {
    return `${STORAGE_PREFIX}${projectId}`;
}

export function getReferenceEntries(projectId: string): ReferenceEntry[] {
    if (typeof window === 'undefined') return [];
    try {
        const entries = JSON.parse(window.localStorage.getItem(storageKey(projectId)) ?? '[]') as ReferenceEntry[];
        return Array.isArray(entries) ? entries : [];
    } catch {
        return [];
    }
}

export function saveReferenceEntries(projectId: string, entries: ReferenceEntry[]): void {
    window.localStorage.setItem(storageKey(projectId), JSON.stringify(entries));
    window.dispatchEvent(new CustomEvent('reference-library-changed', { detail: projectId }));
}

export function getReferenceContext(projectId: string): string {
    const entries = getReferenceEntries(projectId).filter((entry) => entry.enabled);
    if (entries.length === 0) return '';

    return entries
        .map((entry) => [
            `[${entry.kind === 'project' ? 'Project reference' : 'Component reference'}] ${entry.name}`,
            entry.source ? `Source: ${entry.source}` : '',
            entry.notes ? `Notes: ${entry.notes}` : '',
            entry.content ? `Content:\n${entry.content}` : '',
        ].filter(Boolean).join('\n'))
        .join('\n\n')
        .slice(0, 50000);
}
