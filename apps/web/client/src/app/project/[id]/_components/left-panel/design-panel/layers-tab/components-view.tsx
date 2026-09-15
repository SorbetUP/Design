import { useEditorEngine } from '@/components/store/editor';
import { ChatType } from '@onlook/models';
import type { DomElement, LayerNode } from '@onlook/models/element';
import { Icons } from '@onlook/ui/icons';
import { cn } from '@onlook/ui/utils';
import { observer } from 'mobx-react-lite';
import { useCallback, useEffect, useMemo, useState } from 'react';

type ComponentGroup = {
    key: string;
    node: LayerNode;
    children: ComponentGroup[];
    elementCount: number;
};

type ComponentTreeProps = {
    groups: ComponentGroup[];
};

type SourceComponent = {
    key: string;
    name: string;
    path: string;
    children: string[];
    usageCount: number;
};

function getNodeChildren(editorEngine: ReturnType<typeof useEditorEngine>, node: LayerNode) {
    return (node.children ?? [])
        .map((childId) => editorEngine.ast.mappings.getLayerNode(node.frameId, childId))
        .filter((child): child is LayerNode => Boolean(child));
}

function countDescendants(editorEngine: ReturnType<typeof useEditorEngine>, node: LayerNode): number {
    return getNodeChildren(editorEngine, node).reduce(
        (count, child) => count + 1 + countDescendants(editorEngine, child),
        0,
    );
}

function collectComponentGroups(
    editorEngine: ReturnType<typeof useEditorEngine>,
    roots: LayerNode[],
): ComponentGroup[] {
    const topLevel: ComponentGroup[] = [];
    const groups = new Map<string, ComponentGroup>();

    const visit = (node: LayerNode, parentGroup?: ComponentGroup) => {
        let currentGroup = parentGroup;
        if (node.instanceId) {
            const key = `${node.frameId}:${node.instanceId}`;
            currentGroup = groups.get(key);
            if (!currentGroup) {
                currentGroup = {
                    key,
                    node,
                    children: [],
                    elementCount: countDescendants(editorEngine, node),
                };
                groups.set(key, currentGroup);
                if (parentGroup) {
                    parentGroup.children.push(currentGroup);
                } else {
                    topLevel.push(currentGroup);
                }
            }
        }

        getNodeChildren(editorEngine, node).forEach((child) => visit(child, currentGroup));
    };

    roots.forEach((root) => visit(root));

    return topLevel;
}

function getNodeLabel(node: LayerNode) {
    return node.component || node.tagName.toLowerCase();
}

function getElementLabel(node: LayerNode) {
    const tagName = node.tagName.toLowerCase();
    const text = node.textContent.trim();
    if (text) return `${tagName} · ${text}`;
    return tagName;
}

function getAllElementChildren(
    editorEngine: ReturnType<typeof useEditorEngine>,
    node: LayerNode,
): LayerNode[] {
    return getNodeChildren(editorEngine, node).filter((child) => !child.instanceId);
}

const ElementRow = observer(
    ({
        node,
        depth,
        onSelect,
    }: {
        node: LayerNode;
        depth: number;
        onSelect: (node: LayerNode) => void;
    }) => {
        const editorEngine = useEditorEngine();
        const [isOpen, setIsOpen] = useState(false);
        const children = getAllElementChildren(editorEngine, node);
        const isSelected = editorEngine.elements.selected.some((element) => element.domId === node.domId);

        return (
            <>
                <button
                    type="button"
                    className={cn(
                        'group flex h-6 w-full items-center gap-1 rounded-md pr-2 text-left text-[11px] transition-colors',
                        isSelected
                            ? 'bg-[#FA003C]/15 text-foreground'
                            : 'text-muted-foreground hover:bg-background-secondary hover:text-foreground',
                    )}
                    style={{ paddingLeft: `${depth * 12 + 8}px` }}
                    onClick={() => onSelect(node)}
                >
                    <span className="flex size-3.5 shrink-0 items-center justify-center">
                        {children.length > 0 && (
                            <span
                                role="button"
                                aria-label={isOpen ? `Collapse ${getElementLabel(node)}` : `Expand ${getElementLabel(node)}`}
                                onClick={(event) => {
                                    event.stopPropagation();
                                    setIsOpen((open) => !open);
                                }}
                            >
                                {isOpen ? <Icons.ChevronDown className="size-3" /> : <Icons.ChevronRight className="size-3" />}
                            </span>
                        )}
                    </span>
                    <span className="truncate">{getElementLabel(node)}</span>
                </button>
                {isOpen && children.map((child) => (
                    <ElementRow key={child.domId} node={child} depth={depth + 1} onSelect={onSelect} />
                ))}
            </>
        );
    },
);

