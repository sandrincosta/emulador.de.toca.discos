// Toca Disco — processo principal do Electron
// Cuida da janela, do login no Spotify (OAuth PKCE com redirect em 127.0.0.1)
// e das chamadas à Web API do Spotify (renovando o token sozinho).

const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');

// Client ID padrão (opcional). Cada pessoa cola o seu na tela inicial, ou define
// a variável de ambiente TOCA_DISCO_CLIENT_ID antes de rodar o app.
const DEFAULT_CLIENT_ID = process.env.TOCA_DISCO_CLIENT_ID || '';
const REDIRECT_PORT = 8888;
const REDIRECT_URI = `http://127.0.0.1:${REDIRECT_PORT}/callback`;
const SCOPES = [
  'user-read-currently-playing',
  'user-read-playback-state',
  'user-modify-playback-state',
].join(' ');

// ---------- armazenamento simples (clientId + tokens) ----------
const storeFile = () => path.join(app.getPath('userData'), 'spotify.json');
let store = {};
function loadStore() {
  try { store = JSON.parse(fs.readFileSync(storeFile(), 'utf8')); } catch { store = {}; }
}
function saveStore() {
  fs.mkdirSync(path.dirname(storeFile()), { recursive: true });
  fs.writeFileSync(storeFile(), JSON.stringify(store, null, 2));
}

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function tokenRequest(params) {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error_description || data.error || `Erro ${res.status} no token`);
  return data;
}

function saveTokens(tok) {
  store.accessToken = tok.access_token;
  if (tok.refresh_token) store.refreshToken = tok.refresh_token;
  store.expiresAt = Date.now() + (tok.expires_in || 3600) * 1000;
  saveStore();
}

// ---------- login PKCE ----------
const CALLBACK_HTML = (ok, msg) => `<!doctype html><meta charset="utf-8"><title>Toca Disco</title>
<body style="background:#0b0b0c;color:#eee;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0">
<div style="text-align:center"><div style="font-size:48px">${ok ? '🎶' : '⚠️'}</div>
<h2>${ok ? 'Conectado ao Spotify!' : 'Não foi possível conectar'}</h2>
<p style="opacity:.7">${msg}</p></div></body>`;

let loginInProgress = null;

function login(clientId) {
  if (loginInProgress) return loginInProgress;
  loginInProgress = (async () => {
    const verifier = b64url(crypto.randomBytes(64));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));

    const authUrl = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: REDIRECT_URI,
      code_challenge_method: 'S256',
      code_challenge: challenge,
      scope: SCOPES,
      state,
    }).toString();

    const code = await new Promise((resolve, reject) => {
      let timer;
      const server = http.createServer((req, res) => {
        const url = new URL(req.url, REDIRECT_URI);
        if (url.pathname !== '/callback') { res.writeHead(404); res.end(); return; }
        const err = url.searchParams.get('error');
        const c = url.searchParams.get('code');
        const s = url.searchParams.get('state');
        const ok = !err && c && s === state;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(CALLBACK_HTML(ok, ok ? 'Pode fechar esta aba e voltar para o Toca Disco.' : (err || 'Resposta inválida.')));
        clearTimeout(timer);
        server.close();
        if (ok) resolve(c); else reject(new Error(err || 'Resposta inválida do Spotify'));
      });
      server.on('error', (e) => {
        clearTimeout(timer);
        reject(e.code === 'EADDRINUSE' ? new Error(`A porta ${REDIRECT_PORT} está em uso por outro programa.`) : e);
      });
      server.listen(REDIRECT_PORT, '127.0.0.1', () => shell.openExternal(authUrl));
      timer = setTimeout(() => { server.close(); reject(new Error('Tempo esgotado esperando o login.')); }, 5 * 60 * 1000);
    });

    const tok = await tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
      code_verifier: verifier,
    });
    store.clientId = clientId;
    saveTokens(tok);
    if (mainWindow) { mainWindow.show(); mainWindow.focus(); }
    return true;
  })().finally(() => { loginInProgress = null; });
  return loginInProgress;
}

let refreshing = null;
async function getAccessToken() {
  if (!store.refreshToken || !store.clientId) throw new Error('not_logged_in');
  if (store.accessToken && Date.now() < store.expiresAt - 60_000) return store.accessToken;
  if (!refreshing) {
    refreshing = tokenRequest({
      grant_type: 'refresh_token',
      refresh_token: store.refreshToken,
      client_id: store.clientId,
    }).then(saveTokens).finally(() => { refreshing = null; });
  }
  try {
    await refreshing;
  } catch (e) {
    // refresh token revogado/expirado: força novo login
    delete store.accessToken; delete store.refreshToken; saveStore();
    throw new Error('not_logged_in');
  }
  return store.accessToken;
}

async function spotifyApi(method, endpoint, body, retry = true) {
  let token;
  try { token = await getAccessToken(); } catch (e) { return { status: 401, error: e.message }; }
  const res = await fetch('https://api.spotify.com/v1' + endpoint, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && retry) {
    store.expiresAt = 0; // força refresh e tenta de novo uma vez
    return spotifyApi(method, endpoint, body, false);
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data, retryAfter: Number(res.headers.get('retry-after')) || 0 };
}

// ---------- janela ----------
let mainWindow;
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 760,
    minWidth: 980,
    minHeight: 600,
    backgroundColor: '#050506',
    title: 'Toca Disco',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
}

ipcMain.handle('auth:status', () => ({
  clientId: store.clientId || DEFAULT_CLIENT_ID,
  loggedIn: Boolean(store.refreshToken),
  redirectUri: REDIRECT_URI,
}));
ipcMain.handle('auth:login', async (_e, clientId) => {
  try { await login(String(clientId || '').trim()); return { ok: true }; }
  catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('auth:logout', () => {
  delete store.accessToken; delete store.refreshToken; delete store.expiresAt; saveStore();
  return true;
});
ipcMain.handle('spotify:api', (_e, method, endpoint, body) => {
  const allowed = ['GET', 'PUT', 'POST'];
  if (!allowed.includes(method) || typeof endpoint !== 'string' || !endpoint.startsWith('/me/player')) {
    return { status: 400, error: 'endpoint não permitido' };
  }
  return spotifyApi(method, endpoint, body).catch((e) => ({ status: 0, error: e.message }));
});
ipcMain.handle('open:external', (_e, url) => {
  if (typeof url === 'string' && url.startsWith('https://')) shell.openExternal(url);
});

app.whenReady().then(() => {
  loadStore();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
