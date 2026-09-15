import { Routes } from '@/utils/constants';
import { getCurrentSession, isLocalAuthBypassEnabled } from '@/utils/local-auth';
import { checkUserSubscriptionAccess } from '@/utils/subscription';
import { getReturnUrlQueryParam } from '@/utils/url';
import { type Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
    title: 'Onlook',
    description: 'Onlook – Projects',
};

export default async function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
    const session = await getCurrentSession();
    if (!session) {
        const headersList = await headers();
        const pathname = headersList.get('x-pathname') || Routes.PROJECTS;
        redirect(`${Routes.LOGIN}?${getReturnUrlQueryParam(pathname)}`);
        return null;
    }

    // Local bypass is intentionally subscription-free as well.
    if (!isLocalAuthBypassEnabled) {
        const { hasActiveSubscription, hasLegacySubscription } = await checkUserSubscriptionAccess(
            session.user.id,
            session.user.email,
        );

        if (!hasActiveSubscription && !hasLegacySubscription) {
            redirect(Routes.DEMO_ONLY);
        }
    }

    return <>{children}</>;
}