const ComponentRow = observer(
    ({
        group,
        depth,
        onSelect,
    }: {
        group: ComponentGroup;
        depth: number;
        onSelect: (node: LayerNode) => void;
    }) => {
        const editorEngine = useEditorEngine();
        const [isOpen, setIsOpen] = useState(depth === 0);
        const isSelected = editorEngine.elements.selected.some((element) => element.domId === group.node.domId);
        const elements = getAllElementChildren(editorEngine, group.node);
        const hasContent = group.children.length > 0 || elements.length > 0;

        return (
            <div>
                <button
                    type="button"
                    className={cn(
                        'group flex min-h-8 w-full items-center gap-1.5 rounded-lg pr-2 text-left transition-colors',
                        isSelected
                            ? 'bg-teal-500/20 text-teal-200'
                            : 'text-foreground hover:bg-background-secondary',
                    )}
                    style={{ paddingLeft: `${depth * 12 + 4}px` }}
                    onClick={() => onSelect(group.node)}
                >
                    <span className="flex size-4 shrink-0 items-center justify-center">
                        {hasContent && (
                            <span
                                role="button"
                                aria-label={isOpen ? `Collapse ${getNodeLabel(group.node)}` : `Expand ${getNodeLabel(group.node)}`}
                                onClick={(event) => {
                                    event.stopPropagation();
                                    setIsOpen((open) => !open);
                                }}
                            >
                                {isOpen ? <Icons.ChevronDown className="size-3" /> : <Icons.ChevronRight className="size-3" />}
                            </span>
                        )}
                    </span>
                    <Icons.Component className="size-3.5 shrink-0 text-teal-400" />
                    <span className="min-w-0 flex-1 truncate text-xs font-medium">{getNodeLabel(group.node)}</span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">{group.elementCount}</span>
                </button>
                {isOpen && (
                    <div className="space-y-0.5 py-0.5">
                        {group.children.map((child) => (
                            <ComponentRow key={child.key} group={child} depth={depth + 1} onSelect={onSelect} />
                        ))}
                        {elements.map((element) => (
                            <ElementRow key={element.domId} node={element} depth={depth + 1} onSelect={onSelect} />
                        ))}
                    </div>
                )}
            </div>
        );
    },
);

