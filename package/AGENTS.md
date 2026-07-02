# Windows App Launcher

This package is a personal Tutti workspace app for launching Windows
applications through Wine. It is a phase-one proof of concept: Tutti hosts the
control panel and this app starts native Wine windows for manual operation.

## Layout

- `tutti.app.json`: Tutti app manifest.
- `bootstrap.sh`: runtime entrypoint called by Tutti.
- `server.js`: zero-dependency Node HTTP server and Wine process manager.
- `public/`: browser UI assets.

## Runtime Contract

`bootstrap.sh` starts `server.js` with `$TUTTI_APP_NODE` and requires the
Tutti-injected `$TUTTI_APP_PORT`. The server binds `$TUTTI_APP_HOST` when set,
otherwise `127.0.0.1`.

Durable profile data is stored only under `$TUTTI_APP_DATA_DIR`:

```text
profiles.json
```

Runtime logs are stored only under `$TUTTI_APP_LOG_DIR`:

```text
windows-app-sessions/<session-id>.log
```

The app does not write to the immutable package directory.

## API

- `GET /healthz`
- `GET /api/profiles`
- `POST /api/profiles`
- `PUT /api/profiles/:id`
- `DELETE /api/profiles/:id`
- `GET /api/sessions`
- `POST /api/sessions`
- `POST /api/sessions/:id/stop`
- `POST /api/sessions/:id/restart`
- `GET /api/sessions/:id/logs`
- `POST /api/diagnostics/wine`

## Boundaries

This app deliberately does not implement AI desktop control, VM management,
window embedding, accessibility-tree inspection, or Tutti daemon-level Windows
runtime APIs. If those become product requirements, move session ownership into
`tuttid` and keep this app as a frontend/control surface.

## UI Semantics

Required profile fields are `Name` and `Executable path`. `Working directory`
is optional and should default to the executable's parent folder when the UI
selects an `.exe`. Keep `Wine command`, `Wine prefix path`, `Arguments`, and
`Environment` behind advanced controls unless a product decision makes them
first-run requirements.
