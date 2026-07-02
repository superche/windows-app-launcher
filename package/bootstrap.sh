#!/bin/sh
set -eu

: "${TUTTI_APP_PORT:?TUTTI_APP_PORT is required}"
: "${TUTTI_APP_NODE:?TUTTI_APP_NODE is required}"
: "${TUTTI_APP_PACKAGE_DIR:?TUTTI_APP_PACKAGE_DIR is required}"

exec "$TUTTI_APP_NODE" "$TUTTI_APP_PACKAGE_DIR/server.js"