const SourceComponentRow = ({
    component,
    depth = 0,
}: {
    component: SourceComponent;
    depth?: number;
}) => {
    const [isOpen, setIsOpen] = useState(depth === 0);
    const hasChildren = component.children.length > 0;

    return (
        <div>
            <button
                type="button"
                className="flex min-h-8 w-full items-center gap-1.5 rounded-lg pr-2 text-left text-foreground transition-colors hover:bg-background-secondary"
                style={{ paddingLeft: `${depth * 12 + 4}px` }}
                onClick={() => hasChildren && setIsOpen((open) => !open)}
            >
                <span className="flex size-4 shrink-0 items-center justify-center">
                    {hasChildren && (
                        isOpen ? <Icons.ChevronDown className="size-3" /> : <Icons.ChevronRight className="size-3" />
                    )}
                </span>
                <Icons.Component className="size-3.5 shrink-0 text-teal-400" />
                <span className="min-w-0 flex-1 truncate text-xs font-medium">{component.name}</span>
                <span className="shrink-0 text-[10px] text-muted-foreground">{component.usageCount} uses</span>
            </button>
            {isOpen && hasChildren && (
                <div className="space-y-0.5 py-0.5">
                    {component.children.map((child) => (
                        <div
                            key={`${component.key}:${child}`}
                            className="flex h-6 items-center gap-1.5 text-[11px] text-muted-foreground"
                            style={{ paddingLeft: `${(depth + 1) * 12 + 24}px` }}
                        >
                            <Icons.Component className="size-3 text-teal-400/70" />
                            <span className="truncate">{child}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

function findSourceComponents(
    files: Array<{ path: string; type: 'file' | 'directory' }>,
    contents: Map<string, string>,
): SourceComponent[] {
    const declarations = new Map<string, { path: string; content: string }>();
    const declarationPattern = /(?:export\s+)?(?:function|class)\s+([A-Z][A-Za-z0-9_]*)|(?:export\s+)?const\s+([A-Z][A-Za-z0-9_]*)\s*=/g;

    files
        .filter(({ path, type }) => type === 'file' && /\.(?:jsx?|tsx?)$/i.test(path))
        .forEach(({ path }) => {
            const content = contents.get(path);
            if (!content) return;
            let match: RegExpExecArray | null;
            while ((match = declarationPattern.exec(content))) {
                const name = match[1] || match[2];
                if (name) declarations.set(name, { path, content });
            }
        });

    const allText = Array.from(contents.values()).join('\n');
    const components = Array.from(declarations.entries())
        .filter(([name, { path }]) => /(?:^|\/)components(?:\/|$)/i.test(path) || /component/i.test(path))
        .map(([name, { path, content }]) => {
            const children = Array.from(declarations.keys()).filter(
                (child) => child !== name && new RegExp(`<${child}(?:\\s|/|>)`).test(content),
            );
            const usageCount = Math.max(0, allText.match(new RegExp(`<${name}(?:\\s|/|>)`, 'g'))?.length ?? 0);
            return {
                key: `${path}:${name}`,
                name,
                path,
                children,
                usageCount,
            };
        });

    const nestedNames = new Set(components.flatMap((component) => component.children));
    return components.filter((component) => !nestedNames.has(component.name));
}

export const ComponentsView = observer(({ groups }: ComponentTreeProps) => {
    const editorEngine = useEditorEngine();
    const [isOrganizing, setIsOrganizing] = useState(false);
    const [organizeError, setOrganizeError] = useState<string | null>(null);
    const [sourceComponents, setSourceComponents] = useState<SourceComponent[]>([]);
    const isWorking = isOrganizing || editorEngine.chat.isStreaming;

    const scanSourceComponents = useCallback(async () => {
        try {
            const files = await editorEngine.activeSandbox.listAllFiles();
            const sourceFiles = files.filter(
                ({ path, type }) => type === 'file' && /\.(?:jsx?|tsx?)$/i.test(path),
            );
            const contents = new Map<string, string>();
            await Promise.all(
                sourceFiles.map(async ({ path }) => {
                    const content = await editorEngine.activeSandbox.readFile(path);
                    if (typeof content === 'string') contents.set(path, content);
                }),
            );
            setSourceComponents(findSourceComponents(sourceFiles, contents));
        } catch {
            setSourceComponents([]);
        }
    }, [editorEngine]);

    useEffect(() => {
        void scanSourceComponents();
    }, [scanSourceComponents, editorEngine.chat.isStreaming]);

    const organizeWithAi = useCallback(async () => {
        setIsOrganizing(true);
        setOrganizeError(null);
        try {
            await editorEngine.chat.sendMessage(
                'Organize this project around real reusable components. Inspect the existing code and layer structure first. Model each major visual region as one root component: the entire vertical sidebar should be a Sidebar component owning its workspace header, search, navigation, channels, direct messages, and profile/footer area; the chat surface should likewise have a root component owning its header, message list, and composer. Keep meaningful nested components such as SidebarHeader, ChannelList, DirectMessages, and UserMenu under the root. Identify repeated UI patterns such as chat bars, user messages, cards, and controls. Extract shared source components instead of creating visual-only categories. Use props or a variant API for intentional variations so a change to the shared source updates every instance. Preserve the current visual result, connect every repeated instance to the shared component, and verify the result with a typecheck.',
                ChatType.EDIT,
            );
        } catch {
            setOrganizeError('The chat is not ready yet. Open a conversation and try again.');
        } finally {
            setIsOrganizing(false);
        }
    }, [editorEngine]);

    const handleSelect = useCallback(
        async (node: LayerNode) => {
            const frameData = editorEngine.frames.get(node.frameId);
            if (!frameData?.view) return;
            const element: DomElement = await frameData.view.getElementByDomId(node.domId, true);
            if (element) editorEngine.elements.click([element]);
        },
        [editorEngine],
    );

    return (
        <div className="h-full overflow-auto pr-1">
                <div className="mb-3 flex items-start justify-between gap-2 rounded-lg border border-teal-400/15 bg-teal-400/5 p-2.5">
                <div className="min-w-0">
                    <p className="text-[11px] font-medium text-foreground">Model-defined components</p>
                    <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">Shared source, nested parts, and variants stay linked across every instance.</p>
                </div>
                <button
                    type="button"
                    className="shrink-0 rounded-md bg-teal-500/15 px-2 py-1 text-[10px] font-medium text-teal-200 transition-colors hover:bg-teal-500/25 disabled:cursor-wait disabled:opacity-50"
                    disabled={isWorking}
                    onClick={() => void organizeWithAi()}
                >
                    {isWorking ? 'Organizing…' : 'Organize with AI'}
                </button>
            </div>
            {isWorking && <p className="mb-3 text-[10px] text-teal-200">AI is inspecting the project and extracting shared components. This can take a moment.</p>}
            {organizeError && <p className="mb-3 text-[10px] text-red-300">{organizeError}</p>}
            {groups.length > 0 || sourceComponents.length > 0 ? (
                <div className="space-y-3">
                    {groups.length > 0 && (
                        <div className="space-y-1">
                            <p className="px-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Live instances</p>
                            {groups.map((group) => (
                                <ComponentRow key={group.key} group={group} depth={0} onSelect={handleSelect} />
                            ))}
                        </div>
                    )}
                    {sourceComponents.length > 0 && (
                        <div className="space-y-1">
                            <p className="px-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Shared source</p>
                            {sourceComponents.map((component) => (
                                <SourceComponentRow key={component.key} component={component} />
                            ))}
                        </div>
                    )}
                </div>
            ) : (
                <div className="flex h-[calc(100%-76px)] min-h-40 flex-col items-center justify-center px-4 text-center text-muted-foreground">
                    <Icons.Component className="mb-3 size-5 text-teal-400/70" />
                    <p className="text-xs font-medium text-foreground">No model-defined components yet</p>
                    <p className="mt-1 text-[11px] leading-relaxed">Ask the model to extract reusable components from this project. The groups will appear here once the shared code is used by the preview.</p>
                </div>
            )}
        </div>
    );
});

export function useComponentGroups(roots: LayerNode[]) {
    const editorEngine = useEditorEngine();
    return useMemo(
        () => collectComponentGroups(editorEngine, roots),
        [editorEngine, roots, editorEngine.ast.mappings.frameIdToLayerMetadata],
    );
}
