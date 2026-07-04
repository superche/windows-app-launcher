const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");

const HOST = process.env.TUTTI_APP_HOST || "127.0.0.1";
const PORT = Number(process.env.TUTTI_APP_PORT);
const PACKAGE_DIR =
  process.env.WINDOWS_APP_LAUNCHER_PACKAGE_DIR ||
  process.env.TUTTI_APP_PACKAGE_DIR ||
  __dirname;
const DATA_DIR = requiredDir("TUTTI_APP_DATA_DIR");
const LOG_DIR = requiredDir("TUTTI_APP_LOG_DIR");
const RUNTIME_DIR = requiredDir("TUTTI_APP_RUNTIME_DIR");

const PUBLIC_DIR = path.join(PACKAGE_DIR, "public");
const PROFILES_PATH = path.join(DATA_DIR, "profiles.json");
const SESSION_LOG_DIR = path.join(LOG_DIR, "windows-app-sessions");
const WINE_INSTALL_COMMAND = "brew install --cask wine-stable";
const sessions = new Map();

function requiredDir(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required`);
  }
  fs.mkdirSync(value, { recursive: true });
  return value;
}

async function ensureStorage() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await fsp.mkdir(LOG_DIR, { recursive: true });
  await fsp.mkdir(RUNTIME_DIR, { recursive: true });
  await fsp.mkdir(SESSION_LOG_DIR, { recursive: true });
  try {
    await fsp.access(PROFILES_PATH);
  } catch {
    await writeProfiles(createDefaultProfiles());
  }
}

function createDefaultProfiles() {
  return [createNotepadPlusPlusTemplate(), createSevenZipTemplate()];
}

function createNotepadPlusPlusTemplate() {
  const now = Date.now();
  return {
    id: "notepad-plus-plus-portable",
    name: "Notepad++ Portable",
    provider: "wine",
    wineCommand: "wine",
    exePath: "",
    workingDirectory: "",
    winePrefixPath: "",
    arguments: [],
    env: {},
    downloadUrl:
      "https://github.com/notepad-plus-plus/notepad-plus-plus/releases/download/v8.9.6.4/npp.8.9.6.4.portable.x64.zip",
    setupHint:
      "Download the portable zip, unzip it, then set Executable path to the extracted notepad++.exe.",
    createdAtUnixMs: now,
    updatedAtUnixMs: now
  };
}

function createSevenZipTemplate() {
  const now = Date.now();
  return {
    id: "7zip-installer",
    name: "7-Zip Installer",
    provider: "wine",
    wineCommand: "wine",
    exePath: "",
    workingDirectory: "",
    winePrefixPath: "",
    arguments: [],
    env: {},
    downloadUrl: "https://www.7-zip.org/a/7z2602-x64.exe",
    setupHint:
      "Download the Windows x64 installer and set Executable path to the downloaded .exe.",
    createdAtUnixMs: now,
    updatedAtUnixMs: now
  };
}

async function readProfiles() {
  await ensureStorage();
  const text = await fsp.readFile(PROFILES_PATH, "utf8");
  const parsed = JSON.parse(text);
  const profiles = Array.isArray(parsed) ? parsed.map(normalizeProfile) : [];
  if (isLegacyWarcraftOnlyProfileSet(profiles)) {
    const defaults = createDefaultProfiles();
    await writeProfiles(defaults);
    return defaults;
  }
  return profiles;
}

async function writeProfiles(profiles) {
  const tmp = `${PROFILES_PATH}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(profiles, null, 2) + "\n", "utf8");
  await fsp.rename(tmp, PROFILES_PATH);
}

function normalizeProfile(input) {
  return {
    id: stringValue(input.id) || profileId(input.name),
    name: stringValue(input.name) || "Untitled App",
    provider: "wine",
    wineCommand: stringValue(input.wineCommand) || "wine",
    exePath: stringValue(input.exePath),
    workingDirectory: stringValue(input.workingDirectory),
    winePrefixPath: stringValue(input.winePrefixPath),
    arguments: arrayOfStrings(input.arguments),
    env: objectOfStrings(input.env),
    downloadUrl: stringValue(input.downloadUrl),
    setupHint: stringValue(input.setupHint),
    createdAtUnixMs: numberValue(input.createdAtUnixMs) || Date.now(),
    updatedAtUnixMs: numberValue(input.updatedAtUnixMs) || Date.now()
  };
}

