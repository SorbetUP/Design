import { Routes } from '@/utils/constants';
import { getCurrentSession } from '@/utils/local-auth';
import { type Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
    title: 'Onlook',
    description: 'Onlook – Create Project',
};

export default async function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
    const session = await getCurrentSession();
    if (!session) {
        redirect(Routes.LOGIN);
    }
    return <>{children}</>;
}
