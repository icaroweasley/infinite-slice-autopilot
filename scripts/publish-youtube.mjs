import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './history-cli.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

function cleanObjectLabel(raw) {
  return String(raw || '')
    .trim()
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b(l\s+p|lp|small|medium|large)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:a|an|the)\s+/i, '')
    .trim() || 'Mystery Object';
}

function sanitizeYouTubeTags(rawTags) {
  const seen = new Set();
  const out = [];
  let totalChars = 0;
  for (const raw of Array.isArray(rawTags) ? rawTags : []) {
    const cleaned = String(raw || '')
      .replace(/[^a-zA-Z0-9\s\-_]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 26)
      .trim();
    if (cleaned.length < 2) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    const cost = cleaned.includes(' ') ? cleaned.length + 3 : cleaned.length + 1;
    if (totalChars + cost > 420) break;
    seen.add(key);
    out.push(cleaned);
    totalChars += cost;
    if (out.length >= 22) break;
  }
  return out;
}

function isNamedCharacter(phrase) {
  return /\b(mario|luigi|yoshi|sonic|goku|shrek|pikachu|spongebob|freddy|steve|batman|deadpool|zelda|kirby|peach|bowser)\b/i.test(phrase);
}

function articleFor(phrase) {
  const clean = cleanObjectLabel(phrase);
  if (isNamedCharacter(clean)) return '';
  if (/^(uni|use|ufo|uka|eu)/i.test(clean)) return 'a';
  return /^[aeiou8]/i.test(clean) ? 'an' : 'a';
}

function formatCompactCubes(n) {
  const num = Number(n || 0);
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${Math.round(num / 1_000)}K`;
  return '';
}

function formatSpelledCubes(n) {
  const num = Number(n || 0);
  if (num >= 1_000_000) return `${Math.max(1, Math.round(num / 1_000_000))} Million Cubes`;
  if (num >= 1_000) return `${Math.max(1, Math.round(num / 1_000))}K Cubes`;
  return 'Micro Cubes';
}

function emojiForObject(name) {
  const s = String(name || '').toLowerCase();
  if (/apple/.test(s)) return '🍎';
  if (/watermelon/.test(s)) return '🍉';
  if (/strawberry|berry/.test(s)) return '🍓';
  if (/banana/.test(s)) return '🍌';
  if (/lemon/.test(s)) return '🍋';
  if (/orange|peach/.test(s)) return '🍊';
  if (/pineapple/.test(s)) return '🍍';
  if (/grape/.test(s)) return '🍇';
  if (/pizza/.test(s)) return '🍕';
  if (/burger|hamburger/.test(s)) return '🍔';
  if (/fries/.test(s)) return '🍟';
  if (/hot.?dog/.test(s)) return '🌭';
  if (/cake|pie|donut|croissant|cookie/.test(s)) return '🍰';
  if (/headset|mario|yoshi|luigi|nintendo|console|game/.test(s)) return '🎮';
  if (/robot|android/.test(s)) return '🤖';
  if (/dragon|dino|triceratops/.test(s)) return '🦖';
  if (/shark|whale|fish/.test(s)) return '🦈';
  if (/skull/.test(s)) return '💀';
  if (/cat/.test(s)) return '🐱';
  if (/dog/.test(s)) return '🐶';
  if (/duck/.test(s)) return '🦆';
  if (/plush|bear/.test(s)) return '🧸';
  if (/treasure|gold|crown|coin/.test(s)) return '🪙';
  if (/rocket|astro|moon|space|apollo|mars/.test(s)) return '🚀';
  return '✨';
}

export function buildYouTubeMetadata(manifest, config) {
  const objName = cleanObjectLabel(manifest.englishName || manifest.name || 'Impossible Object');
  const aAn = articleFor(objName);
  const aAnPhrase = aAn ? `${aAn} ${objName}` : objName;
  const maxCuts = Math.max(...(manifest.rounds || [1000])).toLocaleString('en-US');
  const compactCubes = formatCompactCubes(manifest.maxCubes);
  const spelledCubes = formatSpelledCubes(manifest.maxCubes);
  const objEmoji = emojiForObject(objName);
  const objTag = objName.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const fandomTag = /mario|yoshi|luigi/.test(objTag)
    ? '#nintendo #supermario'
    : /thor|hulk|avengers/.test(objTag)
    ? '#marvel #avengers'
    : /dragon|dino|triceratops/.test(objTag)
    ? '#dinosaur #jurassic'
    : /apple|watermelon|strawberry|banana|burger|pizza|fries|cake/.test(objTag)
    ? '#fruit #food #cooking'
    : /robot|headset|laptop|console|android/.test(objTag)
    ? '#gaming #tech'
    : '#blender3d #kineticsand';

  // Mix high-retention progression titles with curiosity & comment-bait Shorts titles
  const titles = [
    `10 → ${maxCuts} Cuts on ${aAnPhrase}! ${compactCubes ? `${compactCubes} Cubes! ` : ''}${objEmoji}🤯 #Shorts`,
    `Wait for 1,000 Cuts on ${aAn ? 'This ' : ''}${objName}! (Rate 1–10 👇) ${objEmoji}🔪 #Shorts`,
    `Can You Guess What's Inside ${aAn ? 'This ' : ''}${objName}? 👀🔪 ${objEmoji} #Shorts`,
    `How Many Cuts to Turn ${aAnPhrase} Into ${spelledCubes}? ${objEmoji}🔪 #Shorts`,
  ];
  const hash = [...objName].reduce((a, c) => a + c.charCodeAt(0), 0);
  let title = titles[hash % titles.length];
  if (title.length > 100) {
    title = `10 → ${maxCuts} Cuts on ${aAnPhrase}! ${objEmoji}🔪 #Shorts`.slice(0, 100);
  }

  // Clean Shorts description: immediate 1-word poll / next-object trigger + fandom tags (ZERO external links!)
  const description = [
    `Rate this ${objName} crunch 1–10 👇 And comment who/what we should slice into 1,000 cubes next!`,
    ``,
    `🔪 Subscribe to @atomslice3d — top comment request gets sliced next!`,
    ``,
    `${objTag ? `#${objTag} ` : ''}${fandomTag} #satisfying #asmr #cutting #3danimation #oddlysatisfying #1000cuts #shorts`,
  ].join('\n');

  const tags = [
    'shorts',
    'youtube shorts',
    'oddly satisfying',
    'satisfying',
    'satisfying video',
    'asmr',
    'asmr slicing',
    'no talking asmr',
    '3d animation',
    '3d slicing',
    'how many cuts',
    'turn into dust',
    '1000 cuts',
    'kinetic sand',
    objName.toLowerCase(),
    'atomslice3d',
  ];

  const tiktokCaption = `How many cuts to turn ${aAn} ${objName} into ${spelledCubes.toLowerCase()}? ${objEmoji}🔪🤯 #${objTag || '3d'} #oddlysatisfying #asmr #satisfying #fyp`;

  return { title, description, tags, tiktokCaption };
}

