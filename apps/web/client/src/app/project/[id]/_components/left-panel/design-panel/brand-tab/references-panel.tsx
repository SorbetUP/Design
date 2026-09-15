'use client';

import { getReferenceEntries, saveReferenceEntries, type ReferenceEntry } from '@/utils/reference-library';
import { useEditorEngine } from '@/components/store/editor';
import { Button } from '@onlook/ui/button';
import { Icons } from '@onlook/ui/icons';
import { FileUp, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

type DroppedEntry = {
    isFile: boolean;
    isDirectory: boolean;
    name: string;
    file: (callback: (file: File) => void, errorCallback?: (error: Error) => void) => void;
    createReader: () => { readEntries: (callback: (entries: DroppedEntry[]) => void, errorCallback?: (error: Error) => void) => void };
};

async function collectDroppedFiles(entry: DroppedEntry, path = ''): Promise<File[]> {
    if (entry.isFile) {
        const file = await new Promise<File>((resolve, reject) => entry.file(resolve, reject));
        if (path) Object.defineProperty(file, 'webkitRelativePath', { value: `${path}/${file.name}` });
        return [file];
    }
    if (!entry.isDirectory) return [];
    const reader = entry.createReader();
    const children: DroppedEntry[] = [];
    const readBatch = (): Promise<void> => new Promise((resolve, reject) => reader.readEntries((batch) => {
        if (batch.length === 0) return resolve();
        children.push(...batch);
        void readBatch().then(resolve).catch(reject);
    }, reject));
    await readBatch();
    const nested = await Promise.all(children.map((child) => collectDroppedFiles(child, `${path}${path ? '/' : ''}${entry.name}`)));
    return nested.flat();
}

export function ReferencesPanel({ projectId }: { projectId: string }) {
    const editorEngine = useEditorEngine();
    const [entries, setEntries] = useState<ReferenceEntry[]>([]);
    const [isDragging, setIsDragging] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const load = () => setEntries(getReferenceEntries(projectId));
        load();
        window.addEventListener('reference-library-changed', load);
        return () => window.removeEventListener('reference-library-changed', load);
    }, [projectId]);

    const updateEntry = (id: string, updates: Partial<ReferenceEntry>) => {
        const nextEntries = entries.map((entry) => entry.id === id ? { ...entry, ...updates } : entry);
        setEntries(nextEntries);
        saveReferenceEntries(projectId, nextEntries);
    };

    const addEntries = (incoming: ReferenceEntry[]) => {
        const nextEntries = [...incoming, ...entries].slice(0, 100);
        setEntries(nextEntries);
        saveReferenceEntries(projectId, nextEntries);
    };

    const readDroppedFile = async (file: File): Promise<ReferenceEntry> => {
        const isText = file.type.startsWith('text/') || /\.(tsx?|jsx?|css|scss|json|md|html|vue|svelte)$/i.test(file.name);
        const content = isText ? (await file.text()).slice(0, 20000) : undefined;
        return {
            id: crypto.randomUUID(),
            kind: isText ? 'component' : 'project',
            name: file.name,
            source: `dropped://${file.webkitRelativePath || file.name}`,
            notes: isText ? 'Dropped source file. Reuse this implementation when relevant.' : `Dropped asset (${file.type || 'file'}, ${file.size} bytes).`,
            content,
            mimeType: file.type,
            size: file.size,
            enabled: true,
            createdAt: new Date().toISOString(),
        };
    };

    const addDroppedFiles = async (files: File[]) => {
        const fileEntries = await Promise.all(files.slice(0, 100).map(readDroppedFile));
        if (fileEntries.length) addEntries(fileEntries);
    };

    const handleDrop = async (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        setIsDragging(false);
        const urls = event.dataTransfer.getData('text/uri-list').split('\n').map((value) => value.trim()).filter((value) => /^https?:\/\//i.test(value));
        const droppedFiles = Array.from(event.dataTransfer.files).slice(0, 100);
        const entryItems = Array.from(event.dataTransfer.items).filter((item) => item.kind === 'file');
        const droppedEntries = await Promise.all(entryItems.map(async (item) => {
            const entry = (item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.() as DroppedEntry | null | undefined;
            return entry ? collectDroppedFiles(entry) : [];
        }));
        const filesFromEntries = droppedEntries.flat();
        const filesToRead = filesFromEntries.length ? filesFromEntries.slice(0, 100) : droppedFiles;
        const fileEntries = await Promise.all(filesToRead.map(readDroppedFile));
        const linkEntries: ReferenceEntry[] = urls.map((url) => ({
            id: crypto.randomUUID(),
            kind: 'project',
            name: url.replace(/^https?:\/\//, '').split('/')[0] || 'Linked reference',
            source: url,
            notes: 'Dropped link. Inspect and reuse this reference when relevant.',
            enabled: true,
            createdAt: new Date().toISOString(),
        }));
        if (fileEntries.length || linkEntries.length) addEntries([...fileEntries, ...linkEntries]);
    };

    const handleFileSelection = async (event: React.ChangeEvent<HTMLInputElement>) => {
        await addDroppedFiles(Array.from(event.target.files ?? []));
        event.target.value = '';
    };

    const handleBack = () => {
        editorEngine.state.brandTab = null;
    };

    const projects = useMemo(() => entries.filter((entry) => entry.kind === 'project'), [entries]);
    const components = useMemo(() => entries.filter((entry) => entry.kind === 'component'), [entries]);

    return (
        <div className="flex h-full flex-col text-xs text-active">
            <div className="flex items-center gap-2 border-b border-border px-3 py-2">
                <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 rounded-md hover:bg-background-secondary"
                    aria-label="Back to Brand"
                    onClick={handleBack}
                >
                    <Icons.ArrowLeft className="size-4" />
                </Button>
                <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-medium text-foreground">Reference library</h2>
                    <p className="truncate text-[11px] text-muted-foreground">Drop reusable projects and components.</p>
                </div>
            </div>

            <div className="border-b border-border px-4 py-4">
                <div
                    className={`cursor-pointer rounded-xl border border-dashed px-3 py-6 text-center transition-colors ${isDragging ? 'border-teal-400 bg-teal-400/10' : 'border-border hover:border-foreground/40'}`}
                    onClick={() => fileInputRef.current?.click()}
                    onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }}
                    onDragOver={(event) => event.preventDefault()}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(event) => void handleDrop(event)}
                >
                    <FileUp className="mx-auto mb-2 size-5 text-muted-foreground" />
                    <p className="text-xs font-medium text-foreground">Drop interfaces, folders, images, components or links</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">Drop anything here. Files are added automatically to the reference library.</p>
                    <input ref={fileInputRef} type="file" multiple className="hidden" onChange={(event) => void handleFileSelection(event)} />
                </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
                <ReferenceGroup title="Projects" entries={projects} onToggle={(entry) => updateEntry(entry.id, { enabled: !entry.enabled })} onRemove={(entry) => setEntriesAndSave(projectId, entries.filter((candidate) => candidate.id !== entry.id), setEntries)} />
                <ReferenceGroup title="Components" entries={components} onToggle={(entry) => updateEntry(entry.id, { enabled: !entry.enabled })} onRemove={(entry) => setEntriesAndSave(projectId, entries.filter((candidate) => candidate.id !== entry.id), setEntries)} />
            </div>
        </div>
    );
}