function isLegacyWarcraftOnlyProfileSet(profiles) {
  return (
    profiles.length === 1 &&
    profiles[0].id === "warcraft-iii-template" &&
    profiles[0].exePath === ""
  );
}

function profileId(name) {
  const base = stringValue(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || `profile-${crypto.randomUUID()}`;
}

function stringValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function numberValue(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function arrayOfStrings(value) {
  return Array.isArray(value)
    ? value.map((item) => String(item)).filter((item) => item.length > 0)
    : [];
}

function objectOfStrings(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string") {
      out[key] = item;
    }
  }
  return out;
}

async function listSessions() {
  return [...sessions.values()].map(snapshotSession);
}

function snapshotSession(session) {
  return {
    id: session.id,
    profileId: session.profile.id,
    profileName: session.profile.name,
    status: session.status,
    pid: session.child?.pid || null,
    startedAtUnixMs: session.startedAtUnixMs,
    stoppedAtUnixMs: session.stoppedAtUnixMs || null,
    lastError: session.lastError || null,
    logPath: session.logPath
  };
}

async function startSession(profileIdToStart) {
  const profiles = await readProfiles();
  const profile = profiles.find((item) => item.id === profileIdToStart);
  if (!profile) {
    throw httpError(404, "profile_not_found", "Profile was not found.");
  }
  validateLaunchProfile(profile);

  const sessionId = `winapp-${crypto.randomUUID()}`;
  const logPath = path.join(SESSION_LOG_DIR, `${sessionId}.log`);
  const logStream = fs.createWriteStream(logPath, { flags: "a" });
  const env = {
    ...process.env,
    ...profile.env
  };
  if (profile.winePrefixPath) {
    env.WINEPREFIX = profile.winePrefixPath;
  }

  const cwd =
    profile.workingDirectory || path.dirname(profile.exePath) || DATA_DIR;
  const command = profile.wineCommand || "wine";
  const args = [profile.exePath, ...profile.arguments];
  const session = {
    id: sessionId,
    profile,
    status: "launching",
    child: null,
    startedAtUnixMs: Date.now(),
    stoppedAtUnixMs: null,
    lastError: null,
    logPath,
    logStream
  };
  sessions.set(sessionId, session);
  logStream.write(`# Windows App Launcher session ${sessionId}\n`);
  logStream.write(`# Command: ${command} ${args.map(shellQuote).join(" ")}\n`);
  logStream.write(`# Cwd: ${cwd}\n\n`);

  const child = spawn(command, args, {
    cwd,
    detached: process.platform !== "win32",
    env,
    stdio: ["ignore", "pipe", "pipe"]
  });
  session.child = child;

  child.stdout.on("data", (chunk) => logStream.write(chunk));
  child.stderr.on("data", (chunk) => logStream.write(chunk));
  child.on("spawn", () => {
    session.status = "running";
  });
  child.on("error", (error) => {
    session.status = "failed";
    session.lastError = error.message;
    session.stoppedAtUnixMs = Date.now();
    logStream.write(`\n# Failed to start: ${error.message}\n`);
    logStream.end();
  });
  child.on("exit", (code, signal) => {
    if (session.status !== "failed" && session.status !== "stopped") {
      session.status = code === 0 ? "stopped" : "failed";
      if (code !== 0) {
        session.lastError = `Process exited with code ${code ?? "unknown"}${signal ? ` and signal ${signal}` : ""}`;
      }
    }
    session.stoppedAtUnixMs = Date.now();
    logStream.write(`\n# Process exited: code=${code ?? ""} signal=${signal ?? ""}\n`);
    logStream.end();
  });

  return snapshotSession(session);
}

function shellQuote(value) {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(value)) {
    return value;
  }
  return JSON.stringify(value);
}