/**
 * Method A: Upload-Post.com (Google-audited YouTube Shorts + optional TikTok API)
 * Requires: UPLOAD_POST_API_KEY and UPLOAD_POST_USER (profile username created in Upload-Post dashboard).
 * Optional: UPLOAD_POST_PLATFORMS (comma-separated, e.g. "youtube" or "youtube,tiktok"; default "youtube").
 */
async function publishViaUploadPost(videoPath, meta) {
  const apiKey = process.env.UPLOAD_POST_API_KEY;
  const user = process.env.UPLOAD_POST_USER;
  if (!apiKey || !user) return null;

  const platforms = (process.env.UPLOAD_POST_PLATFORMS || 'youtube')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  console.log(`[social] Uploading via Upload-Post API -> platforms=[${platforms.join(', ')}]...`);
  const fileBuf = fs.readFileSync(videoPath);
  const form = new FormData();
  form.append('user', user);
  for (const p of platforms) {
    form.append('platform[]', p);
  }
  form.append('title', meta.title);
  form.append('description', meta.description);
  form.append('privacyStatus', 'public');
  if (platforms.includes('tiktok')) {
    form.append('tiktok_title', meta.tiktokCaption);
    form.append('privacy_level', process.env.TIKTOK_PRIVACY_LEVEL || 'PUBLIC_TO_EVERYONE');
  }
  form.append('video', new Blob([fileBuf], { type: 'video/mp4' }), path.basename(videoPath));

  const res = await fetch('https://api.upload-post.com/api/upload', {
    method: 'POST',
    headers: { Authorization: `Apikey ${apiKey}` },
    body: form,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  if (!res.ok) {
    throw new Error(`Upload-Post failed (${res.status}): ${JSON.stringify(json)}`);
  }
  console.log('[social] Published via Upload-Post:', JSON.stringify(json));
  return { provider: 'upload-post', platforms, response: json };
}

/**
 * Method B: Official Google YouTube Data API v3 (OAuth 2.0 Refresh Token)
 * 100% free (10,000 quota units/day = 6 Shorts/day).
 * Note: New Google Cloud projects require submitting Google's free YouTube API Compliance Audit
 * (https://support.google.com/youtube/contact/yt_api_form) before uploads can be set to PUBLIC.
 */
function cleanEnvSecret(key) {
  let val = String(process.env[key] || '').trim();
  if (!val) return '';
  if (val.startsWith(`${key}=`)) val = val.slice(key.length + 1).trim();
  return val.replace(/^["']|["']$/g, '').trim();
}

async function getGoogleAccessToken() {
  const clientId = cleanEnvSecret('YT_CLIENT_ID');
  const clientSecret = cleanEnvSecret('YT_CLIENT_SECRET');
  const refreshToken = cleanEnvSecret('YT_REFRESH_TOKEN');
  if (!clientId || !clientSecret || !refreshToken) return null;

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const json = await res.json();
  if (!res.ok || !json.access_token) {
    const hints = `clientIdLen=${clientId.length}, endsWithGoogle=${clientId.endsWith('.apps.googleusercontent.com')}, secretStartsGOCSPX=${clientSecret.startsWith('GOCSPX-')}, refreshStarts1=${refreshToken.startsWith('1//')}`;
    throw new Error(`YouTube OAuth token refresh failed (${hints}): ${JSON.stringify(json)}`);
  }
  return json.access_token;
}

async function publishViaYouTubeDataApi(videoPath, meta, privacyStatus = 'public') {
  const accessToken = await getGoogleAccessToken();
  if (!accessToken) return null;

  const fileBuf = fs.readFileSync(videoPath);
  console.log(`[youtube] Starting official YouTube Data API v3 resumable upload (${(fileBuf.length / (1024 * 1024)).toFixed(1)} MB)...`);

  const snippet = {
    snippet: {
      title: meta.title,
      description: meta.description,
      tags: sanitizeYouTubeTags(meta.tags),
      categoryId: '24', // Entertainment
      defaultLanguage: 'en',
    },
    status: {
      privacyStatus,
      selfDeclaredMadeForKids: false,
    },
  };

  const initRes = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(fileBuf.length),
        'X-Upload-Content-Type': 'video/mp4',
      },
      body: JSON.stringify(snippet),
    }
  );

  if (!initRes.ok) {
    throw new Error(`YouTube resumable init failed (${initRes.status}): ${await initRes.text()}`);
  }

  const uploadUrl = initRes.headers.get('location');
  if (!uploadUrl) {
    throw new Error('YouTube resumable init returned no upload location header');
  }

  const upRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Length': String(fileBuf.length),
      'Content-Type': 'video/mp4',
    },
    body: fileBuf,
  });
  const upJson = await upRes.json();
  if (!upRes.ok || !upJson.id) {
    throw new Error(`YouTube binary upload failed (${upRes.status}): ${JSON.stringify(upJson)}`);
  }

  const url = `https://www.youtube.com/shorts/${upJson.id}`;
  console.log(`[youtube] Uploaded! Video ID: ${upJson.id} | Status: ${upJson.status?.privacyStatus} | URL: ${url}`);
  return { provider: 'youtube-api', videoId: upJson.id, privacyStatus: upJson.status?.privacyStatus, url };
}

