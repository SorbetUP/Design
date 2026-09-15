const DEFAULT_LOCAL_URL = 'http://localhost:3000';
const profileKey = 'onlook-desktop-connection-profile';

const state = { mode: 'offline', profile: null };
const tauri = window.__TAURI__;
const invoke = (command, args) => tauri?.core?.invoke ? tauri.core.invoke(command, args) : Promise.resolve(null);

const form = document.querySelector('#connection-form');
const serverUrl = document.querySelector('#server-url');
const accountEmail = document.querySelector('#account-email');
const rememberEmail = document.querySelector('#remember-email');
const status = document.querySelector('#form-status');
const submitLabel = document.querySelector('#submit-label');
const urlLabel = document.querySelector('label[for="server-url"]');
const urlHint = document.querySelector('#url-hint');
const serverFields = document.querySelector('.server-fields');
const clearProfile = document.querySelector('#clear-profile');
const modeButtons = [...document.querySelectorAll('.mode-button')];

function setStatus(message = '', type = '') {
  status.textContent = message;
  status.className = `form-status${type ? ` ${type}` : ''}`;
}

function localProfile() {
  try {
    return JSON.parse(localStorage.getItem(profileKey) || 'null');
  } catch {
    return null;
  }
}

async function loadProfile() {
  state.profile = await invoke('load_connection_profile').catch(() => null) || localProfile();
  if (!state.profile) return;
  serverUrl.value = state.profile.serverUrl || DEFAULT_LOCAL_URL;
  accountEmail.value = state.profile.accountEmail || '';
  rememberEmail.checked = Boolean(state.profile.rememberEmail);
  setMode(state.profile.mode === 'server' ? 'server' : 'offline');
  clearProfile.hidden = false;
}

async function saveProfile() {
  const profile = {
    mode: state.mode,
    serverUrl: serverUrl.value.trim(),
    accountEmail: rememberEmail.checked ? (accountEmail.value.trim() || null) : null,
    rememberEmail: rememberEmail.checked,
  };
  localStorage.setItem(profileKey, JSON.stringify(profile));
  await invoke('save_connection_profile', { profile }).catch(() => undefined);
  clearProfile.hidden = false;
}

async function normalizeUrl(value) {
  const candidate = value.trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s]+$/i.test(candidate)) {
    throw new Error('Enter a valid HTTP or HTTPS server URL.');
  }
  return await invoke('normalize_server_url', { serverUrl: candidate }).catch(() => candidate);
}

function setMode(mode) {
  state.mode = mode;
  const isServer = mode === 'server';
  modeButtons.forEach((button) => {
    const active = button.dataset.mode === mode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  });
  serverFields.hidden = !isServer;
  urlLabel.textContent = isServer ? 'Server URL or IP address' : 'Local app address';
  urlHint.textContent = isServer ? 'Example: https://design.company.com or http://192.168.1.20:3000' : 'Start the local Onlook web app, then open it here.';
  submitLabel.textContent = isServer ? 'Continue to server login' : 'Open local workspace';
  serverUrl.value = isServer && serverUrl.value === DEFAULT_LOCAL_URL ? 'http://localhost:3000' : serverUrl.value;
}

modeButtons.forEach((button) => button.addEventListener('click', () => setMode(button.dataset.mode)));

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  setStatus('Checking connection details…');
  try {
    const target = await normalizeUrl(serverUrl.value);
    serverUrl.value = target;
    if (rememberEmail.checked) {
      await saveProfile();
    } else {
      localStorage.removeItem(profileKey);
      await invoke('clear_connection_profile').catch(() => undefined);
    }

    if (state.mode === 'offline') {
      setStatus('Opening your local workspace…', 'success');
      window.location.assign(`${target}/projects?offline=1`);
      return;
    }

    const params = new URLSearchParams({ desktop: '1', returnUrl: '/projects' });
    if (accountEmail.value.trim()) params.set('email', accountEmail.value.trim());
    setStatus('Opening the secure server login…', 'success');
    window.location.assign(`${target}/login?${params.toString()}`);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : 'Unable to open this workspace.', 'error');
  }
});

clearProfile.addEventListener('click', async () => {
  localStorage.removeItem(profileKey);
  await invoke('clear_connection_profile').catch(() => undefined);
  state.profile = null;
  serverUrl.value = DEFAULT_LOCAL_URL;
  accountEmail.value = '';
  rememberEmail.checked = false;
  clearProfile.hidden = true;
  setMode('offline');
  setStatus('Saved connection cleared.', 'success');
});

setMode('offline');
loadProfile();
