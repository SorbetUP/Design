'use client';

import { api } from '@/trpc/react';
import { isLocalAuthBypassEnabled } from '@/utils/local-auth-client';
import { getLocalProfile, getProfileInitials, saveLocalProfile } from '@/utils/local-profile';
import { Avatar, AvatarFallback, AvatarImage } from '@onlook/ui/avatar';
import { Button } from '@onlook/ui/button';
import { Input } from '@onlook/ui/input';
import { toast } from '@onlook/ui/sonner';
import { useEffect, useRef, useState } from 'react';

const MAX_AVATAR_SIZE = 256;

async function resizeAvatar(file: File): Promise<string> {
    const source = await createImageBitmap(file);
    const scale = Math.min(1, MAX_AVATAR_SIZE / Math.max(source.width, source.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to prepare the profile photo');
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    source.close();
    return canvas.toDataURL('image/jpeg', 0.82);
}

export function ProfileSection() {
    const { data: user } = api.user.get.useQuery();
    const utils = api.useUtils();
    const updateUser = api.user.upsert.useMutation();
    const [displayName, setDisplayName] = useState('');
    const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (isLocalAuthBypassEnabled) {
            const profile = getLocalProfile();
            setDisplayName(profile.displayName);
            setAvatarUrl(profile.avatarUrl);
        } else if (user) {
            setDisplayName(user.displayName ?? user.firstName ?? '');
            setAvatarUrl(user.avatarUrl ?? null);
        }
    }, [user]);

    const save = async () => {
        setIsSaving(true);
        try {
            if (isLocalAuthBypassEnabled) {
                saveLocalProfile({ displayName, avatarUrl });
            } else {
                if (!user?.id) throw new Error('No authenticated user');
                await updateUser.mutateAsync({ id: user.id, displayName, avatarUrl: avatarUrl ?? undefined });
                await utils.user.get.invalidate();
            }
            toast.success('Profile saved');
        } catch (error) {
            console.error('Failed to save profile', error);
            toast.error('Unable to save profile');
        } finally {
            setIsSaving(false);
        }
    };

    const handlePhotoChange = async (file: File | undefined) => {
        if (!file || !file.type.startsWith('image/')) return;
        try {
            setAvatarUrl(await resizeAvatar(file));
        } catch (error) {
            console.error('Failed to prepare profile photo', error);
            toast.error('Unable to use this photo');
        }
    };

    const initials = getProfileInitials(displayName || 'Local workspace');

    return (
        <section className="space-y-4 border-b border-border pb-6">
            <div>
                <p className="text-regularPlus font-medium">Profile</p>
                <p className="text-small text-muted-foreground">Saved locally or on the configured server instance.</p>
            </div>
            <div className="flex items-center gap-4">
                <Avatar className="size-16 shrink-0">{avatarUrl && <AvatarImage src={avatarUrl} alt={initials} />}<AvatarFallback>{initials}</AvatarFallback></Avatar>
                <div>
                    <Button type="button" variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>Choose photo</Button>
                    <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(event) => void handlePhotoChange(event.target.files?.[0])} />
                    {avatarUrl && <button type="button" className="ml-2 text-small text-muted-foreground hover:text-foreground" onClick={() => setAvatarUrl(null)}>Remove</button>}
                </div>
            </div>
            <div className="space-y-2"><label htmlFor="profile-display-name" className="text-smallPlus">Display name</label><Input id="profile-display-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Your name" maxLength={80} /></div>
            {!isLocalAuthBypassEnabled && user?.email && <p className="text-small text-muted-foreground">Account: {user.email}</p>}
            <Button type="button" onClick={() => void save()} disabled={isSaving || !displayName.trim()}>{isSaving ? 'Saving…' : 'Save profile'}</Button>
        </section>
    );
}