/**
 * Sets a custom 1280x720 JPEG thumbnail on an uploaded YouTube video (non-fatal if channel lacks custom-thumb verification).
 */
export async function setYouTubeThumbnail(videoId, thumbnailPath, accessTokenOverride = null) {
  if (!thumbnailPath || !fs.existsSync(thumbnailPath)) return { set: false, reason: 'no thumbnail file' };
  const accessToken = accessTokenOverride || (await getGoogleAccessToken());
  if (!accessToken) return { set: false, reason: 'no access token' };

  const thumbBuf = fs.readFileSync(thumbnailPath);
  const res = await fetch(
    `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'image/jpeg',
        'Content-Length': String(thumbBuf.length),
      },
      body: thumbBuf,
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    console.warn(`[youtube] Custom thumbnail warning (${res.status}): ${errText.slice(0, 260)}`);
    return { set: false, status: res.status, error: errText.slice(0, 260) };
  }
  const json = await res.json();
  console.log(`[youtube] Custom 16:9 thumbnail applied to ${videoId}!`);
  return { set: true, items: json.items || [] };
}

/**
 * Chunked Resumable Upload for YouTube Long-Form Videos (10+ min, 150-500 MB MP4) + Custom Thumbnail.
 * Uses 16 MB chunks (multiple of 256 KB required by Google Resumable Upload API) with per-chunk retry.
 */
export async function publishYouTubeLongForm({
  videoPath,
  thumbnailPath = '',
  title,
  description,
  tags = [],
  privacyStatus = null,
  dryRun = false,
}) {
  loadDotEnv();
  const absVideo = path.isAbsolute(videoPath) ? videoPath : path.resolve(ROOT, videoPath);
  if (!fs.existsSync(absVideo)) {
    throw new Error(`Long-form video not found: ${absVideo}`);
  }

  const stat = fs.statSync(absVideo);
  const totalBytes = stat.size;
  const effectivePrivacy = privacyStatus || process.env.YT_PRIVACY_STATUS || 'public';
  const cleanTitle = String(title || '10 Minutes of Oddly Satisfying 3D Slicing ASMR').slice(0, 100);
  const cleanDesc = String(description || '').slice(0, 4950);
  const cleanTags = sanitizeYouTubeTags(tags);

  if (dryRun) {
    console.log(`\n[youtube-longform DRY-RUN] Would upload ${(totalBytes / 1048576).toFixed(1)} MB -> ${absVideo}`);
    console.log('Title:', cleanTitle);
    console.log('Thumbnail:', thumbnailPath || '(none)');
    console.log('Description:\n' + cleanDesc);
    return { provider: 'dry-run', title: cleanTitle, totalBytes };
  }

  const accessToken = await getGoogleAccessToken();
  if (!accessToken) {
    return { provider: 'skipped', reason: 'No YouTube OAuth credentials configured' };
  }

  console.log(
    `[youtube-longform] Initializing chunked resumable upload (${(totalBytes / 1048576).toFixed(1)} MB, privacy=${effectivePrivacy}, tags=${cleanTags.length})...`
  );

  const buildInitBody = (useTags) => JSON.stringify({
    snippet: {
      title: cleanTitle,
      description: cleanDesc,
      ...(useTags && useTags.length > 0 ? { tags: useTags } : {}),
      categoryId: '24', // Entertainment
      defaultLanguage: 'en',
    },
    status: {
      privacyStatus: effectivePrivacy,
      selfDeclaredMadeForKids: false,
    },
  });

  let initRes = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(totalBytes),
        'X-Upload-Content-Type': 'video/mp4',
      },
      body: buildInitBody(cleanTags),
    }
  );

  if (!initRes.ok) {
    const errText = await initRes.text();
    if (initRes.status === 400 && /invalidTags|keywords/i.test(errText)) {
      console.warn('[youtube-longform] YouTube rejected tags despite sanitization — retrying upload init without tags...');
      initRes = await fetch(
        'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Length': String(totalBytes),
            'X-Upload-Content-Type': 'video/mp4',
          },
          body: buildInitBody([]),
        }
      );
      if (!initRes.ok) {
        throw new Error(`YouTube long-form init failed (${initRes.status}): ${await initRes.text()}`);
      }
    } else {
      throw new Error(`YouTube long-form init failed (${initRes.status}): ${errText}`);
    }
  }
  const uploadUrl = initRes.headers.get('location');
  if (!uploadUrl) {
    throw new Error('YouTube long-form init returned no upload location header');
  }

  const CHUNK_SIZE = 16 * 1024 * 1024; // 16 MB (exact multiple of 256 KB)
  const fd = fs.openSync(absVideo, 'r');
  let offset = 0;
  let uploadedJson = null;

  try {
    let chunkIdx = 0;
    const totalChunks = Math.ceil(totalBytes / CHUNK_SIZE);
    while (offset < totalBytes) {
      chunkIdx++;
      const len = Math.min(CHUNK_SIZE, totalBytes - offset);
      const buf = Buffer.allocUnsafe(len);
      fs.readSync(fd, buf, 0, len, offset);
      const end = offset + len - 1;

      let ok = false;
      let lastErr = '';
      for (let attempt = 1; attempt <= 3; attempt++) {
        const res = await fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': 'video/mp4',
            'Content-Length': String(len),
            'Content-Range': `bytes ${offset}-${end}/${totalBytes}`,
          },
          body: buf,
        });

        if (res.status === 308) {
          console.log(`[youtube-longform] Chunk ${chunkIdx}/${totalChunks} accepted (${Math.round(((end + 1) / totalBytes) * 100)}%)`);
          ok = true;
          break;
        }
        if (res.status === 200 || res.status === 201) {
          uploadedJson = await res.json();
          console.log(`[youtube-longform] Final chunk ${chunkIdx}/${totalChunks} completed (100%)!`);
          ok = true;
          break;
        }
        lastErr = `HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`;
        console.warn(`[youtube-longform] Chunk ${chunkIdx} retry ${attempt}/3 after ${lastErr}`);
        await new Promise((r) => setTimeout(r, 4000 * attempt));
      }
      if (!ok) {
        throw new Error(`YouTube long-form chunk ${chunkIdx} failed after 3 retries: ${lastErr}`);
      }
      offset += len;
    }
  } finally {
    fs.closeSync(fd);
  }

  if (!uploadedJson?.id) {
    throw new Error('YouTube long-form upload finished without returning a video ID');
  }

  const videoId = uploadedJson.id;
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  console.log(`[youtube-longform] PUBLISHED! Video ID: ${videoId} | Status: ${uploadedJson.status?.privacyStatus} | URL: ${watchUrl}`);

  let thumbResult = { set: false };
  if (thumbnailPath && fs.existsSync(thumbnailPath)) {
    try {
      thumbResult = await setYouTubeThumbnail(videoId, thumbnailPath, accessToken);
    } catch (tErr) {
      console.warn('[youtube-longform] Thumbnail upload warning:', tErr.message);
    }
  }

  return {
    provider: 'youtube-api-longform',
    videoId,
    privacyStatus: uploadedJson.status?.privacyStatus,
    url: watchUrl,
    thumbnailSet: Boolean(thumbResult.set),
  };
}

export function hasYouTubeCredentials() {
  loadDotEnv();
  return Boolean(
    (process.env.UPLOAD_POST_API_KEY && process.env.UPLOAD_POST_USER) ||
    (process.env.YT_CLIENT_ID && process.env.YT_CLIENT_SECRET && process.env.YT_REFRESH_TOKEN)
  );
}

export async function publishYouTubeShort({ videoPath, manifest = {}, titleOverride, descriptionOverride, dryRun = false }) {
  loadDotEnv();
  const absVideo = path.isAbsolute(videoPath) ? videoPath : path.resolve(ROOT, videoPath);
  if (!fs.existsSync(absVideo)) {
    throw new Error(`Video not found: ${absVideo}`);
  }

  const cfg = loadConfig();
  const meta = buildYouTubeMetadata(manifest, cfg);
  if (titleOverride) meta.title = titleOverride.slice(0, 100);
  if (descriptionOverride) meta.description = descriptionOverride;

  if (dryRun) {
    console.log('\n[youtube DRY-RUN] Would upload Short:', absVideo);
    console.log('Title:', meta.title);
    console.log('Description:\n' + meta.description);
    return { provider: 'dry-run', meta };
  }

  // ALWAYS prefer Official Google YouTube Data API v3 (100% free & Google-approved!)
  if (process.env.YT_CLIENT_ID && process.env.YT_CLIENT_SECRET && process.env.YT_REFRESH_TOKEN) {
    return publishViaYouTubeDataApi(absVideo, meta, process.env.YT_PRIVACY_STATUS || 'public');
  }

  if (process.env.UPLOAD_POST_API_KEY && process.env.UPLOAD_POST_USER) {
    return publishViaUploadPost(absVideo, meta);
  }

  return { provider: 'skipped', reason: 'No YouTube credentials configured' };
}

// CLI execution
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const getArg = (name) => {
    const idx = args.indexOf(`--${name}`);
    return idx >= 0 ? args[idx + 1] : null;
  };
  const video = getArg('video');
  const dryRun = args.includes('--dry-run');
  if (!video) {
    console.error('Usage: node scripts/publish-youtube.mjs --video output/file.mp4 [--title "..."] [--dry-run]');
    process.exit(1);
  }
  publishYouTubeShort({
    videoPath: video,
    titleOverride: getArg('title'),
    descriptionOverride: getArg('description'),
    dryRun,
  }).catch((err) => {
    console.error('[youtube] ERROR:', err.message);
    process.exit(1);
  });
}
