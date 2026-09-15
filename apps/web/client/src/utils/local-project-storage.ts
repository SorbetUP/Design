import localforage from 'localforage';
import type { Project } from '@onlook/models';

const LOCAL_PROJECTS_KEY = 'onlook_local_projects';

export async function loadLocalProjects(): Promise<Project[]> {
    try {
        const stored = await localforage.getItem<Project[]>(LOCAL_PROJECTS_KEY);
        if (!Array.isArray(stored)) {
            return [];
        }
        return stored.map((project) => ({
            ...project,
            metadata: {
                ...project.metadata,
                createdAt: new Date(project.metadata.createdAt),
                updatedAt: new Date(project.metadata.updatedAt),
                previewImg: project.metadata.previewImg
                    ? {
                        ...project.metadata.previewImg,
                        updatedAt: project.metadata.previewImg.updatedAt
                            ? new Date(project.metadata.previewImg.updatedAt)
                            : null,
                    }
                    : null,
            },
        }));
    } catch {
        return [];
    }
}

export async function saveLocalProject(project: Project): Promise<void> {
    const projects = await loadLocalProjects();
    const nextProjects = [project, ...projects.filter((item) => item.id !== project.id)];
    await localforage.setItem(LOCAL_PROJECTS_KEY, nextProjects);
}
