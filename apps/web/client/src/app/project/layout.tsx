import { Routes } from "@/utils/constants";
import { getCurrentSession, isLocalAuthBypassEnabled } from '@/utils/local-auth';
import { checkUserSubscriptionAccess } from "@/utils/subscription";
import { redirect } from "next/navigation";

export default async function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
    const session = await getCurrentSession();
    if (!session) {
        redirect(Routes.LOGIN);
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
