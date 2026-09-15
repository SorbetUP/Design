'use client';

import { getStoredOpenCodexBaseUrl } from '@/utils/opencodex-settings';
import type { ChatModelPreferences, OpenCodexModelInfo } from '@onlook/models';
import { OPENROUTER_MODELS, ReasoningEffort } from '@onlook/models';
import { Popover, PopoverAnchor, PopoverContent } from '@onlook/ui/popover';
import { Slider } from '@onlook/ui/slider';
import { ArrowLeft, Check, ChevronDown, ChevronRight, RotateCcw, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';

const STORAGE_KEY = 'onlook.chat.preferences';

export const CHAT_MODEL_OPTIONS: OpenCodexModelInfo[] = [
    { id: OPENROUTER_MODELS.OPENCODEX_GPT_5_6_LUNA, label: 'GPT-5.6 Luna', supportsReasoning: true, reasoningEfforts: Object.values(ReasoningEffort) },
    { id: OPENROUTER_MODELS.OPENCODEX_GPT_5_6_SOL, label: 'GPT-5.6 Sol', supportsReasoning: true, reasoningEfforts: Object.values(ReasoningEffort) },
    { id: OPENROUTER_MODELS.OPENCODEX_GPT_5_6_TERRA, label: 'GPT-5.6 Terra', supportsReasoning: true, reasoningEfforts: Object.values(ReasoningEffort) },
    { id: OPENROUTER_MODELS.OPENCODEX_GPT_5_5, label: 'GPT-5.5', supportsReasoning: true, reasoningEfforts: Object.values(ReasoningEffort) },
    { id: OPENROUTER_MODELS.OPENCODEX_GPT_5_4_MINI, label: 'GPT-5.4 Mini', supportsReasoning: true, reasoningEfforts: Object.values(ReasoningEffort) },
];

export const REASONING_OPTIONS = [
    { value: ReasoningEffort.NONE, label: 'No reflection' },
    { value: ReasoningEffort.LOW, label: 'Low reflection' },
    { value: ReasoningEffort.MEDIUM, label: 'Medium reflection' },
    { value: ReasoningEffort.HIGH, label: 'High reflection' },
    { value: ReasoningEffort.XHIGH, label: 'Xhigh reflection' },
    { value: ReasoningEffort.MAX, label: 'Max reflection' },
    { value: ReasoningEffort.ULTRA, label: 'Ultra reflection' },
] as const;

export const DEFAULT_CHAT_PREFERENCES: ChatModelPreferences = {
    model: OPENROUTER_MODELS.OPENCODEX_GPT_5_6_LUNA,
    reasoningEffort: ReasoningEffort.MEDIUM,
    opencodexBaseUrl: getStoredOpenCodexBaseUrl(),
};

function isChatModel(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0 && value.length <= 240;
}

function isReasoningEffort(value: unknown): value is ReasoningEffort {
    return typeof value === 'string' && Object.values(ReasoningEffort).includes(value as ReasoningEffort);
}

function formatProviderModel(id: string): string {
    return id.includes('/') ? id : `opencodex/${id}`;
}

export function useChatPreferences() {
    const [preferences, setPreferences] = useState<ChatModelPreferences>(DEFAULT_CHAT_PREFERENCES);
    const [isHydrated, setIsHydrated] = useState(false);

    useEffect(() => {
        try {
            const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<ChatModelPreferences> | null;
            if (stored && isChatModel(stored.model) && isReasoningEffort(stored.reasoningEffort)) {
                setPreferences({ model: stored.model, reasoningEffort: stored.reasoningEffort, opencodexBaseUrl: stored.opencodexBaseUrl ?? getStoredOpenCodexBaseUrl() });
            } else {
                setPreferences((current) => ({ ...current, opencodexBaseUrl: getStoredOpenCodexBaseUrl() }));
            }
        } catch {
            // Ignore malformed local preferences and use the safe defaults.
        } finally {
            setIsHydrated(true);
        }
    }, []);

    useEffect(() => {
        if (isHydrated) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    }, [isHydrated, preferences]);

    useEffect(() => {
        const syncBaseUrl = () => setPreferences((current) => ({ ...current, opencodexBaseUrl: getStoredOpenCodexBaseUrl() }));
        window.addEventListener('opencodex-settings-changed', syncBaseUrl);
        return () => window.removeEventListener('opencodex-settings-changed', syncBaseUrl);
    }, []);

    return {
        preferences,
        setModel: (model: string) => setPreferences((current) => ({ ...current, model })),
        setReasoningEffort: (reasoningEffort: ReasoningEffort) => setPreferences((current) => ({ ...current, reasoningEffort })),
    };
}

interface ChatPreferencesControlsProps {
    preferences: ChatModelPreferences;
    onModelChange: (model: string) => void;
    onReasoningChange: (reasoningEffort: ReasoningEffort) => void;
}

export function ChatPreferencesControls({ preferences, onModelChange, onReasoningChange }: ChatPreferencesControlsProps) {
    const [open, setOpen] = useState(false);
    const [panel, setPanel] = useState<'settings' | 'models'>('settings');
    const [modelOptions, setModelOptions] = useState<OpenCodexModelInfo[]>(CHAT_MODEL_OPTIONS);
    const [modelsStatus, setModelsStatus] = useState<'loading' | 'ready' | 'offline'>('loading');
    const selectedModel = modelOptions.find((option) => option.id === preferences.model);
    const reasoningIndex = Math.max(0, REASONING_OPTIONS.findIndex((option) => option.value === preferences.reasoningEffort));
    const selectedReasoning = REASONING_OPTIONS[reasoningIndex] ?? REASONING_OPTIONS[0];
    const shortReasoningLabel = selectedReasoning.label.replace(' reflection', '');

    useEffect(() => {
        let cancelled = false;
        const loadModels = async () => {
            setModelsStatus('loading');
            try {
                const baseUrl = preferences.opencodexBaseUrl ?? getStoredOpenCodexBaseUrl();
                const response = await fetch(`/api/opencodex/models?baseUrl=${encodeURIComponent(baseUrl)}`, { cache: 'no-store' });
                if (!response.ok) throw new Error('OpenCodex unavailable');
                const payload = await response.json() as { models?: OpenCodexModelInfo[] };
                if (!cancelled && payload.models?.length) {
                    setModelOptions(payload.models);
                    setModelsStatus('ready');
                } else if (!cancelled) setModelsStatus('offline');
            } catch {
                if (!cancelled) { setModelOptions(CHAT_MODEL_OPTIONS); setModelsStatus('offline'); }
            }
        };
        void loadModels();
        return () => { cancelled = true; };
    }, [preferences.opencodexBaseUrl]);

    useEffect(() => {
        const reload = () => { setModelOptions(CHAT_MODEL_OPTIONS); setModelsStatus('loading'); };
        window.addEventListener('opencodex-settings-changed', reload);
        return () => window.removeEventListener('opencodex-settings-changed', reload);
    }, []);

    const openSettings = () => { setPanel('settings'); setOpen(true); };
    const openModels = () => { setPanel('models'); setOpen(true); };
    const selectModel = (model: string) => { onModelChange(model); setPanel('settings'); };

    return (
        <Popover open={open} onOpenChange={(nextOpen) => { setOpen(nextOpen); if (!nextOpen) setPanel('settings'); }}>
            <PopoverAnchor asChild>
                <div className="flex h-7 items-center overflow-hidden rounded-full border border-transparent bg-background-secondary/60 text-[11px] text-foreground-secondary transition-colors hover:bg-background-secondary focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/50">
                    <button type="button" aria-label="AI model and reflection settings" className="max-w-[122px] truncate px-2 text-left text-foreground-primary outline-none" onClick={openSettings}>{selectedModel?.label ?? preferences.model}</button>
                    <button type="button" aria-label="Open model selector" className="flex h-full items-center gap-0.5 pr-1.5 text-foreground-tertiary outline-none hover:text-foreground-primary" onClick={openModels}>{shortReasoningLabel}<ChevronDown className="size-3.5 opacity-70" /></button>
                </div>
            </PopoverAnchor>
            <PopoverContent side="top" align="end" sideOffset={8} className="w-[288px] rounded-2xl border border-border/70 bg-background-secondary/95 p-2.5 shadow-2xl backdrop-blur-xl">
                {panel === 'models' ? (
                    <div className="space-y-1.5">
                        <div className="flex items-center gap-2 px-1 pb-1"><button type="button" aria-label="Back to AI preferences" className="rounded-full p-1 text-foreground-tertiary hover:bg-background-tertiary hover:text-foreground-primary" onClick={() => setPanel('settings')}><ArrowLeft className="size-4" /></button><span className="text-sm font-medium text-foreground-primary">Select model</span><span className="ml-auto text-[10px] text-foreground-tertiary">{modelsStatus === 'ready' ? `${modelOptions.length} available` : 'offline fallback'}</span></div>
                        <button type="button" className="flex w-full items-start justify-between rounded-xl px-3 py-2 text-left hover:bg-background-tertiary" onClick={() => selectModel(DEFAULT_CHAT_PREFERENCES.model)}><span><span className="block text-sm text-foreground-primary">Default</span><span className="block text-xs text-foreground-tertiary">Recommended set of models</span></span>{preferences.model === DEFAULT_CHAT_PREFERENCES.model && <Check className="mt-0.5 size-4" />}</button>
                        <div className="max-h-56 overflow-y-auto pr-1">{modelOptions.map((option) => <button key={option.id} type="button" className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-left text-sm text-foreground-primary hover:bg-background-tertiary" onClick={() => selectModel(option.id)}><span className="min-w-0"><span className="block truncate" title={formatProviderModel(option.id)}>{option.label}</span><span className="block truncate text-[10px] text-foreground-tertiary" title={formatProviderModel(option.id)}>{formatProviderModel(option.id)}</span></span>{preferences.model === option.id && <Check className="size-4 shrink-0" />}</button>)}</div>
                    </div>
                ) : (
                    <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3 px-1"><button type="button" className="min-w-0 text-left" onClick={openModels}><span className="flex items-center gap-1 text-base font-medium text-blue-400">{shortReasoningLabel}<ChevronRight className="size-4" /></span><span className="block truncate text-sm text-foreground-secondary">{selectedModel?.label ?? preferences.model}</span><span className="block max-w-[230px] truncate text-[10px] text-foreground-tertiary">{formatProviderModel(selectedModel?.id ?? preferences.model)}</span></button><button type="button" aria-label="Reset AI preferences" className="rounded-full p-1.5 text-foreground-tertiary transition-colors hover:bg-background-tertiary hover:text-foreground-primary" onClick={() => { onModelChange(DEFAULT_CHAT_PREFERENCES.model); onReasoningChange(DEFAULT_CHAT_PREFERENCES.reasoningEffort); }}><RotateCcw className="size-4" /></button></div>
                        <div className="rounded-xl bg-background-tertiary/55 px-3 py-2.5"><div className="mb-2 flex items-center gap-2 text-xs text-foreground-tertiary"><Zap className="size-3.5" />Reflection effort</div><Slider aria-label="Reflection level" min={0} max={REASONING_OPTIONS.length - 1} step={1} value={[reasoningIndex]} onValueChange={([value]) => { const option = REASONING_OPTIONS[value ?? reasoningIndex]; if (option) onReasoningChange(option.value); }} className="[&_[data-slot=slider-thumb]]:size-5 [&_[data-slot=slider-thumb]]:border-0 [&_[data-slot=slider-thumb]]:bg-foreground-primary [&_[data-slot=slider-range]]:bg-blue-500 [&_[data-slot=slider-track]]:h-2" /><div className="mt-1.5 flex justify-between text-[10px] text-foreground-tertiary"><span>No reflection</span><span>Ultra</span></div></div>
                    </div>
                )}
            </PopoverContent>
        </Popover>
    );
}
