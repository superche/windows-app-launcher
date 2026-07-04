const state = {
  profiles: [],
  sessions: [],
  selectedProfileId: null,
  selectedSessionId: null,
  selectedSessionLogText: "",
  lastWineFailure: null
};

const el = {
  profileList: document.querySelector("#profileList"),
  profileForm: document.querySelector("#profileForm"),
  profileTitle: document.querySelector("#profileTitle"),
  profileStatus: document.querySelector("#profileStatus"),
  newProfile: document.querySelector("#newProfile"),
  deleteProfile: document.querySelector("#deleteProfile"),
  runProfile: document.querySelector("#runProfile"),
  checkWine: document.querySelector("#checkWine"),
  sessionList: document.querySelector("#sessionList"),
  refreshSessions: document.querySelector("#refreshSessions"),
  logTitle: document.querySelector("#logTitle"),
  logActions: document.querySelector("#logActions"),
  logOutput: document.querySelector("#logOutput")
};

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(options.headers || {})
    }
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || `Request failed: ${response.status}`);
  }
  return data;
}

async function load() {
  const [profiles, sessions] = await Promise.all([
    api("/api/profiles"),
    api("/api/sessions")
  ]);
  state.profiles = profiles.profiles;
  state.sessions = sessions.sessions;
  if (!state.selectedProfileId && state.profiles.length > 0) {
    state.selectedProfileId = state.profiles[0].id;
  }
  render();
}

function selectedProfile() {
  return state.profiles.find((profile) => profile.id === state.selectedProfileId) || null;
}

function selectedSession() {
  return state.sessions.find((session) => session.id === state.selectedSessionId) || null;
}

function profileFormElement(name) {
  return el.profileForm.elements[name];
}

function render() {
  renderProfiles();
  renderForm();
  renderSessions();
  renderLogActions();
}

function renderProfiles() {
  el.profileList.innerHTML = "";
  for (const profile of state.profiles) {
    const button = document.createElement("button");
    button.className = "profile-item";
    button.type = "button";
    button.dataset.active = String(profile.id === state.selectedProfileId);
    button.innerHTML = `
      <strong>${escapeHtml(profile.name)}</strong>
      <span>${escapeHtml(profile.exePath || "No executable selected")}</span>
      ${profile.downloadUrl ? `<span>Download available</span>` : ""}
    `;
    button.addEventListener("click", () => {
      state.selectedProfileId = profile.id;
      state.lastWineFailure = null;
      render();
    });
    el.profileList.append(button);
  }
}

function renderForm() {
  const profile = selectedProfile();
  el.profileTitle.textContent = profile ? profile.name : "Profile";
  el.profileStatus.innerHTML = profile
    ? profileStatusHtml(profile)
    : "Create a profile to start.";
  el.profileForm.name.value = profile?.name || "";
  profileFormElement("wineCommand").value = profile?.wineCommand || "wine";
  profileFormElement("exePath").value = profile?.exePath || "";
  profileFormElement("workingDirectory").value = profile?.workingDirectory || "";
  profileFormElement("winePrefixPath").value = profile?.winePrefixPath || "";
  profileFormElement("arguments").value = (profile?.arguments || []).join(" ");
  profileFormElement("env").value = Object.entries(profile?.env || {})
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  el.deleteProfile.disabled = !profile;
  el.runProfile.disabled = !profile;
}

function renderSessions() {
  el.sessionList.innerHTML = "";
  if (state.sessions.length === 0) {
    const empty = document.createElement("div");
    empty.className = "session-item";
    empty.innerHTML = "<span>No sessions yet.</span>";
    el.sessionList.append(empty);
    return;
  }
  for (const session of state.sessions) {
    const item = document.createElement("div");
    item.className = "session-item";
    item.innerHTML = `
      <div>
        <strong>${escapeHtml(session.profileName)}</strong>
        <span>pid ${session.pid || "-"} · ${new Date(session.startedAtUnixMs).toLocaleString()}</span>
        ${session.lastError ? `<span>${escapeHtml(session.lastError)}</span>` : ""}
      </div>
      <div class="session-actions">
        <span class="status ${escapeHtml(session.status)}">${escapeHtml(session.status)}</span>
        <button class="button secondary" data-action="logs" type="button">Log</button>
        <button class="button secondary" data-action="stop" type="button">Stop</button>
        <button class="button secondary" data-action="restart" type="button">Restart</button>
      </div>
    `;
    item.querySelector('[data-action="logs"]').addEventListener("click", () =>
      showLog(session.id)
    );
    item.querySelector('[data-action="stop"]').addEventListener("click", async () => {
      await api(`/api/sessions/${session.id}/stop`, { method: "POST" });
      await load();
    });
    item.querySelector('[data-action="restart"]').addEventListener("click", async () => {
      await api(`/api/sessions/${session.id}/restart`, { method: "POST" });
      await load();
    });
    el.sessionList.append(item);
  }
}

