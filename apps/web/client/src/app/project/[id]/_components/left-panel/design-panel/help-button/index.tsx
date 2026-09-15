'use client';

import { openGitHubIssue } from '@/utils/github';
import { Icons } from '@onlook/ui/icons';
import { observer } from 'mobx-react-lite';

export const HelpButton = observer(() => {
    return (
        <button
            aria-label="Report issue on GitHub"
            className="w-16 h-16 rounded-xl flex flex-col items-center justify-center gap-1.5 p-2 text-muted-foreground hover:text-foreground"
            onClick={openGitHubIssue}
        >
            <Icons.QuestionMarkCircled className="w-5 h-5" />
        </button>
    );
});
