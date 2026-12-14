import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, markPublished } from './history-cli.mjs';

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
    .trim() || 'this object';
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
  return String(num);
}

export function buildEnglishCaption(manifest, config) {
  const objName = cleanObjectLabel(manifest.englishName || manifest.name || 'this object');
  const aAn = articleFor(objName);
  const aAnPhrase = aAn ? `${aAn} ${objName}` : objName;
  const maxCuts = Math.max(...(manifest.rounds || [1000])).toLocaleString('en-US');
  const compactCubes = formatCompactCubes(manifest.maxCubes);
  const handle = manifest.handle || config.brand?.handle || '@atomslice3d';
  const hashtags = (config.publishing?.hashtags || [
    '#oddlysatisfying',
    '#asmr',
    '#3dart',
    '#satisfying',
    '#3danimation',
  ])
    .slice(0, 5)
    .join(' ');

  const hash = [...objName].reduce((a, c) => a + c.charCodeAt(0), 0);
  const hooks = [
    `Did you guess what's inside ${aAn ? 'this ' : ''}${objName} before 0:04? 👀🔪`,
    `Wait… did it actually hit 1,000 cuts or 999 on ${aAn ? 'this ' : ''}${objName}? 🤯🎧`,
    `LIKE if ${aAn ? 'this ' : ''}${objName} fooled you ❤️ | COMMENT 1–10 if that crunch hit 💬👇`,
    `10 → ${maxCuts} cuts on ${aAnPhrase} = ${compactCubes} micro-cubes 🤯🔊`,
  ];
  const hook = hooks[hash % hooks.length];

  const ctas = [
    `Repost this if the 1,000-cut crunch satisfied your brain 🔁🔥 + drop your next object below! 👇`,
    `Comment 999 or 1,000 if you counted the cuts 👀👇 Send to a friend who needs this ↗️`,
    `Comment ONE character or animal to slice next — top liked comment gets rendered next! 👇🔥`,
    `Did you guess the inside BEFORE 0:04? Comment YES or NO + repost for Part 2! 🔁👇`,
  ];
  const cta = ctas[(hash + 1) % ctas.length];

  // 100% pure native entertainment caption — ZERO "YouTube" competitor mentions or "link in bio" promo triggers!
  return `${hook}\n\n${cta}\n\n${hashtags}`;
}

export function buildFacebookCaption(manifest) {
  const objName = manifest.englishName || manifest.name || 'Impossible Object';
  const aAn = articleFor(objName);
  const maxCuts = Math.max(...(manifest.rounds || [1000])).toLocaleString('en-US');
  const compactCubes = formatCompactCubes(manifest.maxCubes);
  const cubesInfo = compactCubes ? ` (${compactCubes} Micro-Cubes)` : '';
  const hash = [...objName].reduce((a, c) => a + c.charCodeAt(0), 0);

  const hooks = [
    `10 → ${maxCuts} Cuts on ${aAn} ${objName}${cubesInfo} 🤯🔊 Wait for the final 1,000-cut crunch!`,
    `Slicing ${aAn} ${objName} ${maxCuts} Times!${cubesInfo} 🔪✨ Oddly Satisfying 3D ASMR`,
    `Wait until you see the inside of this ${objName} at ${maxCuts} cuts! 😳🍰 60 FPS 3D ASMR`,
  ];
  const hook = hooks[hash % hooks.length];

  const prompts = [
    `Rate that 1,000-cut collapse 1–10 below! Follow for daily 60 FPS slices 👇`,
    `What object should we slice 1,000 times next? Top comment wins! 👇`,
  ];
  const prompt = prompts[(hash + 1) % prompts.length];

  return {
    title: `10 → ${maxCuts} Cuts on ${aAn} ${objName}!${cubesInfo} 🤯`.slice(0, 100),
    description: `${hook}\n\n${prompt}\n\n#OddlySatisfying #ASMR #Satisfying #3DAnimation #Infiniteslice`,
  };
}