function formPayload() {
  const env = {};
  for (const line of profileFormElement("env").value.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const index = trimmed.indexOf("=");
    if (index > 0) {
      env[trimmed.slice(0, index)] = trimmed.slice(index + 1);
    }
  }
  return {
    name: profileFormElement("name").value,
    wineCommand: profileFormElement("wineCommand").value || "wine",
    exePath: profileFormElement("exePath").value,
    workingDirectory: profileFormElement("workingDirectory").value,
    winePrefixPath: profileFormElement("winePrefixPath").value,
    arguments: splitArgs(profileFormElement("arguments").value),
    env
  };
}

function profileStatusHtml(profile) {
  const lines = [];
  lines.push(escapeHtml(profile.exePath || "Add the executable path before running."));
  if (profile.setupHint) {
    lines.push(escapeHtml(profile.setupHint));
  }
  if (profile.downloadUrl) {
    lines.push(
      `<a href="${escapeAttribute(profile.downloadUrl)}" target="_blank" rel="noreferrer">Download example app</a>`
    );
  }
  return lines.join("<br>");
}

function wineFailureStatusHtml(wine) {
  const lines = [
    escapeHtml(wine.userMessage),
    escapeHtml(wine.installHint || ""),
    wine.error ? `Detail: ${escapeHtml(wine.error)}` : ""
  ].filter(Boolean);
  return `${lines.join("<br>")}
    <span class="inline-help-actions">
      <button class="button compact" data-wine-install-terminal type="button">Open Tutti Terminal</button>
    </span>`;
}

