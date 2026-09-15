export const OPENCODEX_BASE_URL_STORAGE_KEY = 'onlook.opencodex.baseUrl';
export const DEFAULT_OPENCODEX_BASE_URL = 'http://127.0.0.1:10100/v1';

export function normalizeOpenCodexBaseUrl(value: string | undefined | null): string {
    const raw = value?.trim();
    if (!raw) {
        return DEFAULT_OPENCODEX_BASE_URL;
    }

    const withProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`;
    const url = new URL(withProtocol);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
        throw new Error('Use an HTTP or HTTPS OpenCodex URL without credentials.');
    }

    let pathname = url.pathname.replace(/\/+$/, '');
    if (!pathname || pathname === '/') {
        pathname = '/v1';
    }
    url.pathname = pathname;
    url.search = '';
    url.hash = '';
    return url.toString().replace(/\/$/, '');
}

export function getStoredOpenCodexBaseUrl(): string {
    if (typeof window === 'undefined') {
        return DEFAULT_OPENCODEX_BASE_URL;
    }
    try {
        return normalizeOpenCodexBaseUrl(window.localStorage.getItem(OPENCODEX_BASE_URL_STORAGE_KEY));
    } catch {
        return DEFAULT_OPENCODEX_BASE_URL;
    }
}

export function saveOpenCodexBaseUrl(value: string): string {
    const normalized = normalizeOpenCodexBaseUrl(value);
    window.localStorage.setItem(OPENCODEX_BASE_URL_STORAGE_KEY, normalized);
    window.dispatchEvent(new CustomEvent('opencodex-settings-changed', { detail: normalized }));
    return normalized;
}