function validateLaunchProfile(profile) {
  if (profile.provider !== "wine") {
    throw httpError(400, "unsupported_provider", "Only Wine profiles are supported.");
  }
  if (!profile.exePath) {
    throw httpError(400, "missing_exe_path", "Executable path is required.");
  }
  if (!fs.existsSync(profile.exePath)) {
    throw httpError(400, "exe_not_found", "Executable path does not exist.");
  }
  if (profile.workingDirectory && !fs.existsSync(profile.workingDirectory)) {
    throw httpError(400, "working_directory_not_found", "Working directory does not exist.");
  }
  if (profile.winePrefixPath && !fs.existsSync(profile.winePrefixPath)) {
    throw httpError(400, "wine_prefix_not_found", "Wine prefix path does not exist.");
  }
}

async function stopSession(sessionId) {
  const session = sessions.get(sessionId);
  if (!session) {
    throw httpError(404, "session_not_found", "Session was not found.");
  }
  if (!session.child || session.stoppedAtUnixMs) {
    session.status = "stopped";
    session.stoppedAtUnixMs = session.stoppedAtUnixMs || Date.now();
    return snapshotSession(session);
  }
  session.status = "stopped";
  try {
    if (process.platform !== "win32" && session.child.pid) {
      process.kill(-session.child.pid, "SIGTERM");
    } else {
      session.child.kill("SIGTERM");
    }
  } catch (error) {
    session.lastError = error.message;
    session.child.kill("SIGKILL");
  }
  return snapshotSession(session);
}

async function restartSession(sessionId) {
  const session = sessions.get(sessionId);
  if (!session) {
    throw httpError(404, "session_not_found", "Session was not found.");
  }
  const profileIdToStart = session.profile.id;
  await stopSession(sessionId);
  return startSession(profileIdToStart);
}

function wineDiagnostics() {
  const result = spawnSync("wine", ["--version"], {
    encoding: "utf8",
    env: process.env,
    timeout: 5000
  });
  const stdout = typeof result.stdout === "string" ? result.stdout : "";
  const stderr = typeof result.stderr === "string" ? result.stderr : "";
  return {
    available: result.status === 0,
    command: "wine",
    version: result.status === 0 ? stdout.trim() : "",
    stderr: stderr.trim(),
    error: result.error ? result.error.message : null,
    reasonCode:
      result.error && result.error.code === "ENOENT" ? "not_found" : null,
    userMessage:
      result.status === 0
        ? `Wine is available: ${stdout.trim()}`
        : "Wine is not installed or is not on PATH. Install Wine, then reload this app and check again.",
    installCommand: WINE_INSTALL_COMMAND,
    installHint: `macOS Homebrew: ${WINE_INSTALL_COMMAND}`
  };
}

function httpError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
    if (Buffer.concat(chunks).length > 1024 * 1024) {
      throw httpError(413, "payload_too_large", "Request body is too large.");
    }
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text) {
    return {};
  }
  return JSON.parse(text);
}

async function sendJson(response, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  response.end(body);
}

async function sendStatic(response, pathname) {
  if (pathname === "/icon.svg") {
    const data = await fsp.readFile(path.join(PACKAGE_DIR, "icon.svg"));
    response.writeHead(200, {
      "content-type": "image/svg+xml",
      "cache-control": "no-store"
    });
    response.end(data);
    return;
  }
  const relativePath = pathname === "/" ? "index.html" : pathname.slice(1);
  const safePath = path.normalize(relativePath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(PUBLIC_DIR, safePath);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    throw httpError(404, "not_found", "Not found.");
  }
  const data = await fsp.readFile(filePath);
  response.writeHead(200, {
    "content-type": contentType(filePath),
    "cache-control": "no-store"
  });
  response.end(data);
}

function contentType(filePath) {
  switch (path.extname(filePath)) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".js":
      return "text/javascript; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    default:
      return "application/octet-stream";
  }
}

