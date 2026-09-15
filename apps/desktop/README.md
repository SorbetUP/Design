# Onlook Desktop

This is the Tauri desktop shell for Onlook. It provides a small, secure connection gateway around the existing web client:

- **Local & offline** opens the local Onlook instance at `http://localhost:3000` by default.
- **Connect to a server** accepts a team URL or LAN IP and opens that server's secure `/login` page.
- The launcher can remember the workspace URL and email, but never stores or puts a password in a URL.

## Development

Start the local Onlook web app first:

```bash
bun run dev
```

Then, from the repository root:

```bash
bun run desktop:dev
```

To build a desktop bundle:

```bash
bun run desktop:build
```

The Tauri shell is intentionally independent from the web app process. A remote server must expose the normal Onlook web routes, including `/login` and `/projects`.
