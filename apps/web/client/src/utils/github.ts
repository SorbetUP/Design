export const DESIGN_GITHUB_ISSUES_URL = 'https://github.com/SorbetUP/Design/issues/new';

export function openGitHubIssue(): void {
    window.open(DESIGN_GITHUB_ISSUES_URL, '_blank', 'noopener,noreferrer');
}
