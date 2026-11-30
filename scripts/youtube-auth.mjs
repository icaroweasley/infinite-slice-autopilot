import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');
const REDIRECT_URI = 'http://localhost';
const SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
].join(' ');

function loadDotEnv() {
  if (!fs.existsSync(ENV_PATH)) return;
  for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq < 0) continue;
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[k]) process.env[k] = v;
  }
}

function upsertEnvVar(key, val) {
  let lines = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/) : [];
  let found = false;
  lines = lines.map((line) => {
    if (line.trim().startsWith(`${key}=`)) {
      found = true;
      return `${key}=${val}`;
    }
    return line;
  });
  if (!found) lines.push(`${key}=${val}`);
  fs.writeFileSync(ENV_PATH, lines.join('\n').replace(/\n*$/, '\n'), 'utf8');
}

function extractCode(input) {
  const s = String(input || '').trim();
  if (!s) return '';
  if (s.startsWith('http://') || s.startsWith('https://')) {
    try {
      const u = new URL(s);
      const code = u.searchParams.get('code');
      if (code) return code;
    } catch {}
  }
  const m = s.match(/(?:^|[?&])code=([^&\s]+)/);
  if (m) return decodeURIComponent(m[1]);
  return decodeURIComponent(s);
}

async function main() {
  loadDotEnv();
  const args = process.argv.slice(2);
  const getArg = (name) => {
    const idx = args.indexOf(`--${name}`);
    return idx >= 0 ? args[idx + 1] : null;
  };

  const clientId = process.env.YT_CLIENT_ID;
  const clientSecret = process.env.YT_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    console.error('Missing YT_CLIENT_ID or YT_CLIENT_SECRET in .env');
    process.exit(1);
  }

  let codeArg = getArg('code');
  if (!codeArg) {
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', REDIRECT_URI);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', SCOPES);
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent');

    console.log('\n=== YouTube OAuth 2.0 Re-Authorization ===\n');
    console.log('Open this URL in your browser and authorize your YouTube account:\n');
    console.log(authUrl.toString());
    console.log('\nAfter approving, the browser redirects to http://localhost/?code=... (page cannot load — that is normal!).');
    console.log('Copy the FULL URL from the browser address bar and pass `--code "<url>"` or paste below:\n');

    if (args.includes('--url-only')) return;

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      codeArg = await rl.question('Paste full callback URL or code: ');
    } finally {
      rl.close();
    }
  }

  const code = extractCode(codeArg);
  if (!code) throw new Error('Empty authorization code.');

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: 'authorization_code',
      redirect_uri: REDIRECT_URI,
    }),
  });
  const json = await res.json();
  if (!res.ok || !json.refresh_token) {
    throw new Error(`YouTube OAuth token exchange failed (${res.status}): ${JSON.stringify(json)}`);
  }

  upsertEnvVar('YT_REFRESH_TOKEN', json.refresh_token);

  const chRes = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
    headers: { Authorization: `Bearer ${json.access_token}` },
  });
  const ch = await chRes.json();
  const item = ch.items?.[0];
  console.log('\n[youtube-auth] SUCCESS! Saved fresh YT_REFRESH_TOKEN to .env.');
  console.log('[youtube-auth] Channel:', item?.snippet?.title || 'Unknown', '| ID:', item?.id || 'N/A');
  console.log('\nIMPORTANT: Copy YT_REFRESH_TOKEN from .env into GitHub Actions Secrets too!');
}

main().catch((err) => {
  console.error('[youtube-auth] FATAL:', err.message);
  process.exit(1);
});
