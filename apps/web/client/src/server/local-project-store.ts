import 'server-only';

import {
    createDefaultBranch,
    createDefaultCanvas,
    createDefaultConversation,
    createDefaultFrame,
    createDefaultProjectSettings,
    createDefaultUserCanvas,
    DefaultFrameType,
    type Branch as DbBranch,
    type Canvas as DbCanvas,
    type Conversation as DbConversation,
    type Frame as DbFrame,
    type Project as DbProject,
    type ProjectSettings as DbProjectSettings,
    type UserCanvas as DbUserCanvas,
} from '@onlook/db';
import { v4 as uuidv4, v5 as uuidv5 } from 'uuid';

export interface LocalProjectRecord {
    userId: string;
    project: DbProject;
    branch: DbBranch;
    canvas: DbCanvas;
    userCanvas: DbUserCanvas;
    frame: DbFrame;
    conversation: DbConversation;
}

const localProjects = new Map<string, LocalProjectRecord>();
const localProjectSettings = new Map<string, DbProjectSettings>();
const LOCAL_PROJECT_PREFIX = 'local-';
const LOCAL_UUID_NAMESPACE = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
export const LOCAL_PREVIEW_URL = 'http://localhost:3000/luna';

function buildLocalProject(input: {
    projectId: string;
    userId: string;
    name: string;
    description: string | null;
    tags: string[];
    sandboxId: string;
    sandboxUrl: string;
}): LocalProjectRecord {
    const { projectId } = input;
    const now = new Date();
    const project: DbProject = {
        id: projectId,
        name: input.name,
        description: input.description,
        tags: input.tags,
        createdAt: now,
        updatedAt: now,
        previewImgUrl: null,
        previewImgPath: null,
        previewImgBucket: null,
        updatedPreviewImgAt: null,
        sandboxId: input.sandboxId,
        sandboxUrl: input.sandboxUrl,
    };
    const branch = createDefaultBranch({
        projectId,
        sandboxId: input.sandboxId,
        overrides: { id: uuidv5(`${projectId}:branch`, LOCAL_UUID_NAMESPACE) },
    });
    const canvas = {
        ...createDefaultCanvas(projectId),
        id: uuidv5(`${projectId}:canvas`, LOCAL_UUID_NAMESPACE),
    };
    const userCanvas = createDefaultUserCanvas(input.userId, canvas.id, {
        x: '120',
        y: '120',
        scale: '0.56',
    });
    const frame = createDefaultFrame({
        canvasId: canvas.id,
        branchId: branch.id,
        url: input.sandboxUrl,
        type: DefaultFrameType.DESKTOP,
        overrides: { id: uuidv5(`${projectId}:frame`, LOCAL_UUID_NAMESPACE) },
    });
    const conversation = {
        ...createDefaultConversation(projectId),
        id: uuidv5(`${projectId}:conversation`, LOCAL_UUID_NAMESPACE),
    };

    return { userId: input.userId, project, branch, canvas, userCanvas, frame, conversation };
}

export function createLocalProject(input: {
    userId: string;
    name: string;
    description: string | null;
    tags: string[];
    sandboxId: string;
    sandboxUrl: string;
}): DbProject {
    const projectId = `${LOCAL_PROJECT_PREFIX}${uuidv4()}`;
    const record = buildLocalProject({ projectId, ...input });
    localProjects.set(projectId, record);

    return record.project;
}

export function getLocalProject(projectId: string, userId: string): LocalProjectRecord | null {
    const record = localProjects.get(projectId);
    if (record) {
        if (record.project.sandboxUrl === 'about:blank') {
            record.project.sandboxUrl = LOCAL_PREVIEW_URL;
            record.frame.url = LOCAL_PREVIEW_URL;
        }
        return record.userId === userId ? record : null;
    }
    if (!projectId.startsWith(LOCAL_PROJECT_PREFIX)) {
        return null;
    }
    const localRecord = buildLocalProject({
        projectId,
        userId,
        name: 'New Project',
        description: 'Local development project',
        tags: ['local', 'blank'],
        sandboxId: `local-sandbox-${uuidv5(`${projectId}:sandbox`, LOCAL_UUID_NAMESPACE)}`,
        sandboxUrl: LOCAL_PREVIEW_URL,
    });
    localProjects.set(projectId, localRecord);
    return localRecord;
}

export function updateLocalProject(
    projectId: string,
    userId: string,
    updates: Partial<Pick<DbProject, 'name' | 'description' | 'tags'>>,
): DbProject | null {
    const record = getLocalProject(projectId, userId);
    if (!record) {
        return null;
    }
    record.project = {
        ...record.project,
        ...updates,
        updatedAt: new Date(),
    };
    return record.project;
}

export function getLocalProjectSettings(projectId: string, userId: string): DbProjectSettings | null {
    if (!getLocalProject(projectId, userId)) {
        return null;
    }
    const existing = localProjectSettings.get(projectId);
    if (existing) {
        return existing;
    }
    const defaults = createDefaultProjectSettings(projectId);
    localProjectSettings.set(projectId, defaults);
    return defaults;
}

export function updateLocalProjectSettings(
    projectId: string,
    userId: string,
    updates: Partial<DbProjectSettings>,
): DbProjectSettings | null {
    if (!getLocalProject(projectId, userId)) {
        return null;
    }
    const next = {
        ...(localProjectSettings.get(projectId) ?? createDefaultProjectSettings(projectId)),
        ...updates,
        projectId,
    };
    localProjectSettings.set(projectId, next);
    return next;
}

export function listLocalProjects(userId: string): DbProject[] {
    return [...localProjects.values()]
        .filter((record) => record.userId === userId)
        .map((record) => record.project)
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

export function getLocalProjectByConversation(
    conversationId: string,
    userId: string,
): LocalProjectRecord | null {
    for (const record of localProjects.values()) {
        if (record.userId === userId && record.conversation.id === conversationId) {
            return record;
        }
    }
    return null;
}
