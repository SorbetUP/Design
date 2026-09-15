import 'server-only';

import { env } from '@/env';
import { createClient } from '@/utils/supabase/server';
import { SEED_USER } from '@onlook/db';
import type { Session, User } from '@supabase/supabase-js';

/**
 * Local-only auth shim for development. It is deliberately gated by both
 * NODE_ENV and an explicit environment variable so production cannot opt into
 * this path accidentally.
 */
export const isLocalAuthBypassEnabled =
    env.NODE_ENV === 'development' && env.ONLOOK_LOCAL_AUTH_BYPASS;

export const LOCAL_AUTH_USER: User = {
    id: SEED_USER.ID,
    aud: 'authenticated',
    role: 'authenticated',
    email: SEED_USER.EMAIL,
    email_confirmed_at: new Date(0).toISOString(),
    phone: '',
    confirmed_at: new Date(0).toISOString(),
    last_sign_in_at: new Date(0).toISOString(),
    app_metadata: {
        provider: 'email',
        providers: ['email'],
    },
    user_metadata: {
        first_name: SEED_USER.FIRST_NAME,
        last_name: SEED_USER.LAST_NAME,
        display_name: SEED_USER.DISPLAY_NAME,
        avatar_url: SEED_USER.AVATAR_URL,
    },
    identities: [],
    created_at: new Date(0).toISOString(),
    updated_at: new Date(0).toISOString(),
};

const LOCAL_AUTH_SESSION: Session = {
    access_token: 'onlook-local-auth-bypass',
    refresh_token: 'onlook-local-auth-bypass',
    expires_in: 315360000,
    expires_at: 4102444800,
    token_type: 'bearer',
    user: LOCAL_AUTH_USER,
};

export async function getCurrentSession(): Promise<Session | null> {
    if (isLocalAuthBypassEnabled) {
        return LOCAL_AUTH_SESSION;
    }

    const supabase = await createClient();
    const {
        data: { session },
    } = await supabase.auth.getSession();

    return session ?? (isLocalAuthBypassEnabled ? LOCAL_AUTH_SESSION : null);
}