function setEntriesAndSave(projectId: string, entries: ReferenceEntry[], setEntries: (entries: ReferenceEntry[]) => void) {
    setEntries(entries);
    saveReferenceEntries(projectId, entries);
}

function ReferenceGroup({ title, entries, onToggle, onRemove }: { title: string; entries: ReferenceEntry[]; onToggle: (entry: ReferenceEntry) => void; onRemove: (entry: ReferenceEntry) => void }) {
    if (entries.length === 0) return null;
    return <section className="space-y-2"><p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{title}</p>{entries.map((entry) => <div key={entry.id} className={`rounded-lg border p-2.5 ${entry.enabled ? 'border-border bg-background-secondary/50' : 'border-border/50 opacity-50'}`}><div className="flex items-start gap-2"><button type="button" aria-label={`Use ${entry.name}`} className={`mt-0.5 size-3.5 rounded-full border ${entry.enabled ? 'border-teal-400 bg-teal-400' : 'border-muted-foreground'}`} onClick={() => onToggle(entry)} /><div className="min-w-0 flex-1"><p className="truncate text-xs font-medium text-foreground">{entry.name}</p>{entry.source && <p className="truncate text-[10px] text-muted-foreground">{entry.source}</p>}{entry.notes && <p className="mt-1 line-clamp-2 text-[10px] text-muted-foreground">{entry.notes}</p>}</div><button type="button" aria-label={`Remove ${entry.name}`} className="text-muted-foreground hover:text-red-300" onClick={() => onRemove(entry)}><Trash2 className="size-3.5" /></button></div></div>)}</section>;
}
