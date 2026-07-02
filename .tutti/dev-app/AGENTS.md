# Windows App Launcher Local Debug App

This directory is the Tutti local debug wrapper for the personal
`windows-app-launcher` project.

## Source Project

The source project root is two levels above this directory:

```text
/Users/bytedance/Developer/windows-app-launcher
```

The actual app implementation lives under `package/`:

```text
package/server.js
package/public/
package/icon.svg
```

## Runtime Command

Tutti starts `bootstrap.sh` with no arguments. The script requires the
host-injected `TUTTI_APP_HOST`, `TUTTI_APP_PORT`, `TUTTI_APP_NODE`, and
`TUTTI_APP_PACKAGE_DIR` variables, computes the project root from
`TUTTI_APP_PACKAGE_DIR`, then starts:

```sh
$TUTTI_APP_NODE "$PROJECT_ROOT/package/server.js"
```

The script does not hard-code a port. `package/server.js` binds the injected
`TUTTI_APP_HOST` and `TUTTI_APP_PORT`.

## Reload Rules

Edits under `package/public/` are served by the Node server without a build
step. Server-side edits in `package/server.js`, manifest edits in this
directory, or changes to `bootstrap.sh` require App Center's Reload action so
Tutti restarts the local debug runtime.

## Storage

Durable app data is written only under `TUTTI_APP_DATA_DIR`. Logs are written
only under `TUTTI_APP_LOG_DIR`. The source tree and `.tutti/dev-app/` files are
not runtime storage locations.
