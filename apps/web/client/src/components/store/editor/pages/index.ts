import type { PageMetadata, PageNode } from '@onlook/models/pages';
import { makeAutoObservable } from 'mobx';
import { isLocalAuthBypassEnabled } from '@/utils/local-auth-client';
import type { EditorEngine } from '../engine';
import type { FrameData } from '../frames';
import {
    createPageInSandbox,
    deletePageInSandbox,
    doesRouteExist,
    duplicatePageInSandbox,
    normalizeRoute,
    renamePageInSandbox,
    scanPagesFromSandbox,
    updatePageMetadataInSandbox,
    validateNextJsRoute,
} from './helper';

export class PagesManager {
    private pages: PageNode[] = [];
    private activeRoutesByFrameId: Record<string, string> = {};
    private currentPath = '';
    private groupedRoutes = '';
    private _isScanning = false;

    private localPageStorageKey() {
        return `onlook-local-pages:${this.editorEngine.projectId}`;
    }

    private defaultLocalPages(): PageNode[] {
        return [{
            id: `${this.editorEngine.projectId}:luna`,
            path: '/luna',
            name: 'Luna',
            isActive: true,
            isRoot: true,
        }];
    }

    private loadLocalPages(): PageNode[] {
        if (typeof window === 'undefined') return this.defaultLocalPages();
        try {
            const stored = window.localStorage.getItem(this.localPageStorageKey());
            if (!stored) return this.defaultLocalPages();
            const pages = JSON.parse(stored) as PageNode[];
            return Array.isArray(pages) && pages.length > 0 ? pages : this.defaultLocalPages();
        } catch {
            return this.defaultLocalPages();
        }
    }

    private saveLocalPages(pages: PageNode[]) {
        if (typeof window !== 'undefined') {
            window.localStorage.setItem(this.localPageStorageKey(), JSON.stringify(pages));
        }
    }

    constructor(private editorEngine: EditorEngine) {
        makeAutoObservable(this);
    }

    init() { }

    async scanPages() {
        try {
            if (this._isScanning) {
                return;
            }
            if (isLocalAuthBypassEnabled) {
                this.setPages(this.loadLocalPages());
                return;
            }
            this._isScanning = true;
            const realPages = await scanPagesFromSandbox(this.editorEngine.activeSandbox);
            this.setPages(realPages);
            return;
        } catch (error) {
            console.error('Failed to scan pages from sandbox:', error);
            this.setPages([]);
        } finally {
            this._isScanning = false;
        }
    }


    get isScanning() {
        return this._isScanning;
    }

    get tree() {
        return this.pages;
    }

    get activeRoute(): string | undefined {
        const frame = this.getActiveFrame();
        return frame ? this.activeRoutesByFrameId[frame.frame.id] : undefined;
    }

    private getActiveFrame(): FrameData | undefined {
        if (!this.editorEngine?.frames) {
            return undefined;
        }
        return this.editorEngine.frames.selected[0] ?? this.editorEngine.frames.getAll()[0];
    }

    public isNodeActive(node: PageNode): boolean {
        const frameView = this.getActiveFrame();
        if (!frameView) {
            return false;
        }

        const activePath = this.activeRoute;
        if (!activePath) {
            return false;
        }

        const normalizedNodePath = node.path.replace(/\\/g, '/');
        const normalizedActivePath = activePath.replace(/\\/g, '/');

        const nodeSegments = normalizedNodePath.split('/').filter(Boolean);
        const activeSegments = normalizedActivePath.split('/').filter(Boolean);

        // Handle root path
        if (nodeSegments.length === 0 && activeSegments.length === 0) {
            return true;
        }
        if (nodeSegments.length !== activeSegments.length) {
            return false;
        }

        return nodeSegments.every((nodeSegment, index) => {
            const activeSegment = activeSegments[index];
            if (!activeSegment) {
                return false;
            }
            const isDynamic = nodeSegment.startsWith('[') && nodeSegment.endsWith(']');

            // For dynamic segments, just verify the active segment exists
            if (isDynamic) {
                return activeSegment.length > 0;
            }

            // For static segments, do exact match after cleaning escapes
            return nodeSegment.replace(/\\/g, '') === activeSegment.replace(/\\/g, '');
        });
    }