export function buildInstagramFirstComment(manifest) {
  const objName = cleanObjectLabel(manifest.englishName || manifest.name || 'this');
  const hash = [...objName].reduce((a, c) => a + c.charCodeAt(0), 0);
  const prompts = [
    `Be honest: did it hit 1,000 cuts or 999?! 👀 Count closely & comment below — top comment picks tomorrow's 3D slice! 👇🔪`,
    `Did you guess what was inside this ${objName} BEFORE 0:04?! 🤯 Comment YES or NO + repost if that crunch hit 🔁🔥`,
    `Vote right now 👇 ❤️ LIKE = best 3D crunch this week | 💬 COMMENT = next object/character to slice! 🎧`,
  ];
  return prompts[hash % prompts.length];
}

async function uploadToCloudinary(videoPath) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET;
  if (!cloudName || !uploadPreset) return null;

  const fileBuf = fs.readFileSync(videoPath);
  const form = new FormData();
  form.append('file', new Blob([fileBuf], { type: 'video/mp4' }), path.basename(videoPath));
  form.append('upload_preset', uploadPreset);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/video/upload`, {
    method: 'POST',
    body: form,
  });
  const json = await res.json();
  if (!res.ok || !json.secure_url) {
    throw new Error(`Cloudinary upload failed: ${JSON.stringify(json)}`);
  }
  return json.secure_url;
}

async function publishViaN8n(videoPath, manifest, caption) {
  const webhookUrl = process.env.N8N_WEBHOOK_URL;
  if (!webhookUrl) throw new Error('N8N_WEBHOOK_URL is not set in .env');

  const fileBuf = fs.readFileSync(videoPath);
  const form = new FormData();
  form.append('video', new Blob([fileBuf], { type: 'video/mp4' }), path.basename(videoPath));
  form.append('metadata', JSON.stringify({ ...manifest, caption }));

  const res = await fetch(webhookUrl, { method: 'POST', body: form });
  const text = await res.text();
  if (!res.ok) throw new Error(`n8n webhook failed (${res.status}): ${text.slice(0, 400)}`);
  return { provider: 'n8n', status: res.status, response: text.slice(0, 400) };
}

function resolveInstagramAuthConfig() {
  const token = (process.env.IG_ACCESS_TOKEN || '').trim();
  if (!token) {
    throw new Error('IG_ACCESS_TOKEN must be set in .env / GitHub Secrets for Instagram publishing.');
  }
  const isIgLogin = token.startsWith('IG');
  const apiBase = (process.env.IG_API_BASE || (isIgLogin ? 'https://graph.instagram.com/v21.0' : 'https://graph.facebook.com/v21.0')).replace(/\/$/, '');
  return { token, isIgLogin, apiBase };
}

async function resolveInstagramUserId({ token, isIgLogin, apiBase }) {
  let igUserId = (process.env.IG_USER_ID || '').trim();
  if (!igUserId) {
    if (isIgLogin) {
      const meRes = await fetch(`${apiBase}/me?fields=user_id,id,username&access_token=${encodeURIComponent(token)}`);
      const meJson = await meRes.json();
      if (!meRes.ok) {
        throw new Error(`Failed to resolve IG_USER_ID via /me: ${JSON.stringify(meJson)}`);
      }
      igUserId = meJson.user_id || meJson.id || 'me';
      console.log(`[publish] Auto-resolved Instagram account: @${meJson.username || 'unknown'} (id: ${igUserId})`);
    } else {
      throw new Error('IG_USER_ID must be set in .env / GitHub Secrets when using a Facebook Graph (EAA...) token.');
    }
  }
  return igUserId;
}

/**
 * Shared Instagram container uploader + status poller + media_publish (used for both REELS and STORIES).
 */
async function uploadAndPublishInstagramContainer({
  apiBase,
  igUserId,
  token,
  mediaType,
  videoPath,
  videoUrl = null,
  extraParams = {},
  logTag = 'publish',
}) {
  let creationId = null;
  let resolvedUrl = videoUrl;

  if (resolvedUrl) {
    console.log(`[${logTag}] Creating ${mediaType} container on ${apiBase} via public video_url...`);
    const createParams = new URLSearchParams({
      media_type: mediaType,
      video_url: resolvedUrl,
      ...extraParams,
      access_token: token,
    });
    const createRes = await fetch(`${apiBase}/${igUserId}/media?${createParams}`, { method: 'POST' });
    const createJson = await createRes.json();
    if (!createRes.ok || !createJson.id) {
      throw new Error(`Meta Graph ${mediaType} container error: ${JSON.stringify(createJson)}`);
    }
    creationId = createJson.id;
  } else {
    const fileBuf = fs.readFileSync(videoPath);
    let lastUpErr = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      console.log(`[${logTag}] Creating ${mediaType} resumable container on ${apiBase} (attempt ${attempt}/3)...`);
      const createParams = new URLSearchParams({
        media_type: mediaType,
        upload_type: 'resumable',
        ...extraParams,
        access_token: token,
      });
      const createRes = await fetch(`${apiBase}/${igUserId}/media?${createParams}`, { method: 'POST' });
      const createJson = await createRes.json();
      if (!createRes.ok || !createJson.id || !createJson.uri) {
        lastUpErr = new Error(
          `Meta resumable ${mediaType} container init failed: ${JSON.stringify(createJson)}`
        );
        if (attempt < 3) {
          console.warn(`[${logTag}] Container init warning (attempt ${attempt}/3): ${lastUpErr.message.slice(0, 200)} — retrying in 6s...`);
          await new Promise((r) => setTimeout(r, 6000));
          continue;
        }
        throw lastUpErr;
      }
      creationId = createJson.id;
      const uploadUri = createJson.uri;
      console.log(`[${logTag}] Streaming ${(fileBuf.length / (1024 * 1024)).toFixed(2)} MB binary to ${uploadUri}...`);
      const upRes = await fetch(uploadUri, {
        method: 'POST',
        headers: {
          Authorization: `OAuth ${token}`,
          offset: '0',
          file_size: String(fileBuf.length),
          'Content-Type': 'application/octet-stream',
        },
        body: fileBuf,
      });
      const upText = await upRes.text();
      if (upRes.ok) {
        console.log(`[${logTag}] Binary upload accepted: ${upText.slice(0, 160)}`);
        resolvedUrl = uploadUri;
        lastUpErr = null;
        break;
      }
      lastUpErr = new Error(`Meta binary rupload failed (${upRes.status}): ${upText.slice(0, 400)}`);
      if (attempt < 3) {
        console.warn(`[${logTag}] Transient rupload error (attempt ${attempt}/3): ${lastUpErr.message} — retrying fresh container in 8s...`);
        await new Promise((r) => setTimeout(r, 8000));
      }
    }
    if (lastUpErr) throw lastUpErr;
  }

  let status = 'IN_PROGRESS';
  for (let i = 0; i < 48; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const pollRes = await fetch(
      `${apiBase}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(token)}`
    );
    const pollJson = await pollRes.json();
    status = pollJson.status_code || 'UNKNOWN';
    console.log(`[${logTag}] IG ${mediaType} container ${creationId} status: ${status}${pollJson.status ? ` (${pollJson.status})` : ''}`);
    if (status === 'FINISHED') break;
    if (status === 'ERROR' || status === 'EXPIRED') {
      throw new Error(`IG ${mediaType} container failed with status: ${status} (${JSON.stringify(pollJson)})`);
    }
  }
  if (status !== 'FINISHED') {
    throw new Error(`Timed out waiting for IG ${mediaType} container ${creationId} (last status: ${status})`);
  }

  const pubParams = new URLSearchParams({
    creation_id: creationId,
    access_token: token,
  });
  const pubRes = await fetch(`${apiBase}/${igUserId}/media_publish?${pubParams}`, { method: 'POST' });
  const pubJson = await pubRes.json();
  if (!pubRes.ok || !pubJson.id) {
    throw new Error(`Meta Graph ${mediaType} media_publish error: ${JSON.stringify(pubJson)}`);
  }

  return { creationId, mediaId: pubJson.id, videoUrl: resolvedUrl };
}

async function publishViaMetaGraph(videoPath, manifest, caption) {
  const { token, isIgLogin, apiBase } = resolveInstagramAuthConfig();
  const igUserId = await resolveInstagramUserId({ token, isIgLogin, apiBase });

  const cdnUrl = process.env.PUBLIC_VIDEO_BASE_URL
    ? `${process.env.PUBLIC_VIDEO_BASE_URL.replace(/\/$/, '')}/${path.basename(videoPath)}`
    : await uploadToCloudinary(videoPath);

  // Pick a vibrant mid-slice cover frame (~3.5s on 12.6s loops, right when Round 1/2 opens the colorful solid interior!)
  const thumbOffsetMs = Math.round(
    Math.min(4800, Math.max(2600, Number(manifest.durationSec || 12.6) * 280))
  );

  const { creationId, mediaId, videoUrl } = await uploadAndPublishInstagramContainer({
    apiBase,
    igUserId,
    token,
    mediaType: 'REELS',
    videoPath,
    videoUrl: cdnUrl,
    extraParams: {
      caption,
      share_to_feed: 'true',
      thumb_offset: String(thumbOffsetMs),
    },
    logTag: 'publish',
  });

  // 4. Auto-post an engaging conversation-starter 1st comment (breaks the "0 comments" dead-zone!)
  let firstCommentId = null;
  try {
    const commentText = buildInstagramFirstComment(manifest);
    const cRes = await fetch(`${apiBase}/${mediaId}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        message: commentText,
        access_token: token,
      }),
    });
    const cJson = await cRes.json();
    if (cRes.ok && cJson.id) {
      firstCommentId = cJson.id;
      console.log(`[publish] Auto-posted 1st engagement comment on Reel ${mediaId} (commentId=${firstCommentId})`);
    } else {
      console.warn(`[publish] 1st comment warning: ${JSON.stringify(cJson).slice(0, 200)}`);
    }
  } catch (cErr) {
    console.warn(`[publish] 1st comment skipped: ${cErr.message}`);
  }

  return { provider: isIgLogin ? 'instagram-api' : 'meta-graph', creationId, mediaId, videoUrl, cdnUrl, firstCommentId };
}

