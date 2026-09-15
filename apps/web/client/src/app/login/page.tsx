'use client';

import { env } from '@/env';
import { useGetBackground } from '@/hooks/use-get-background';
import { transKeys } from '@/i18n/keys';
import { LocalForageKeys, Routes } from '@/utils/constants';
import { sanitizeReturnUrl } from '@/utils/url';
import { SignInMethod } from '@onlook/models/auth';
import { Icons } from '@onlook/ui/icons';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { DevLoginButton, LoginButton } from '../_components/login-button';
import { passwordLogin } from './actions';

export default function LoginPage() {
    const router = useRouter();
    const isDev = process.env.NODE_ENV === 'development';
    const t = useTranslations();
    const backgroundUrl = useGetBackground('login');
    const searchParams = useSearchParams();
    const returnUrl = searchParams.get(LocalForageKeys.RETURN_URL);
    const desktopMode = searchParams.get('desktop') === '1';
    const desktopError = searchParams.get('error');

    useEffect(() => {
        if (env.NEXT_PUBLIC_ONLOOK_LOCAL_AUTH_BYPASS) {
            router.replace(returnUrl ? sanitizeReturnUrl(returnUrl) : Routes.PROJECTS);
        }
    }, [returnUrl, router]);

    return (
        <div className="flex h-screen w-screen justify-center">
            <div className="flex flex-col justify-between w-full h-full max-w-xl p-16 space-y-8 overflow-auto">
                <div className="flex items-center space-x-2">
                    <Link href={Routes.HOME} className="hover:opacity-80 transition-opacity">
                        <Icons.OnlookTextLogo viewBox="0 0 139 17" />
                    </Link>
                </div>
                <div className="space-y-8">
                    <div className="space-y-4">
                        <h1 className="text-title1 leading-tight">
                            {t(transKeys.welcome.title)}
                        </h1>
                        <p className="text-foreground-onlook text-regular">
                            {t(transKeys.welcome.description)}
                        </p>
                    </div>
                    <div className="space-y-2 md:space-y-0 md:space-x-2 flex flex-col md:flex-row">
                        <LoginButton
                            returnUrl={returnUrl}
                            method={SignInMethod.GITHUB}
                            icon={<Icons.GitHubLogo className="w-4 h-4 mr-2" />}
                            translationKey="github"
                            providerName="GitHub"
                        />
                        <LoginButton
                            returnUrl={returnUrl}
                            method={SignInMethod.GOOGLE}
                            icon={<Icons.GoogleLogo viewBox="0 0 24 24" className="w-4 h-4 mr-2" />}
                            translationKey="google"
                            providerName="Google"
                        />
                    </div>
                    {desktopMode && (
                        <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                            <div>
                                <p className="text-sm font-medium text-white">Sign in with your account</p>
                                <p className="mt-1 text-small text-foreground-onlook">Your password is sent only to this server.</p>
                            </div>
                            {desktopError && <p className="text-small text-red-300">The email or password could not be verified.</p>}
                            <form action={passwordLogin} className="space-y-2">
                                <input
                                    name="email"
                                    type="email"
                                    required
                                    defaultValue={searchParams.get('email') ?? ''}
                                    placeholder="you@company.com"
                                    autoComplete="username"
                                    className="h-10 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-sm text-white outline-none focus:border-violet-400/60"
                                />
                                <input
                                    name="password"
                                    type="password"
                                    required
                                    placeholder="Password"
                                    autoComplete="current-password"
                                    className="h-10 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-sm text-white outline-none focus:border-violet-400/60"
                                />
                                <input type="hidden" name="returnUrl" value={returnUrl ?? Routes.PROJECTS} />
                                <button type="submit" className="h-10 w-full rounded-lg bg-violet-500 px-3 text-sm font-semibold text-white transition hover:bg-violet-400">
                                    Continue
                                </button>
                            </form>
                        </div>
                    )}
                    {isDev && <DevLoginButton returnUrl={returnUrl} />}
                    <p className="text-small text-foreground-onlook">
                        {t(transKeys.welcome.terms.agreement)}{' '}
                        <Link
                            href="https://onlook.com/privacy-policy"
                            target="_blank"
                            className="text-gray-300 hover:text-gray-50 underline transition-colors duration-200"
                        >
                            {t(transKeys.welcome.terms.privacy)}
                        </Link>
                        {' '}
                        {t(transKeys.welcome.terms.and)}{' '}
                        <Link
                            href="https://onlook.com/terms-of-service"
                            target="_blank"
                            className="text-gray-300 hover:text-gray-50 underline transition-colors duration-200"
                        >
                            {t(transKeys.welcome.terms.tos)}
                        </Link>
                    </p>
                </div>
                <div className="flex flex-row space-x-1 text-small text-gray-600">
                    <p>{t(transKeys.welcome.version, { version: '1.0.0' })}</p>
                </div>
            </div>
            <div className="hidden w-full md:block m-6">
                <Image
                    className="w-full h-full object-cover rounded-xl"
                    src={backgroundUrl}
                    alt="Onlook dunes dark"
                    width={1000}
                    height={1000}
                />
            </div>
        </div>
    );
}