    public setActivePath(frameId: string, path: string) {
        this.activeRoutesByFrameId[frameId] = path;
        if (frameId === this.getActiveFrame()?.frame.id) {
            this.currentPath = path;
        }
        this.updateActiveStates(this.pages, path);
    }

    private updateActiveStates(nodes: PageNode[], activePath: string) {
        nodes.forEach((node) => {
            node.isActive = this.isNodeActive(node);

            if (node.children?.length) {
                this.updateActiveStates(node.children, activePath);
            }
        });
    }

    private setPages(pages: PageNode[]) {
        this.pages = pages;
        if (this.editorEngine?.frames) {
            // If no pages, clear active states by using empty path
            const pathToUse = pages.length === 0 ? '' : this.currentPath;
            this.updateActiveStates(this.pages, pathToUse);
        }
    }


    public async createPage(baseRoute: string, pageName: string): Promise<void> {
        const { valid, error } = validateNextJsRoute(pageName);
        if (!valid) {
            throw new Error(error);
        }

        const normalizedPath = normalizeRoute(`${baseRoute}/${pageName}`);

        if (doesRouteExist(this.pages, normalizedPath)) {
            throw new Error('This page already exists');
        }

        if (isLocalAuthBypassEnabled) {
            const pages = [...this.loadLocalPages(), {
                id: `${this.editorEngine.projectId}:${normalizedPath}`,
                path: normalizedPath,
                name: pageName,
                isActive: false,
            }];
            this.saveLocalPages(pages);
            this.setPages(pages);
            return;
        }

        try {
            await createPageInSandbox(this.editorEngine.activeSandbox, normalizedPath);
            await this.scanPages();
            this.editorEngine.posthog.capture('page_create');
        } catch (error) {
            console.error('Failed to create page:', error);
            const errorMessage = error instanceof Error ? error.message : String(error);
            throw new Error(errorMessage);
        }
    }

    public async renamePage(oldPath: string, newName: string): Promise<void> {
        const { valid, error } = validateNextJsRoute(newName);
        if (!valid) {
            throw new Error(error);
        }

        if (doesRouteExist(this.pages, `/${newName}`)) {
            throw new Error('A page with this name already exists');
        }

        if (isLocalAuthBypassEnabled) {
            const pages = this.loadLocalPages().map((page) =>
                page.path === oldPath
                    ? { ...page, path: normalizeRoute(`/${newName}`), name: newName }
                    : page,
            );
            this.saveLocalPages(pages);
            this.setPages(pages);
            return;
        }

        try {
            await renamePageInSandbox(this.editorEngine.activeSandbox, oldPath, newName);
            await this.scanPages();
            this.editorEngine.posthog.capture('page_rename');
        } catch (error) {
            console.error('Failed to rename page:', error);
            const errorMessage = error instanceof Error ? error.message : String(error);
            throw new Error(errorMessage);
        }
    }

    public async duplicatePage(sourcePath: string, targetPath: string): Promise<void> {
        if (isLocalAuthBypassEnabled) {
            const source = this.loadLocalPages().find((page) => page.path === sourcePath);
            const normalizedTarget = normalizeRoute(targetPath);
            if (!source || doesRouteExist(this.pages, normalizedTarget)) {
                throw new Error('This page already exists');
            }
            const pages = [...this.loadLocalPages(), {
                ...source,
                id: `${this.editorEngine.projectId}:${normalizedTarget}`,
                path: normalizedTarget,
                name: normalizedTarget.split('/').pop() || source.name,
                isActive: false,
            }];
            this.saveLocalPages(pages);
            this.setPages(pages);
            return;
        }
        try {
            await duplicatePageInSandbox(
                this.editorEngine.activeSandbox,
                normalizeRoute(sourcePath),
                normalizeRoute(targetPath),
            );
            await this.scanPages();
            this.editorEngine.posthog.capture('page_duplicate');
        } catch (error) {
            console.error('Failed to duplicate page:', error);
            const errorMessage = error instanceof Error ? error.message : String(error);
            throw new Error(errorMessage);
        }
    }

