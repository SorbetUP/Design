import {
    projectSettings,
    projectSettingsInsertSchema,
    fromDbProjectSettings
} from '@onlook/db';
import { TRPCError } from '@trpc/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { createTRPCRouter, protectedProcedure } from '../../trpc';
import { verifyProjectAccess } from './helper';
import { isLocalAuthBypassEnabled } from '@/utils/local-auth';
import {
    getLocalProjectSettings,
    updateLocalProjectSettings,
} from '@/server/local-project-store';

export const settingsRouter = createTRPCRouter({
    get: protectedProcedure
        .input(
            z.object({
                projectId: z.string(),
            }),
        )
        .query(async ({ ctx, input }) => {
            if (isLocalAuthBypassEnabled && input.projectId.startsWith('local-')) {
                const localSettings = getLocalProjectSettings(input.projectId, ctx.user.id);
                return localSettings ? fromDbProjectSettings(localSettings) : null;
            }
            await verifyProjectAccess(ctx.db, ctx.user.id, input.projectId);
            const setting = await ctx.db.query.projectSettings.findFirst({
                where: eq(projectSettings.projectId, input.projectId),
            });
            if (!setting) {
                return null;
            }
            return fromDbProjectSettings(setting);
        }),
    upsert: protectedProcedure
        .input(
            z.object({
                projectId: z.string(),
                settings: projectSettingsInsertSchema,
            }),
        )
        .mutation(async ({ ctx, input }) => {
            if (isLocalAuthBypassEnabled && input.projectId.startsWith('local-')) {
                const localSettings = updateLocalProjectSettings(
                    input.projectId,
                    ctx.user.id,
                    input.settings,
                );
                if (!localSettings) {
                    throw new TRPCError({ code: 'NOT_FOUND', message: 'Project not found' });
                }
                return fromDbProjectSettings(localSettings);
            }
            await verifyProjectAccess(ctx.db, ctx.user.id, input.projectId);
            const [updatedSettings] = await ctx.db
                .insert(projectSettings)
                .values(input)
                .onConflictDoUpdate({
                    target: [projectSettings.projectId],
                    set: input.settings,
                })
                .returning();
            if (!updatedSettings) {
                throw new TRPCError({
                    code: 'INTERNAL_SERVER_ERROR',
                    message: 'Failed to update project settings',
                });
            }
            return fromDbProjectSettings(updatedSettings);
        }),
    delete: protectedProcedure
        .input(
            z.object({
                projectId: z.string(),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            if (isLocalAuthBypassEnabled && input.projectId.startsWith('local-')) {
                return true;
            }
            await verifyProjectAccess(ctx.db, ctx.user.id, input.projectId);
            await ctx.db
                .delete(projectSettings)
                .where(eq(projectSettings.projectId, input.projectId));
            return true;
        }),
});
