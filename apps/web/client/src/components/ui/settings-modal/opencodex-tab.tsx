'use client';

import { DEFAULT_OPENCODEX_BASE_URL, getStoredOpenCodexBaseUrl, saveOpenCodexBaseUrl } from '@/utils/opencodex-settings';
import { Button } from '@onlook/ui/button';
import { Input } from '@onlook/ui/input';
import { useEffect, useState } from 'react';

export function OpenCodexTab() {
    const [baseUrl, setBaseUrl] = useState(DEFAULT_OPENCODEX_BASE_URL);
    const [status, setStatus] = useState<'idle' | 'saved' | 'testing' | 'connected' | 'error'>('idle');
    const [modelCount, setModelCount] = useState<number | null>(null);

    useEffect(() => setBaseUrl(getStoredOpenCodexBaseUrl()), []);

    const save = () => {
        try {
            setBaseUrl(saveOpenCodexBaseUrl(baseUrl));
            setStatus('saved');
        } catch {
            setStatus('error');
        }
    };

    const testConnection = async () => {
        setStatus('testing');
        try {
            const savedUrl = saveOpenCodexBaseUrl(baseUrl);
            setBaseUrl(savedUrl);
            const response = await fetch(`/api/opencodex/models?baseUrl=${encodeURIComponent(savedUrl)}`, { cache: 'no-store' });
            const payload = await response.json() as { models?: Array<unknown> };
            if (!response.ok || !payload.models) throw new Error('OpenCodex unavailable');
            setModelCount(payload.models.length);
            setStatus('connected');
        } catch {
            setModelCount(null);
            setStatus('error');
        }
    };

    return (
        <div className="flex max-w-2xl flex-col gap-6 p-6">
            <div>
                <h2 className="text-title3">OpenCodex</h2>
                <p className="mt-1 text-small text-muted-foreground">Configure the local or network OpenCodex server used by chat.</p>
            </div>
            <div className="space-y-2">
                <label htmlFor="opencodex-base-url" className="text-smallPlus text-foreground-primary">Server URL or IP</label>
                <Input id="opencodex-base-url" value={baseUrl} onChange={(event) => { setBaseUrl(event.target.value); setStatus('idle'); }} placeholder="http://192.168.1.20:10100/v1" spellCheck={false} />
                <p className="text-small text-muted-foreground">Example: http://127.0.0.1:10100/v1. Use HTTPS when connecting outside your trusted local network.</p>
            </div>
            <div className="flex items-center gap-2">
                <Button onClick={save}>Save</Button>
                <Button variant="outline" onClick={testConnection} disabled={status === 'testing'}>{status === 'testing' ? 'Testing…' : 'Test connection'}</Button>
            </div>
            {status === 'saved' && <p className="text-small text-muted-foreground">Saved locally. The model selector will refresh automatically.</p>}
            {status === 'connected' && <p className="text-small text-emerald-400">Connected. {modelCount ?? 0} models available.</p>}
            {status === 'error' && <p className="text-small text-destructive">Unable to reach OpenCodex. Check the URL, server status, and network permissions.</p>}
        </div>
    );
}
