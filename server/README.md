# OpenPencil workspace server

A small local backend for the workspace panel. In server mode it keeps the workspace
manifest, chat history, collaboration history and an audit log on disk. Projects
themselves live in the browser.

It has **no accounts**: it is meant for your own machine. It only listens on loopback,
and refuses requests coming from other web origins.

## Run

```bash
bun run server
```

| Variable                        | Default                                       |
| ------------------------------- | --------------------------------------------- |
| `OPENPENCIL_SERVER_HOST`        | `127.0.0.1`                                   |
| `OPENPENCIL_SERVER_PORT`        | `8787`                                        |
| `OPENPENCIL_SERVER_DATA`        | `.openpencil-server`                          |
| `OPENPENCIL_SERVER_CORS_ORIGIN` | `http://127.0.0.1:1420,http://localhost:1420` |

`OPENPENCIL_SERVER_CORS_ORIGIN` accepts a comma-separated list of origins.

Setting `OPENPENCIL_SERVER_HOST` to a network address gives **everyone on that network**
read and write access. Only do that on a network you trust.

## API

- `GET /api/health`
- `GET|PUT /api/workspaces/:id`
- `GET /api/chats/:documentId`, `PUT /api/chats/:documentId/selected`, `POST /api/chats/reassign`
- `GET|PUT|PATCH|DELETE /api/chats/:documentId/:conversationId`
- `ws://host:port/collab?roomId=...`

Data directories created by earlier versions may still contain account files
(`users.json`, `sessions.json`, …). They are no longer read and can be deleted.
