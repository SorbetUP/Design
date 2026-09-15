'use client';

import {
    AtSign,
    Bell,
    Check,
    ChevronDown,
    FileText,
    Hash,
    Info,
    MoreHorizontal,
    Paperclip,
    Phone,
    Plus,
    Search,
    Send,
    Settings,
    Smile,
    Users,
    Video,
} from 'lucide-react';
import Script from 'next/script';
import { useMemo, useState } from 'react';

const channels = [
    { name: 'general', unread: 0, description: 'Product updates, ideas and team wins' },
    { name: 'design', unread: 4, description: 'Share work in progress and visual explorations' },
    { name: 'engineering', unread: 2, description: 'Build notes, releases and technical decisions' },
    { name: 'random', unread: 0, description: 'A little room for everything else' },
];

const directMessages = [
    { name: 'Maya Chen', initials: 'MC', color: 'bg-fuchsia-500', online: true },
    { name: 'Noah Williams', initials: 'NW', color: 'bg-amber-500', online: true },
    { name: 'Sofia Martin', initials: 'SM', color: 'bg-cyan-500', online: false },
];

type Message = {
    name: string;
    initials: string;
    color: string;
    time: string;
    text: string;
    reactions: string[];
};

const seedMessages: Message[] = [
    { name: 'Maya Chen', initials: 'MC', color: 'bg-fuchsia-500', time: '09:41', text: 'Morning team! I pushed the first pass of the new onboarding flow.', reactions: ['🎉 6', '💜 3'] },
    { name: 'Noah Williams', initials: 'NW', color: 'bg-amber-500', time: '09:46', text: 'It feels really crisp. The empty states are especially nice — should we keep the subtle gradient?', reactions: ['✨ 4'] },
    { name: 'Sofia Martin', initials: 'SM', color: 'bg-cyan-500', time: '09:52', text: 'Yes, I can make that responsive today. I also added the dark mode tokens to the shared styles.', reactions: ['👍 8', '🚀 2'] },
    { name: 'You', initials: 'JD', color: 'bg-violet-500', time: '10:03', text: 'Perfect. I’ll review the copy and open a small checklist for the launch polish.', reactions: [] },
];

