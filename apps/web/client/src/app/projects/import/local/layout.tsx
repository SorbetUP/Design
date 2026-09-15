import { Routes } from '@/utils/constants';
import { getCurrentSession } from '@/utils/local-auth';
import { type Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ProjectCreationProvider } from './_context';

export const metadata: Metadata = {
    title: 'Onlook',
    description: 'Onlook – Import Local Project',
};

export default async function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
    const session = await getCurrentSession();
    if (!session) {
        redirect(Routes.LOGIN);
    }
    return <ProjectCreationProvider totalSteps={2}>{children} </ProjectCreationProvider>;
}