function splitArgs(text) {
  return text
    .match(/(?:[^\s"]+|"[^"]*")+/g)
    ?.map((item) => item.replace(/^"|"$/g, ""))
    .filter(Boolean) || [];
}

function dirname(filePath) {
  const normalized = String(filePath || "").replaceAll("\\", "/");
  const index = normalized.lastIndexOf("/");
  return index > 0 ? filePath.slice(0, index) : "";
}

function selectedPath(selection) {
  if (!selection) return "";
  if (Array.isArray(selection)) {
    return selectedPath(selection[0]);
  }
  return typeof selection.path === "string" ? selection.path : "";
}

async function pickFilePath() {
  const files = window.tuttiExternal?.files;
  if (typeof files?.select !== "function") {
    throw new Error("File selection is available only inside Tutti Desktop.");
  }
  return selectedPath(await files.select({ multiple: false }));
}

async function pickDirectoryPath() {
  const userProjects = window.tuttiExternal?.userProjects;
  if (typeof userProjects?.selectDirectory !== "function") {
    throw new Error("Folder selection is available only inside Tutti Desktop.");
  }
  return selectedPath(await userProjects.selectDirectory());
}

async function pickProfilePath(fieldName) {
  const value =
    fieldName === "exePath" ? await pickFilePath() : await pickDirectoryPath();
  if (!value) return;
  profileFormElement(fieldName).value = value;
  if (fieldName === "exePath" && !profileFormElement("workingDirectory").value) {
    profileFormElement("workingDirectory").value = dirname(value);
  }
}

async function showLog(sessionId) {
  const result = await api(`/api/sessions/${sessionId}/logs`);
  state.selectedSessionId = sessionId;
  state.selectedSessionLogText = result.text || "";
  if (result.session) {
    upsertSession(result.session);
    renderSessions();
  }
  el.logTitle.textContent = sessionId;
  el.logOutput.textContent = state.selectedSessionLogText || "No log output.";
  renderLogActions();
}

function upsertSession(session) {
  const index = state.sessions.findIndex((candidate) => candidate.id === session.id);
  if (index >= 0) {
    state.sessions[index] = session;
    return;
  }
  state.sessions.unshift(session);
}

function renderLogActions() {
  el.logActions.innerHTML = `
    <button class="button compact" data-agent-log-help data-provider="codex" type="button">Ask Codex</button>
    <button class="button compact" data-agent-log-help data-provider="claude-code" type="button">Ask Claude Code</button>
  `;
}

async function openWineInstallTerminal() {
  const workspace = window.tuttiExternal?.workspace;
  const command =
    state.lastWineFailure?.installCommand || "brew install --cask wine-stable";
  if (typeof workspace?.openFeature !== "function") {
    throw new Error(
      "Open this app inside Tutti Desktop to open a Tutti terminal."
    );
  }
  await workspace.openFeature({
    feature: "terminal",
    initialInput: command
  });
  el.profileStatus.insertAdjacentHTML(
    "beforeend",
    `<br>Opened Tutti terminal with this command ready to run: ${escapeHtml(command)}`
  );
}

async function openAgentLogHelp(provider) {
  const workspace = window.tuttiExternal?.workspace;
  if (typeof workspace?.openFeature !== "function") {
    throw new Error(
      "Open this app inside Tutti Desktop to ask an agent for session log help."
    );
  }
  await workspace.openFeature({
    feature: "agent-chat",
    provider,
    draftPrompt: buildSessionLogPrompt()
  });
}

function buildSessionLogPrompt() {
  const session = selectedSession();
  const profile =
    state.profiles.find((candidate) => candidate.id === session?.profileId) ||
    selectedProfile();
  const logText = state.selectedSessionLogText || "No log output was captured.";
  const lines = [
    "Help me analyze this Windows app session log from the Tutti Windows App Launcher.",
    "",
    "Context:",
    "- The launcher runs Windows .exe files through Wine.",
    `- Session ID: ${session?.id || "No session selected"}`,
    `- Session status: ${session?.status || "No session selected"}`,
    `- Last error: ${session?.lastError || "No lastError recorded."}`,
    `- Profile: ${profile?.name || session?.profileName || "Unknown"}`,
    `- Executable path: ${profile?.exePath || "Unknown"}`,
    `- Working directory: ${profile?.workingDirectory || "Auto / executable folder"}`,
    `- Wine command: ${profile?.wineCommand || "wine"}`,
    `- Wine prefix path: ${profile?.winePrefixPath || "Wine default"}`,
    `- Arguments: ${(profile?.arguments || []).join(" ") || "None"}`,
    "",
    "Launch log:",
    "````text",
    limitPromptLog(logText),
    "````",
    "",
    "Please summarize what happened, call out any errors or risks, and tell me exactly what to change in the profile, Wine setup, prefix, files, or command line if anything needs fixing. Do not modify this launcher source code unless I explicitly ask."
  ];
  return lines.join("\n");
}

function limitPromptLog(text) {
  const limit = 12000;
  if (text.length <= limit) {
    return text;
  }
  return `${text.slice(0, 4000)}\n\n... log truncated ...\n\n${text.slice(-8000)}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("'", "&#39;");
}

el.newProfile.addEventListener("click", async () => {
  const result = await api("/api/profiles", {
    method: "POST",
    body: JSON.stringify({
      name: "New Windows App",
      wineCommand: "wine",
      exePath: "",
      workingDirectory: "",
      winePrefixPath: "",
      arguments: [],
      env: {}
    })
  });
  state.selectedProfileId = result.profile.id;
  await load();
});

el.profileForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const profile = selectedProfile();
  if (!profile) return;
  await api(`/api/profiles/${profile.id}`, {
    method: "PUT",
    body: JSON.stringify(formPayload())
  });
  await load();
});

el.profileForm.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("[data-pick-path]");
  if (!(button instanceof HTMLButtonElement)) return;
  const fieldName = button.dataset.pickPath;
  if (
    fieldName !== "exePath" &&
    fieldName !== "workingDirectory" &&
    fieldName !== "winePrefixPath"
  ) {
    return;
  }
  pickProfilePath(fieldName).catch((error) => {
    el.profileStatus.textContent = error.message;
  });
});

el.deleteProfile.addEventListener("click", async () => {
  const profile = selectedProfile();
  if (!profile) return;
  await api(`/api/profiles/${profile.id}`, { method: "DELETE" });
  state.selectedProfileId = null;
  await load();
});

el.runProfile.addEventListener("click", async () => {
  const profile = selectedProfile();
  if (!profile) return;
  const result = await api("/api/sessions", {
    method: "POST",
    body: JSON.stringify({ profileId: profile.id })
  });
  state.selectedSessionId = result.session.id;
  await load();
  await showLog(result.session.id);
});

el.checkWine.addEventListener("click", async () => {
  const result = await api("/api/diagnostics/wine", { method: "POST" });
  const wine = result.wine;
  state.lastWineFailure = wine.available ? null : wine;
  el.profileStatus.innerHTML = wine.available
    ? escapeHtml(wine.userMessage)
    : wineFailureStatusHtml(wine);
});

el.refreshSessions.addEventListener("click", load);

el.profileStatus.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("[data-wine-install-terminal]");
  if (!(button instanceof HTMLButtonElement)) return;
  openWineInstallTerminal().catch((error) => {
    el.profileStatus.insertAdjacentHTML("beforeend", `<br>${escapeHtml(error.message)}`);
  });
});

el.logActions.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("[data-agent-log-help]");
  if (!(button instanceof HTMLButtonElement)) return;
  const provider = button.dataset.provider;
  if (provider !== "codex" && provider !== "claude-code") return;
  openAgentLogHelp(provider).catch((error) => {
    el.logTitle.textContent = error.message;
  });
});

load().catch((error) => {
  el.profileStatus.textContent = error.message;
});