    public async deletePage(pageName: string, isDir: boolean): Promise<void> {
        const normalizedPath = normalizeRoute(`${pageName}`);
        if (normalizedPath === '' || normalizedPath === '/') {
            throw new Error('Cannot delete root page');
        }

        if (isLocalAuthBypassEnabled) {
            const pages = this.loadLocalPages().filter((page) => page.path !== normalizedPath);
            const nextPages = pages.length > 0 ? pages : this.defaultLocalPages();
            this.saveLocalPages(nextPages);
            this.setPages(nextPages);
            return;
        }

        try {
            await deletePageInSandbox(this.editorEngine.activeSandbox, normalizedPath, isDir);
            await this.scanPages();
            this.editorEngine.posthog.capture('page_delete');
        } catch (error) {
            console.error('Failed to delete page:', error);
            const errorMessage = error instanceof Error ? error.message : String(error);
            throw new Error(errorMessage);
        }
    }

    public async updateMetadataPage(pagePath: string, metadata: PageMetadata) {
        if (!doesRouteExist(this.pages, pagePath)) {
            throw new Error('A page with this name does not exist');
        }

        if (isLocalAuthBypassEnabled) {
            const pages = this.loadLocalPages().map((page) =>
                page.path === pagePath ? { ...page, metadata } : page,
            );
            this.saveLocalPages(pages);
            this.setPages(pages);
            return;
        }

        try {
            await updatePageMetadataInSandbox(this.editorEngine.activeSandbox, pagePath, metadata);
            await this.scanPages();
        } catch (error) {
            console.error('Failed to update metadata:', error);
            const errorMessage = error instanceof Error ? error.message : String(error);
            throw new Error(errorMessage);
        }
    }

    async navigateTo(path: string, addToHistory = true) {
        const frameData = this.getActiveFrame();

        if (!frameData?.view) {
            console.warn('No frameView available');
            return;
        }

        path = path.startsWith('/') ? path : `/${path}`;
        const originalPath = path;

        const normalizedPath = path.replace(/\\/g, '/');
        const splitPath = normalizedPath.split('/').filter(Boolean);
        const removedGroupedRoutes = splitPath.filter(
            (val) => !(val.startsWith('(') && val.endsWith(')')),
        );
        const isGroupedRoutes = splitPath.length !== removedGroupedRoutes.length;

        if (isGroupedRoutes) {
            path = '/' + removedGroupedRoutes.join('/');
            this.groupedRoutes = originalPath;
        } else {
            this.groupedRoutes = '';
        }

        if (isLocalAuthBypassEnabled) {
            // The local Luna preview is the single rendered app. Preserve the
            // selected route without navigating the iframe to an unavailable
            // server route.
            this.setActivePath(frameData.frame.id, originalPath);
            this.setCurrentPath(originalPath);
            if (addToHistory) {
                this.editorEngine.frames.navigation.addToHistory(frameData.frame.id, originalPath);
            }
            return;
        }

        await this.editorEngine.frames.navigateToPath(frameData.frame.id, path, addToHistory);
        this.setActivePath(frameData.frame.id, originalPath);
    }

    public setCurrentPath(path: string) {
        this.currentPath = path;
    }

    public handleFrameUrlChange(frameId: string) {
        if (!this.editorEngine?.frames) {
            return;
        }

        const frameData = this.editorEngine.frames.get(frameId);
        if (!frameData?.view) {
            console.error('No frame view found');
            return;
        }

        try {
            const url = frameData.view.src;
            if (!url) {
                return;
            }

            const urlObj = new URL(url);
            const path = urlObj.pathname;
            const activePath = this.groupedRoutes ? this.groupedRoutes : path;
            this.setActivePath(frameId, activePath);
        } catch (error) {
            console.error('Failed to parse URL:', error);
        }
    }

    clear() {
        this.pages = [];
        this.currentPath = '';
        this.activeRoutesByFrameId = {};
        this.groupedRoutes = '';
    }
}