async function route(request, response) {
  const url = new URL(request.url, `http://${HOST}:${PORT}`);
  const pathname = url.pathname;
  if (request.method === "GET" && pathname === "/healthz") {
    return sendJson(response, 200, { ok: true });
  }
  if (request.method === "GET" && pathname === "/api/profiles") {
    return sendJson(response, 200, { profiles: await readProfiles() });
  }
  if (request.method === "POST" && pathname === "/api/profiles") {
    const profiles = await readProfiles();
    const profile = normalizeProfile({
      ...(await readBody(request)),
      id: crypto.randomUUID(),
      createdAtUnixMs: Date.now(),
      updatedAtUnixMs: Date.now()
    });
    profiles.push(profile);
    await writeProfiles(profiles);
    return sendJson(response, 201, { profile });
  }
  const profileMatch = pathname.match(/^\/api\/profiles\/([^/]+)$/);
  if (profileMatch && request.method === "PUT") {
    const profiles = await readProfiles();
    const index = profiles.findIndex((item) => item.id === profileMatch[1]);
    if (index < 0) {
      throw httpError(404, "profile_not_found", "Profile was not found.");
    }
    const next = normalizeProfile({
      ...profiles[index],
      ...(await readBody(request)),
      id: profiles[index].id,
      createdAtUnixMs: profiles[index].createdAtUnixMs,
      updatedAtUnixMs: Date.now()
    });
    profiles[index] = next;
    await writeProfiles(profiles);
    return sendJson(response, 200, { profile: next });
  }
  if (profileMatch && request.method === "DELETE") {
    const profiles = await readProfiles();
    const next = profiles.filter((item) => item.id !== profileMatch[1]);
    await writeProfiles(next);
    return sendJson(response, 200, { deleted: next.length !== profiles.length });
  }
  if (request.method === "GET" && pathname === "/api/sessions") {
    return sendJson(response, 200, { sessions: await listSessions() });
  }
  if (request.method === "POST" && pathname === "/api/sessions") {
    const body = await readBody(request);
    return sendJson(response, 201, { session: await startSession(stringValue(body.profileId)) });
  }
  const stopMatch = pathname.match(/^\/api\/sessions\/([^/]+)\/stop$/);
  if (stopMatch && request.method === "POST") {
    return sendJson(response, 200, { session: await stopSession(stopMatch[1]) });
  }
  const restartMatch = pathname.match(/^\/api\/sessions\/([^/]+)\/restart$/);
  if (restartMatch && request.method === "POST") {
    return sendJson(response, 201, { session: await restartSession(restartMatch[1]) });
  }
  const logsMatch = pathname.match(/^\/api\/sessions\/([^/]+)\/logs$/);
  if (logsMatch && request.method === "GET") {
    const session = sessions.get(logsMatch[1]);
    if (!session) {
      throw httpError(404, "session_not_found", "Session was not found.");
    }
    let text = "";
    try {
      text = await fsp.readFile(session.logPath, "utf8");
    } catch {
      text = "";
    }
    return sendJson(response, 200, { session: snapshotSession(session), text });
  }
  if (request.method === "POST" && pathname === "/api/diagnostics/wine") {
    return sendJson(response, 200, { wine: wineDiagnostics() });
  }
  if (request.method === "GET") {
    return sendStatic(response, pathname);
  }
  throw httpError(404, "not_found", "Not found.");
}

const server = http.createServer((request, response) => {
  route(request, response).catch((error) => {
    const status = error.status || 500;
    sendJson(response, status, {
      error: {
        code: error.code || "internal_error",
        message: error.message || "Internal error"
      }
    });
  });
});

ensureStorage()
  .then(() => {
    server.listen(PORT, HOST, () => {
      console.log(`Windows App Launcher listening on http://${HOST}:${PORT}`);
    });
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

process.on("SIGTERM", () => {
  for (const session of sessions.values()) {
    if (session.child && !session.stoppedAtUnixMs) {
      try {
        if (process.platform !== "win32" && session.child.pid) {
          process.kill(-session.child.pid, "SIGTERM");
        } else {
          session.child.kill("SIGTERM");
        }
      } catch {
        // Process may already be gone.
      }
    }
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
});