export default function LunaPage() {
    const [activeChannel, setActiveChannel] = useState('general');
    const [search, setSearch] = useState('');
    const [draft, setDraft] = useState('');
    const [messages, setMessages] = useState(seedMessages);
    const activeChannelDetails = channels.find((channel) => channel.name === activeChannel) ?? channels[0]!;
    const filteredMessages = useMemo(() => {
        if (!search.trim()) return messages;
        const query = search.toLowerCase();
        return messages.filter((message) => `${message.name} ${message.text}`.toLowerCase().includes(query));
    }, [messages, search]);
    const sendMessage = () => {
        const text = draft.trim();
        if (!text) return;
        setMessages((current) => [...current, { name: 'You', initials: 'JD', color: 'bg-violet-500', time: 'now', text, reactions: [] }]);
        setDraft('');
    };

    return (
        <>
      <Script
        src="/onlook-preload-script.js"
        type="module"
        strategy="afterInteractive"
      />
            <main className="min-h-screen bg-[#0b0d13] text-slate-200 antialiased">
            <div className="flex min-h-screen w-full overflow-hidden bg-[#11141d]">
                <aside className="hidden w-[272px] shrink-0 flex-col border-r border-white/[0.06] bg-[#171a24] md:flex">
                    <div className="flex h-[68px] items-center justify-between border-b border-white/[0.06] px-5">
                        <button className="flex items-center gap-3 text-left" type="button">
                            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-blue-500 text-sm font-bold text-white shadow-lg shadow-violet-500/20">L</span>
                            <span><span className="block text-sm font-semibold text-white">Luna</span><span className="flex items-center gap-1 text-[11px] text-slate-500"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Workspace</span></span>
                        </button>
                        <button className="rounded-lg p-2 text-slate-500 hover:bg-white/[0.06] hover:text-white" type="button" aria-label="Workspace settings"><Settings size={16} /></button>
                    </div>
                    <div className="px-4 py-4">
                        <label className="flex h-9 items-center gap-2 rounded-lg border border-white/[0.07] bg-[#0f121a] px-3 text-slate-500 focus-within:border-violet-500/60"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search messages" className="w-full bg-transparent text-xs text-white outline-none placeholder:text-slate-600" /><kbd className="hidden rounded border border-white/10 px-1 text-[10px] text-slate-600 lg:block">⌘ K</kbd></label>
                    </div>
                    <nav className="flex-1 overflow-y-auto px-3 pb-5 text-sm">
                        <div className="mb-6 space-y-1"><button className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-slate-400 hover:bg-white/[0.05] hover:text-white" type="button"><AtSign size={16} /> Mentions <span className="ml-auto rounded-full bg-violet-500/20 px-1.5 text-[10px] text-violet-300">3</span></button><button className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-slate-400 hover:bg-white/[0.05] hover:text-white" type="button"><Bell size={16} /> Activity</button></div>
                        <div className="mb-6"><div className="mb-2 flex items-center justify-between px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600"><span>Channels</span><button type="button" aria-label="Add channel" className="rounded-md p-1 hover:bg-white/[0.06] hover:text-slate-300"><Plus size={14} /></button></div><div className="space-y-0.5">{channels.map((channel) => <button key={channel.name} onClick={() => setActiveChannel(channel.name)} aria-current={activeChannel === channel.name ? 'page' : undefined} className={`group flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${activeChannel === channel.name ? 'bg-violet-500/15 text-violet-200 shadow-sm shadow-violet-950/30' : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'}`} type="button"><Hash size={16} className={activeChannel === channel.name ? 'text-violet-400' : 'text-slate-600 group-hover:text-slate-400'} /><span className="flex-1">{channel.name}</span>{channel.unread > 0 && <span className={`text-[10px] font-semibold ${activeChannel === channel.name ? 'text-violet-200' : 'text-slate-500'}`}>{channel.unread}</span>}</button>)}</div></div>
                        <div><div className="mb-2 flex items-center justify-between px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600"><span>Direct messages</span><button type="button" aria-label="Add direct message" className="hover:text-slate-300"><Plus size={14} /></button></div><div className="space-y-0.5">{directMessages.map((person) => <button key={person.name} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-slate-400 hover:bg-white/[0.05] hover:text-slate-200" type="button"><span className={`relative flex h-6 w-6 items-center justify-center rounded-md ${person.color} text-[9px] font-bold text-white`}>{person.initials}<span className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border-2 border-[#171a24] ${person.online ? 'bg-emerald-400' : 'bg-slate-600'}`} /></span><span className="truncate">{person.name}</span></button>)}</div></div>
                    </nav>
                    <div className="border-t border-white/[0.06] p-3"><button className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-white/[0.05]" type="button"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500 text-xs font-semibold text-white">JD</span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium text-white">Joan Doe</span><span className="flex items-center gap-1 text-[11px] text-emerald-400"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Available</span></span><ChevronDown size={15} className="text-slate-600" /></button></div>
                </aside>

                <section className="flex min-w-0 flex-1 flex-col bg-[radial-gradient(circle_at_top,#1b2030_0%,#11141d_42%)]">
                    <header className="flex h-[68px] shrink-0 items-center justify-between border-b border-white/[0.06] px-5 lg:px-7"><div className="flex min-w-0 items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300 md:hidden">L</span><Hash size={20} className="text-violet-400" /><div className="min-w-0"><div className="flex items-center gap-2"><h1 className="truncate text-sm font-semibold text-white">{activeChannel}</h1><span className="hidden rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 sm:inline-flex">12 online</span></div><p className="truncate text-[11px] text-slate-500">{activeChannelDetails.description}</p></div><select aria-label="Select channel" value={activeChannel} onChange={(event) => setActiveChannel(event.target.value)} className="ml-1 max-w-[115px] rounded-lg border border-white/10 bg-[#191d28] px-2 py-1.5 text-xs text-slate-300 outline-none focus:border-violet-400/50 md:hidden">{channels.map((channel) => <option key={channel.name} value={channel.name}>#{channel.name}</option>)}</select></div><div className="flex items-center gap-1 text-slate-500"><button type="button" className="rounded-lg p-2 hover:bg-white/[0.06] hover:text-white" aria-label="Start call"><Phone size={17} /></button><button type="button" className="rounded-lg p-2 hover:bg-white/[0.06] hover:text-white" aria-label="Start video"><Video size={17} /></button><button type="button" className="rounded-lg p-2 hover:bg-white/[0.06] hover:text-white" aria-label="Channel info"><Info size={17} /></button><button type="button" className="rounded-lg p-2 hover:bg-white/[0.06] hover:text-white" aria-label="More actions"><MoreHorizontal size={18} /></button></div></header>
                    <div className="flex-1 overflow-y-auto px-5 py-7 lg:px-10"><div className="mx-auto max-w-3xl"><div className="mb-8 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5 shadow-xl shadow-black/10"><div className="flex items-start gap-4"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-xl text-violet-300">#</span><div><div className="mb-2 flex items-center gap-2"><span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-violet-300">Channel</span><span className="h-1 w-1 rounded-full bg-slate-700" /><span className="text-[10px] text-slate-600">Started today</span></div><h2 className="mb-1 text-xl font-semibold text-white">Welcome to #{activeChannel}!</h2><p className="text-sm text-slate-500">This is the beginning of the #{activeChannel} channel.</p></div></div></div><div className="space-y-2">{filteredMessages.map((message, index) => <article key={`${message.name}-${index}`} className="group -mx-3 flex gap-3 rounded-xl px-3 py-3 transition hover:bg-white/[0.035]"><span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${message.color} text-[11px] font-bold text-white shadow-lg shadow-black/10`}>{message.initials}</span><div className="min-w-0 flex-1"><div className="mb-1 flex items-baseline gap-2"><span className="text-sm font-semibold text-white">{message.name}</span><span className="text-[11px] text-slate-600">{message.time}</span></div><p className="text-sm leading-6 text-slate-300">{message.text}</p>{message.reactions.length > 0 && <div className="mt-2 flex gap-1.5">{message.reactions.map((reaction) => <button key={reaction} type="button" className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-400 transition hover:border-violet-500/50 hover:bg-violet-500/10 hover:text-violet-200">{reaction}</button>)}</div>}</div><button type="button" aria-label="More message actions" className="invisible rounded-md p-1 text-slate-600 transition group-hover:visible hover:bg-white/[0.06] hover:text-slate-300"><MoreHorizontal size={15} /></button></article>)}</div>{filteredMessages.length === 0 && <div className="rounded-xl border border-dashed border-white/10 px-5 py-10 text-center"><Search className="mx-auto mb-3 text-slate-600" size={20} /><p className="text-sm text-slate-400">No messages found</p><p className="mt-1 text-xs text-slate-600">Try another search term.</p></div>}</div></div>
                    <div className="px-5 pb-5 lg:px-10"><div className="mx-auto max-w-3xl rounded-xl border border-white/[0.12] bg-[#191d28]/95 shadow-2xl shadow-black/25 transition focus-within:border-violet-400/40 focus-within:shadow-violet-950/20"><textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage(); } }} placeholder={`Message #${activeChannel}`} rows={2} className="w-full resize-none bg-transparent px-4 pt-3 text-sm text-white outline-none placeholder:text-slate-600" /><div className="flex items-center justify-between border-t border-white/[0.06] px-3 py-2"><div className="flex items-center gap-1 text-slate-500"><button type="button" aria-label="Attach file" className="rounded-md p-1.5 transition hover:bg-white/[0.06] hover:text-white"><Paperclip size={16} /></button><button type="button" aria-label="Add emoji" className="rounded-md p-1.5 transition hover:bg-white/[0.06] hover:text-white"><Smile size={16} /></button><button type="button" aria-label="Mention someone" className="rounded-md p-1.5 transition hover:bg-white/[0.06] hover:text-white"><AtSign size={16} /></button><span className="ml-2 hidden text-[10px] text-slate-600 sm:inline">Markdown supported</span></div><button type="button" onClick={sendMessage} className="flex items-center gap-2 rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-40" disabled={!draft.trim()}>Send <Send size={14} /></button></div></div><p className="mt-2 text-center text-[10px] text-slate-600">Press Enter to send · Shift + Enter for a new line</p></div>
                </section>

                <aside className="hidden w-[260px] shrink-0 border-l border-white/[0.06] bg-[#171a24] xl:flex xl:flex-col"><div className="flex h-[68px] items-center justify-between border-b border-white/[0.06] px-5"><span className="text-sm font-semibold text-white">Channel details</span><button type="button" aria-label="Close details" className="rounded-md p-1.5 text-slate-500 hover:bg-white/[0.06] hover:text-white"><Info size={16} /></button></div><div className="overflow-y-auto p-5"><div className="mb-7 flex flex-col items-center text-center"><div className="mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-500/15 text-3xl text-violet-300">#</div><h2 className="text-base font-semibold text-white">{activeChannel}</h2><p className="mt-1 text-xs leading-5 text-slate-500">A calm place for the Luna team to share updates and ideas.</p></div><div className="space-y-5"><div><div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600"><Users size={13} /> Members</div><p className="text-xs text-slate-400">12 people</p></div><div><div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600"><FileText size={13} /> Shared files</div><div className="space-y-2"><div className="flex items-center gap-2 rounded-lg bg-white/[0.04] p-2"><span className="rounded-md bg-blue-500/15 p-1.5 text-blue-300"><FileText size={13} /></span><span className="truncate text-xs text-slate-400">launch-checklist.fig</span></div><div className="flex items-center gap-2 rounded-lg bg-white/[0.04] p-2"><span className="rounded-md bg-emerald-500/15 p-1.5 text-emerald-300"><Check size={13} /></span><span className="truncate text-xs text-slate-400">onboarding-copy.md</span></div></div></div></div></div></aside>
            </div>
            </main>
        </>
    );
}