/**
 * Publishes the short 9:16 MP4 directly to Instagram Stories (media_type=STORIES).
 */
export async function publishInstagramStory({ videoPath, cdnUrl = null } = {}) {
  const { token, isIgLogin, apiBase } = resolveInstagramAuthConfig();
  const igUserId = await resolveInstagramUserId({ token, isIgLogin, apiBase });
  const res = await uploadAndPublishInstagramContainer({
    apiBase,
    igUserId,
    token,
    mediaType: 'STORIES',
    videoPath,
    videoUrl: cdnUrl,
    extraParams: {},
    logTag: 'publish-ig-story',
  });
  console.log(`[publish-ig-story] Instagram Story PUBLISHED! mediaId=${res.mediaId}`);
  return { status: 'published', mediaId: res.mediaId, creationId: res.creationId };
}

/**
 * Resolves the linked Facebook Page ID + Page Access Token for simultaneous Facebook Reels publishing.
 * Supports either explicit FB_PAGE_ID + FB_PAGE_ACCESS_TOKEN env/secrets OR automatic discovery from
 * IG_ACCESS_TOKEN when it has pages_show_list + pages_manage_posts permissions.
 */
async function resolveFacebookPageCredentials() {
  const explicitId = (process.env.FB_PAGE_ID || '').trim();
  const explicitToken = (process.env.FB_PAGE_ACCESS_TOKEN || '').trim();
  if (explicitId && explicitToken) {
    return { pageId: explicitId, pageToken: explicitToken, pageName: explicitId };
  }

  const userToken = (process.env.IG_ACCESS_TOKEN || '').trim();
  if (!userToken || userToken.startsWith('IGAA') || userToken.startsWith('IGQ')) {
    return null;
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,instagram_business_account{id}&access_token=${encodeURIComponent(userToken)}`
    );
    const json = await res.json();
    const pages = Array.isArray(json.data) ? json.data : [];
    if (pages.length === 0) return null;

    const targetIgId = (process.env.IG_USER_ID || '').trim();
    const matched =
      (explicitId && pages.find((p) => p.id === explicitId)) ||
      (targetIgId && pages.find((p) => p.instagram_business_account?.id === targetIgId)) ||
      pages[0];

    if (matched?.id && matched?.access_token) {
      return { pageId: matched.id, pageToken: matched.access_token, pageName: matched.name || matched.id };
    }
  } catch (err) {
    console.warn(`[publish-fb] Page auto-discovery skipped: ${err.message}`);
  }
  return null;
}

/**
 * Shared 3-phase Facebook Page video uploader (used by both /{page-id}/video_reels and /{page-id}/video_stories).
 */
async function uploadFacebookThreePhaseVideo({ pageId, pageToken, pageName, edge, fileBuf, finishExtras = {}, logTag = 'publish-fb' }) {
  const apiBase = 'https://graph.facebook.com/v21.0';
  let videoId = null;
  let lastErr = null;

  for (let attempt = 1; attempt <= 3; attempt++) {
    console.log(`[${logTag}] Starting ${edge} upload to "${pageName}" (${pageId}) (attempt ${attempt}/3)...`);
    const startRes = await fetch(`${apiBase}/${pageId}/${edge}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        upload_phase: 'start',
        access_token: pageToken,
      }),
    });
    const startJson = await startRes.json();
    if (!startRes.ok || !startJson.video_id || !startJson.upload_url) {
      lastErr = new Error(`FB ${edge} start failed (${startRes.status}): ${JSON.stringify(startJson).slice(0, 320)}`);
      if (attempt < 3) {
        console.warn(`[${logTag}] ${lastErr.message} — retrying in 6s...`);
        await new Promise((r) => setTimeout(r, 6000));
        continue;
      }
      throw lastErr;
    }

    videoId = startJson.video_id;
    const uploadUrl = startJson.upload_url;

    console.log(`[${logTag}] Streaming ${(fileBuf.length / (1024 * 1024)).toFixed(2)} MB to Facebook ${edge} (${videoId})...`);
    const upRes = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `OAuth ${pageToken}`,
        offset: '0',
        file_size: String(fileBuf.length),
        'Content-Type': 'application/octet-stream',
      },
      body: fileBuf,
    });
    const upText = await upRes.text();
    if (!upRes.ok) {
      lastErr = new Error(`FB ${edge} rupload failed (${upRes.status}): ${upText.slice(0, 320)}`);
      if (attempt < 3) {
        console.warn(`[${logTag}] ${lastErr.message} — retrying fresh session in 8s...`);
        await new Promise((r) => setTimeout(r, 8000));
        continue;
      }
      throw lastErr;
    }

    const finishRes = await fetch(`${apiBase}/${pageId}/${edge}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        upload_phase: 'finish',
        video_id: videoId,
        ...finishExtras,
        access_token: pageToken,
      }),
    });
    const finishJson = await finishRes.json();
    if (!finishRes.ok || finishJson.error) {
      lastErr = new Error(`FB ${edge} finish failed (${finishRes.status}): ${JSON.stringify(finishJson).slice(0, 320)}`);
      if (attempt < 3) {
        console.warn(`[${logTag}] ${lastErr.message} — retrying in 8s...`);
        await new Promise((r) => setTimeout(r, 8000));
        continue;
      }
      throw lastErr;
    }

    return { videoId, postId: finishJson.post_id || null, finishJson, apiBase };
  }
  throw lastErr || new Error(`Facebook ${edge} upload failed`);
}

/**
 * Publishes the exact same 9:16 MP4 directly to the linked Facebook Page as a native Facebook Reel
 * using Meta's official 3-phase /{page-id}/video_reels API (start -> rupload -> finish).
 */
export async function publishFacebookReel({ videoPath, manifest = {}, caption, title }) {
  const creds = await resolveFacebookPageCredentials();
  if (!creds) {
    console.log(
      '[publish-fb] Skipped Facebook Page cross-post (add pages_show_list + pages_manage_posts to your Meta token, or set FB_PAGE_ID + FB_PAGE_ACCESS_TOKEN).'
    );
    return { status: 'skipped' };
  }

  const fbMeta = buildFacebookCaption(manifest);
  const fbDescription = caption || fbMeta.description;
  const fbTitle = title || fbMeta.title;

  const { pageId, pageToken, pageName } = creds;
  const fileBuf = fs.readFileSync(videoPath);
  const finishExtras = { video_state: 'PUBLISHED', description: fbDescription };
  if (fbTitle) finishExtras.title = fbTitle;

  const { videoId, postId, apiBase } = await uploadFacebookThreePhaseVideo({
    pageId,
    pageToken,
    pageName,
    edge: 'video_reels',
    fileBuf,
    finishExtras,
    logTag: 'publish-fb',
  });

  let permalinkUrl = null;
  try {
    const infoRes = await fetch(`${apiBase}/${videoId}?fields=permalink_url&access_token=${encodeURIComponent(pageToken)}`);
    const infoJson = await infoRes.json();
    if (infoJson.permalink_url) permalinkUrl = `https://www.facebook.com${infoJson.permalink_url}`;
  } catch {}

  let firstCommentId = null;
  const commentTarget = postId || videoId;
  try {
    const fbCommentText = buildInstagramFirstComment(manifest);
    const cRes = await fetch(`${apiBase}/${commentTarget}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        message: fbCommentText,
        access_token: pageToken,
      }),
    });
    const cJson = await cRes.json();
    if (cRes.ok && cJson.id) {
      firstCommentId = cJson.id;
      console.log(`[publish-fb] Auto-posted 1st engagement comment on FB Reel (${firstCommentId})`);
    }
  } catch (cErr) {
    console.warn(`[publish-fb] 1st comment skipped: ${cErr.message}`);
  }

  console.log(`[publish-fb] Facebook Page Reel PUBLISHED on "${pageName}"! videoId=${videoId}${permalinkUrl ? ` (${permalinkUrl})` : ''}`);
  return { status: 'published', pageId, pageName, videoId, postId, permalinkUrl, firstCommentId };
}

/**
 * Publishes the short 9:16 MP4 directly to the linked Facebook Page Video Stories (/{page-id}/video_stories).
 */
export async function publishFacebookStory({ videoPath }) {
  const creds = await resolveFacebookPageCredentials();
  if (!creds) return { status: 'skipped' };

  const { pageId, pageToken, pageName } = creds;
  const fileBuf = fs.readFileSync(videoPath);
  const { videoId, postId } = await uploadFacebookThreePhaseVideo({
    pageId,
    pageToken,
    pageName,
    edge: 'video_stories',
    fileBuf,
    finishExtras: {},
    logTag: 'publish-fb-story',
  });

  console.log(`[publish-fb-story] Facebook Page Story PUBLISHED on "${pageName}"! videoId=${videoId}${postId ? ` postId=${postId}` : ''}`);
  return { status: 'published', pageId, pageName, videoId, postId };
}

export async function publishReel({ videoPath, manifestPath, dryRun = false, captionOverride, crosspostFacebook = true, publishStories = process.env.DISABLE_STORIES !== 'true' } = {}) {
  loadDotEnv();
  const cfg = loadConfig();
  const absVideo = path.resolve(ROOT, videoPath);
  if (!fs.existsSync(absVideo)) {
    throw new Error(`Video file not found: ${absVideo}`);
  }

  const autoManifest = manifestPath
    ? path.resolve(ROOT, manifestPath)
    : absVideo.replace(/\.mp4$/i, '.json');
  const manifest = fs.existsSync(autoManifest)
    ? JSON.parse(fs.readFileSync(autoManifest, 'utf8'))
    : { videoFile: path.relative(ROOT, absVideo), englishName: path.basename(absVideo, '.mp4') };

  const caption = captionOverride || buildEnglishCaption(manifest, cfg);
  const fbMeta = buildFacebookCaption(manifest);
  if (!dryRun && !process.env.N8N_WEBHOOK_URL && !process.env.IG_ACCESS_TOKEN) {
    throw new Error(
      'Publishing failed: neither IG_ACCESS_TOKEN nor N8N_WEBHOOK_URL is set. ' +
      'Make sure IG_ACCESS_TOKEN is saved under GitHub Settings -> Secrets and variables -> Actions -> Repository secrets.'
    );
  }
  const mode = dryRun ? 'dry-run' : (process.env.N8N_WEBHOOK_URL ? 'n8n' : 'meta-graph');

  if (mode === 'dry-run') {
    console.log('\n[publish] === DRY-RUN PREVIEW (No credentials configured or --dry-run set) ===');
    console.log(`Video:   ${absVideo} (${(fs.statSync(absVideo).size / (1024 * 1024)).toFixed(2)} MB)`);
    console.log(`IG Caption:\n---\n${caption}\n---`);
    console.log(`FB Title:   ${fbMeta.title}`);
    console.log(`FB Caption:\n---\n${fbMeta.description}\n---`);
    console.log(`Stories: ${publishStories ? 'Instagram Story + Facebook Page Story (same 9:16 clip)' : 'disabled'}`);
    console.log('To publish live, add N8N_WEBHOOK_URL or IG_USER_ID + IG_ACCESS_TOKEN to .env.\n');
    return { provider: 'dry-run', caption, fbMeta, publishStories, videoPath: absVideo };
  }

  const result = mode === 'n8n'
    ? await publishViaN8n(absVideo, manifest, caption)
    : await publishViaMetaGraph(absVideo, manifest, caption);

  // Also publish to Instagram Stories automatically when enabled
  let igStory = null;
  if (publishStories && mode === 'meta-graph') {
    try {
      igStory = await publishInstagramStory({ videoPath: absVideo, cdnUrl: result.cdnUrl || null });
    } catch (stErr) {
      console.warn(`[publish-ig-story] Instagram Story warning (Reel succeeded): ${stErr.message}`);
      igStory = { status: 'error', error: stErr.message };
    }
  }

  // Automatically cross-post the exact same Reel + Story to the linked Facebook Page (when FB permissions/token are present)
  let facebook = null;
  let fbStory = null;
  if (crosspostFacebook && mode === 'meta-graph') {
    try {
      facebook = await publishFacebookReel({
        videoPath: absVideo,
        manifest,
        caption: captionOverride || fbMeta.description,
        title: fbMeta.title,
      });
    } catch (fbErr) {
      console.error(`[publish-fb] Facebook Page cross-post warning (IG post succeeded): ${fbErr.message}`);
      facebook = { status: 'error', error: fbErr.message };
    }
    if (publishStories) {
      try {
        fbStory = await publishFacebookStory({ videoPath: absVideo });
      } catch (fbStErr) {
        console.warn(`[publish-fb-story] Facebook Story warning (Reel succeeded): ${fbStErr.message}`);
        fbStory = { status: 'error', error: fbStErr.message };
      }
    }
  }

  markPublished(manifest.videoFile || absVideo, { ...result, igStory, facebook, fbStory, caption });
  console.log(`[publish] Published successfully via ${result.provider}!`, { ...result, igStory, fbStory });
  return { ...result, igStory, facebook, fbStory, caption };
}

// CLI entrypoint
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const getFlag = (name, def) => {
    const idx = args.indexOf(`--${name}`);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : def;
  };
  const videoPath = getFlag('video', null);
  if (!videoPath) {
    console.error('Usage: node scripts/publish-reels.mjs --video output/<file>.mp4 [--dry-run] [--caption "..."]');
    process.exit(1);
  }
  publishReel({
    videoPath,
    dryRun: args.includes('--dry-run'),
    captionOverride: getFlag('caption', undefined),
  }).catch((err) => {
    console.error('[publish] ERROR:', err.message);
    process.exit(1);
  });
}
