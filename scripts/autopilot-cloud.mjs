import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderHeadlessVideo, capturePreFlightFrames } from './render-headless.mjs';
import { loadConfig, loadHistory, saveHistory, recordEntry } from './history-cli.mjs';
import { buildEnglishCaption, publishReel } from './publish-reels.mjs';
import { hasYouTubeCredentials, publishYouTubeShort } from './publish-youtube.mjs';
import { hasTikTokCredentials, publishTikTokVideo } from './publish-tiktok.mjs';
import {
  buildAntiRepeatIndex,
  checkRepetition,
  fetchLiveInstagramCaptions,
} from './anti-repeat.mjs';
import {
  getFresh3DModelCandidates,
  downloadModelToPublic,
  cleanupRuntimeModelDir,
} from './model-fetcher.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

const VALID_INTERIOR_STYLES = [
  'egg-yolk',
  'anatomy-bones',
  'wood-hollow',
  'wood-grain',
  'ceramic-hollow',
  'hotdog-sausage',
  'burger-layers',
  'salmon-fillet',
  'watermelon',
  'apple-flesh',
  'avocado-pit',
  'tomato-berry',
  'ceramic-liquid',
  'mech-steel',
  'stone-mineral',
  'tech-pcb',
  'clockwork',
  'treasure-gold',
  'baseball-core',
  'citrus-lemon',
  'citrus-lime',
  'banana',
  'pear-flesh',
  'onion-rings',
  'lychee-core',
  'sweet-potato',
  'ginger-root',
  'croissant-pastry',
  'cake-chocolate',
  'cake-carrot',
  'cake-rainbow',
  'amethyst-crystal',
  'marble-damascus',
  'galaxy-nebula',
  'magma-core',
  'matcha-cream',
];

const CLOUD_EN_CUTTERS = [
  'Mirror-polished Japanese chef knife with dark walnut handle',
  'Blue Damascus steel samurai katana with gold guard',
  '1000C glowing red-hot chef knife',
  'Solid 24k gold Chinese cleaver',
  'Neon purple plasma lightsaber',
  'Emerald green plasma lightsaber',
  'Cyan ice plasma lightsaber',
  'Luxury metallic black credit card with gold chip',
  'Translucent sapphire diamond crystal blade',
  'Rose pink crystal katana sword',
  'Copper-forged serrated precision saw',
  'Glowing lava magma cleaver',
  'Chrome steel pastry scraper blade',
  'Brushed titanium santoku knife with coral handle',
  'Ruby red glowing plasma katana',
  'Mint frosted crystal butcher cleaver',
];

const CLOUD_EN_SURFACES = [
  'Walnut and cherry end-grain butcher block board',
  'Deep emerald matte mineral slate slab',
  'Royal cobalt ceramic checkerboard tile cutting board',
  'Black obsidian terrazzo stone slab with gold chips',
  'Burgundy mahogany herringbone parquet cutting board',
  'Dark walnut wood and turquoise epoxy resin river board',
  'Deep amethyst honeycomb hex ceramic cutting slab',
  'Terracotta and warm cream ceramic checkerboard board',
  'Natural golden Japanese striped bamboo board',
  'Honey oak amber herringbone parquet cutting board',
  'Brushed copper metallic chef cutting slab',
  'Frosted mint ice glass slab with bright glow edge',
  'Sage green pastel Venetian terrazzo stone slab',
  'Charcoal matte slate stone with rose-gold flecks',
  'Maple wood and amethyst purple epoxy resin river board',
  'White Carrara travertine stone slab with mineral clouds',
];

const CLOUD_EN_ENVS = [
  'Warm fluted wood Japanese minimalist studio',
  'Pastel blush pink Parisian patisserie tile kitchen',
  'Mint sage Nordic daylight ceramic tile studio',
  'Deep midnight navy luxury hex mosaic boutique studio',
  'Warm terracotta sunset plaster atelier',
  'Cyberpunk violet neon brushed metal studio',
  'Dusty lavender architectural minimalist studio',
  'Espresso bronze industrial copper kitchen',
  'Amalfi lemon yellow sunny Mediterranean studio',
  'Turquoise coastal spa hex mosaic studio',
  'Cream travertine warm daylight Italian kitchen',
  'Soft sky blue Scandinavian tile studio',
  'Emerald botanical ceramic fluted wall studio',
  'Peach coral warm summer tile studio',
];

/**
 * Picks the least-recently-used item from a pool so consecutive Reels NEVER repeat
 * the same knife, cutting board, or studio wall color.
 */
function pickLeastRecentlyUsed(pool, recentList) {
  const rec = recentList.map((s) => String(s || '').toLowerCase());
  let bestItem = pool[0];
  let bestScore = -1;

  for (const item of pool) {
    const low = item.toLowerCase();
    // Distance from end of history (higher = not used recently; Infinity = never used)
    let lastIdx = -1;
    for (let i = rec.length - 1; i >= 0; i--) {
      if (rec[i] === low || (rec[i].length > 12 && low.includes(rec[i].slice(0, 18)))) {
        lastIdx = i;
        break;
      }
    }
    const age = lastIdx < 0 ? 10000 + Math.random() * 50 : (rec.length - 1 - lastIdx) + Math.random() * 0.5;
    if (age > bestScore) {
      bestScore = age;
      bestItem = item;
    }
  }
  return bestItem;
}

async function discoverActiveGeminiModels(apiKey) {
  const preferred = (process.env.GEMINI_MODEL || '').trim();
  const candidates = [];
  if (preferred) candidates.push(preferred);

  try {
    const listUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(listUrl);
    if (res.ok) {
      const json = await res.json();
      const valid = (json.models || [])
        .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map((m) => (m.name || '').replace(/^models\//, ''))
        .filter((n) => n.startsWith('gemini-') && !n.includes('embedding') && !n.includes('tts') && !n.includes('image') && !n.includes('live'));

      const score = (name) => {
        let s = 0;
        if (name.includes('gemini-3.5-flash') || name.includes('gemini-3.8-flash')) s += 100;
        else if (name.includes('gemini-3-flash')) s += 90;
        else if (name.includes('gemini-2.5-flash') && !name.includes('lite')) s += 85;
        else if (name.includes('gemini-2.5-pro')) s += 75;
        else if (name.includes('flash')) s += 50;
        if (name.includes('lite')) s -= 15;
        if (name.includes('exp')) s -= 10;
        return s;
      };
      valid.sort((a, b) => score(b) - score(a));
      for (const m of valid.slice(0, 4)) {
        if (!candidates.includes(m)) candidates.push(m);
      }
    }
  } catch (e) {
    console.warn(`[autopilot] Gemini model discovery warning: ${e.message}`);
  }

  for (const fb of ['gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-2.5-pro']) {
    if (!candidates.includes(fb)) candidates.push(fb);
  }
  return candidates;
}

async function callGeminiJson(parts, apiKey, models) {
  let lastErr = 'No Gemini models responded';
  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.9,
            responseMimeType: 'application/json',
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        lastErr = `Gemini ${model} (${res.status}): ${JSON.stringify(json).slice(0, 240)}`;
        console.warn(`[autopilot] ${lastErr}`);
        continue;
      }
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) continue;
      const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      return { model, data: JSON.parse(cleaned) };
    } catch (err) {
      lastErr = `Gemini ${model}: ${err.message}`;
    }
  }
  throw new Error(lastErr);
}

/**
 * Asks Gemini (Creative Director) to choose the most viral unused real 3D model from our
 * pre-filtered never-repeated CC0 catalog AND pair it with an original blade, board, studio,
 * and viral Reels hook!
 */
async function askGeminiCreativeDirection(freshPool, recentCutters, recentSurfaces, recentEnvs, apiKey, models) {
  const shortlist = freshPool.slice(0, 22).map((m) => ({
    assetId: m.assetId,
    englishName: m.englishName,
    defaultInterior: m.interiorStyle,
  }));

  const prompt = `You are the viral Creative Director for @atomslice3d (9:16 3D "10 -> 1,000 CUTS" satisfying slicing Reels/Shorts).

Pick ONE asset from the FRESH NEVER-POSTED 3D MODELS list below that will get the highest watch-time retention and shares, and design a vibrant, joyful, high-contrast studio scene around it!

FRESH NEVER-POSTED 3D MODELS (YOU MUST PICK ONE EXACT assetId FROM THIS LIST):
${JSON.stringify(shortlist, null, 2)}

AVAILABLE SOLID INTERIOR STYLES:
${VALID_INTERIOR_STYLES.join(', ')}

RECENTLY USED BLADES (DO NOT REPEAT THESE):
${recentCutters.slice(-10).join(' | ') || '(none)'}

RECENTLY USED CUTTING BOARDS (DO NOT REPEAT THESE):
${recentSurfaces.slice(-10).join(' | ') || '(none)'}

RECENTLY USED STUDIOS (DO NOT REPEAT THESE):
${recentEnvs.slice(-10).join(' | ') || '(none)'}

RULES:
- Output ONLY valid JSON with exact keys:
  {
    "assetId": "exact assetId from the fresh list above",
    "englishName": "Punchy 2-4 word viral English title (e.g. Yellow Rubber Duck, Pirate Treasure Chest)",
    "interiorStyle": "MUST match real-world internal anatomy & hollow construction! Egg -> egg-yolk, Animals/Creatures/Toys -> anatomy-bones (flesh + ivory bones), Violin/Guitar/Drum -> wood-hollow (hollow wooden soundbox!), Cup/Vase/Bowl/Helmet -> ceramic-hollow (hollow vessel!), Timber/Chair/Table -> wood-grain, Robot/Electronics -> tech-pcb/clockwork, Car/Metal -> mech-steel, Foods -> hotdog-sausage/burger-layers/fruit! NEVER put cake inside non-desserts!",
    "cutterPrompt": "1 vivid English phrase for a brand-new blade (e.g. Mirror-polished Japanese chef knife, Sapphire crystal katana, Copper-forged precision cleaver, Titanium santoku blade)",
    "surfacePrompt": "1 vivid English phrase for a RICH HIGH-CONTRAST cutting board using VARIED MATERIALS (never repeat veined marble!). Rotate across End-Grain Walnut Butcher Block, Matte Emerald/Burgundy Mineral Slate, Cobalt/Terracotta Ceramic Checkerboard, Obsidian Terrazzo, Herringbone Parquet, Hex Honeycomb Mosaic, Turquoise Epoxy River Wood, and Natural Bamboo!",
    "envPrompt": "1 vivid English phrase for a rich, colorful studio backdrop with crisp contrast against both board and object",
    "viralHook": "1 punchy scroll-stopping English Reels opening line <= 90 chars mentioning the object (e.g. Look inside this 1,000-cut Fox anatomy 🤯)"
  }`;

  const { model, data } = await callGeminiJson([{ text: prompt }], apiKey, models);
  console.log(`[autopilot] Gemini (${model}) selected: ${data.assetId} ("${data.englishName}") | interior=${data.interiorStyle}`);
  return data;
}

/**
 * Gemini Vision Art-Director QA Gate:
 * Inspects the actual rendered 0-CUTS intact silhouette + 10-CUTS sliced-open interior
 * BEFORE spending 20+ minutes rendering 60fps MP4 — rejects any broken/ugly/hollow model!
 */
async function runGeminiVisionQA(englishName, angleJpegs, slicedJpegB64, apiKey, models) {
  const prompt = `You are the strict Visual Quality & Orientation Gate for @atomslice3d (viral 3D slicing Shorts/Reels).
Images 1, 2, 3, and 4 show the SAME uncut 3D model of "${englishName}" on a cutting board rotated at 4 horizontal angles:
- Image 1 = Angle A (0 degrees)
- Image 2 = Angle B (90 degrees)
- Image 3 = Angle C (180 degrees)
- Image 4 = Angle D (270 degrees)
Image 5 shows the model mid-slice revealing its solid interior.

Inspect ALL 5 images carefully and return ONLY valid JSON:
{
  "pass": true or false,
  "score": integer 1 to 10,
  "bestAngle": "A" or "B" or "C" or "D",
  "reason": "short 1-sentence verdict explaining pass/fail and why this angle faces forward"
}

STRICT RULES:
1. FAIL (pass: false) if:
   - The object in Images 1-4 is clearly the WRONG object for "${englishName}" (e.g., an empty plastic storage box instead of an action figure, or an Android logo instead of a dinosaur).
   - It looks like a plain untextured rectangular box, broken flat sheet, invisible/tiny, or clipped off-screen.
   - The sliced interior in Image 5 looks broken/collapsed/missing instead of a coherent realistic internal cross-section (thick hollow walls on violins/vessels are good; solid foods/creatures should have realistic layered/anatomy interiors).
2. FRONT-FACING ORIENTATION (CRITICAL!):
   - Pick "bestAngle" ("A", "B", "C", or "D") that clearly shows the TRUE FRONT of the object facing toward the camera viewer (eyes, face, mouth, headlights, screen, front detail, recognizable heroic pose).
   - NEVER pick an angle where a character, animal, head, or gadget has its BACK turned away from the viewer!`;

  const imgs = Array.isArray(angleJpegs) && angleJpegs.length === 4 ? angleJpegs : [angleJpegs?.[0] || angleJpegs];
  const parts = [
    { text: prompt },
    ...imgs.map((b64) => ({ inlineData: { mimeType: 'image/jpeg', data: b64 } })),
    { inlineData: { mimeType: 'image/jpeg', data: slicedJpegB64 } },
  ];

  const { model, data } = await callGeminiJson(parts, apiKey, models);
  const angleIdxMap = { A: 0, B: 1, C: 2, D: 3 };
  const bestAngleIndex = angleIdxMap[String(data.bestAngle || 'A').toUpperCase().trim()] ?? 0;
  console.log(`[autopilot] Gemini Vision QA (${model}): pass=${data.pass} score=${data.score}/10 bestAngle=${data.bestAngle || 'A'} — ${data.reason}`);
  return { ...data, bestAngleIndex };
}

async function main() {
  loadDotEnv();
  const args = process.argv.slice(2);
  const getFlag = (name, def) => {
    const idx = args.indexOf(`--${name}`);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : def;
  };
  const hasFlag = (name) => args.includes(`--${name}`);

  const dryRun = hasFlag('dry-run');
  const shouldPublish = hasFlag('publish');
  const cleanup = hasFlag('cleanup');
  const quick = hasFlag('quick');

  const cfg = loadConfig();
  const hist = loadHistory();

  // 1. Build ironclad anti-repetition index from BOTH data/history.json AND live Instagram posts!
  const liveCaptions = await fetchLiveInstagramCaptions();
  const antiRepeat = buildAntiRepeatIndex(hist.entries, liveCaptions);

  const recentCutters = hist.entries.map((e) => e.cutterPrompt || e.cutterId || '').filter(Boolean);
  const recentSurfaces = hist.entries.map((e) => e.surfacePrompt || e.surfaceId || '').filter(Boolean);
  const recentEnvs = hist.entries.map((e) => e.envPrompt || e.envId || '').filter(Boolean);

  console.log(`\n=== Infinite Slice 24/7 Cloud Autopilot v2 (Real CC0 3D Solidifier + Visual QA Gate) ===`);
  console.log(
    `History entries: ${hist.entries.length} | Live IG captions checked: ${liveCaptions.length} | ` +
    `Locked concepts: ${antiRepeat.usedConcepts.size} | Mode: ${quick ? 'QUICK' : 'PRODUCTION'} | Publish: ${shouldPublish && !dryRun ? 'LIVE' : 'DRY-RUN'}`
  );
  console.log(
    `[env-check] GEMINI_API_KEY=${process.env.GEMINI_API_KEY ? 'present' : 'not-set'} | ` +
    `IG_ACCESS_TOKEN=${process.env.IG_ACCESS_TOKEN ? 'present' : 'MISSING'} | ` +
    `IG_USER_ID=${process.env.IG_USER_ID ? 'present' : 'MISSING'} | ` +
    `FB_PAGE_ID=${process.env.FB_PAGE_ID ? 'present' : 'auto-detect'} | ` +
    `YT_SHORTS=${hasYouTubeCredentials() ? 'present' : 'not-set'}`
  );

  // Fail-fast before rendering if --publish is requested without credentials
  if (shouldPublish && !dryRun && !process.env.N8N_WEBHOOK_URL && !process.env.IG_ACCESS_TOKEN && !hasYouTubeCredentials()) {
    throw new Error('Cannot run with --publish: IG_ACCESS_TOKEN (or N8N_WEBHOOK_URL / YouTube credentials) is missing!');
  }

  // 2. Fetch ALL guaranteed-fresh, NEVER-REPEATED real CC0 3D models across all mega sources so QA queue never runs dry!
  let freshPool = await getFresh3DModelCandidates(antiRepeat, { includeDynamic: true, perSourceLimit: 80 });
  if (freshPool.length < 40) {
    freshPool = await getFresh3DModelCandidates(antiRepeat, { includeDynamic: true, scanAllSources: true, perSourceLimit: 80 });
  }
  if (freshPool.length === 0) {
    throw new Error('Anti-repeat safety stop: 0 unused 3D models left in catalog!');
  }
  console.log(`[autopilot] Fresh NEVER-POSTED real 3D models available: ${freshPool.length} (top 5: ${freshPool.slice(0, 5).map((m) => m.assetId).join(', ')})`);

  // Keep top viral-scored candidates on top (small jitter inside top 12 ONLY; never let dull Tier-A props jump ahead!)
  const orderedPool = [...freshPool];
  const topSlice = orderedPool.slice(0, 12).sort(() => Math.random() - 0.5);
  orderedPool.splice(0, topSlice.length, ...topSlice);

  // 3. Optional Gemini Creative Director (picks best unused 3D model + fresh blade/board/studio + hook)
  const apiKey = process.env.GEMINI_API_KEY || '';
  const geminiModels = apiKey ? await discoverActiveGeminiModels(apiKey) : [];
  let aiDirection = null;

  if (apiKey) {
    try {
      const dir = await askGeminiCreativeDirection(orderedPool, recentCutters, recentSurfaces, recentEnvs, apiKey, geminiModels);
      const matched = orderedPool.find((m) => m.assetId.toLowerCase() === String(dir.assetId || '').toLowerCase());
      if (matched) {
        const repCheck = checkRepetition(matched, antiRepeat);
        if (!repCheck.repeated) {
          aiDirection = { ...dir, asset: matched };
        } else {
          console.warn(`[autopilot] Blocked Gemini repeat pick "${dir.assetId}": ${repCheck.reason}`);
        }
      } else {
        console.warn(`[autopilot] Gemini returned assetId "${dir.assetId}" not in fresh list — ignoring.`);
      }
    } catch (err) {
      console.warn(`[autopilot] Gemini creative director skipped (${err.message?.slice(0, 180)}) — using curated CC0 3D model selector!`);
    }
  }

  // Build ordered shortlist of up to 28 verified-fresh candidates for Pre-Flight QA Gate (never stall on 12 low-sr items!)
  const candidateQueue = [];
  if (aiDirection?.asset) {
    const rawStyle = VALID_INTERIOR_STYLES.includes(aiDirection.interiorStyle)
      ? aiDirection.interiorStyle
      : aiDirection.asset.interiorStyle;
    const isAiCake = /^(cake-|croissant-|matcha-)/.test(rawStyle || '');
    const assetIsDessert = /^(cake-|croissant-|matcha-)/.test(aiDirection.asset.interiorStyle || '');
    const finalInterior = (isAiCake && !assetIsDessert) ? aiDirection.asset.interiorStyle : rawStyle;
    candidateQueue.push({
      asset: {
        ...aiDirection.asset,
        englishName: aiDirection.englishName || aiDirection.asset.englishName,
        interiorStyle: finalInterior,
      },
      cutterPrompt: aiDirection.cutterPrompt || pickLeastRecentlyUsed(CLOUD_EN_CUTTERS, recentCutters),
      surfacePrompt: aiDirection.surfacePrompt || pickLeastRecentlyUsed(CLOUD_EN_SURFACES, recentSurfaces),
      envPrompt: aiDirection.envPrompt || pickLeastRecentlyUsed(CLOUD_EN_ENVS, recentEnvs),
      viralHook: aiDirection.viralHook || '',
      sourceTag: 'cloud-autopilot:3d-gemini',
    });
  }
  for (const asset of orderedPool) {
    if (candidateQueue.length >= 28) break;
    if (candidateQueue.some((c) => c.asset.assetId === asset.assetId)) continue;
    candidateQueue.push({
      asset,
      cutterPrompt: pickLeastRecentlyUsed(CLOUD_EN_CUTTERS, recentCutters),
      surfacePrompt: pickLeastRecentlyUsed(CLOUD_EN_SURFACES, recentSurfaces),
      envPrompt: pickLeastRecentlyUsed(CLOUD_EN_ENVS, recentEnvs),
      viralHook: '',
      sourceTag: 'cloud-autopilot:3d-cc0',
    });
  }

  // 4. MANDATORY PRE-FLIGHT VISUAL & SOLIDITY QA GATE (NEVER renders or posts ugly/hollow/repeated scenes!)
  let approved = null;
  try {
    for (let i = 0; i < candidateQueue.length; i++) {
      const cand = candidateQueue[i];
      // Triple-check anti-repeat lock before downloading!
      const rep = checkRepetition(cand.asset, antiRepeat);
      if (rep.repeated) {
        console.warn(`[autopilot] HARD BLOCK candidate #${i + 1} (${cand.asset.assetId}): ${rep.reason}`);
        continue;
      }

      console.log(`\n[autopilot] Pre-Flight QA Candidate ${i + 1}/${candidateQueue.length}: ${cand.asset.englishName} (${cand.asset.source}:${cand.asset.assetId} | interior=${cand.asset.interiorStyle})`);
      try {
        const dl = await downloadModelToPublic(cand.asset);
        const qa = await capturePreFlightFrames({
          modelUrl: dl.modelUrl,
          modelMeta: cand.asset,
          cutterId: 'custom',
          cutterPrompt: cand.cutterPrompt,
          surfaceId: 'custom',
          surfacePrompt: cand.surfacePrompt,
          envId: 'custom',
          envPrompt: cand.envPrompt,
          handle: getFlag('handle', cfg.brand?.handle || '@atomslice3d'),
          width: 360,
          height: 640,
        });

        // Programmatic solidity & mesh quality gates:
        // First 16 tries insist on ultra-chunky silhouettes (>=0.140 or >=0.10 with >=4500 verts);
        // After 16 tries, allow clean stylized models down to sr >= 0.112 if Vision QA approves!
        if (qa.consoleErrors.length > 0) {
          throw new Error(`WebGL/Console errors during pre-flight: ${qa.consoleErrors.join('; ')}`);
        }
        const sr = qa.meta.solidRatio || 0;
        const vc = qa.meta.vertexCount || 0;
        if (vc < 300) {
          throw new Error(`Mesh too simple (${vc} verts < 300)`);
        }
        const strictMinSr = i < 16 ? 0.142 : 0.112;
        if (sr < 0.095 || (sr < strictMinSr && vc < 4500)) {
          throw new Error(`Solid voxel ratio too thin (${sr} < ${strictMinSr} with ${vc} verts)`);
        }

        // Optional Gemini Vision QA + 4-Angle Camera-Aimed Front Orientation Selector (always active in GitHub Actions!)
        const yawAngles = [0.50, 0.50 + Math.PI * 0.5, 0.50 + Math.PI, 0.50 + Math.PI * 1.5];
        if (apiKey && geminiModels.length > 0) {
          try {
            const verdict = await runGeminiVisionQA(
              cand.asset.englishName,
              qa.angleJpegs || [qa.intactJpegB64],
              qa.slicedJpegB64,
              apiKey,
              geminiModels
            );
            if (verdict && (verdict.pass === false || (typeof verdict.score === 'number' && verdict.score < 6))) {
              console.warn(`[autopilot] Vision QA REJECTED "${cand.asset.englishName}": ${verdict.reason}`);
              continue;
            }
            if (verdict && typeof verdict.bestAngleIndex === 'number' && !cand.asset.keepOrientation) {
              cand.asset.keepOrientation = true;
              cand.asset.rotateY = yawAngles[verdict.bestAngleIndex] ?? 0;
              console.log(`[autopilot] Front Orientation Locked -> angle=${verdict.bestAngle || 'A'} (rotateY=${cand.asset.rotateY.toFixed(2)} rad)`);
            }
          } catch (visionErr) {
            console.warn(`[autopilot] Vision QA skipped (${visionErr.message?.slice(0, 140)}) — programmatic solid-mesh + front heuristic passed!`);
          }
        }

        console.log(`[autopilot] QA PASSED! "${cand.asset.englishName}" | solidRatio=${qa.meta.solidRatio} | verts=${qa.meta.vertexCount}`);
        approved = { ...cand, modelUrl: dl.modelUrl, qaMeta: qa.meta };
        break;
      } catch (candErr) {
        console.warn(`[autopilot] Candidate "${cand.asset.assetId}" failed pre-flight: ${candErr.message?.slice(0, 220)}`);
      }
    }

    if (!approved) {
      throw new Error('ALL 3D model candidates failed Pre-Flight QA — aborting safely without publishing!');
    }

    // 5. Platform-Tailored Viral Renders:
    //    (A) Instagram + Facebook Reels: ~12.5s (3 rounds) fast completion loop matched to IG ~10s watch time
    //    (B) YouTube Shorts + TikTok: ~54.5s (6 rounds: 10->50->100->250->500->1000) high watch-time progression!
    const roundPresets = [
      [8, 80, 1000],
      [10, 100, 1000],
      [10, 120, 1000],
      [12, 150, 1000],
    ];
    const roundsArg = getFlag('rounds', quick ? '10,100,1000' : null);
    const rounds = roundsArg
      ? roundsArg.split(',').map(Number)
      : roundPresets[Math.floor(Math.random() * roundPresets.length)];

    const resStr = getFlag('res', quick ? '540x960' : `${cfg.render.width || 720}x${cfg.render.height || 1280}`);
    const [width, height] = resStr.split('x').map(Number);
    const fps = Number(getFlag('fps', quick ? '30' : String(cfg.render.fps || 60)));
    const durationScale = quick ? 0.35 : Number(getFlag('scale', '0.35'));

    const cleanObjName = (approved.asset.englishName || 'Mystery Object')
      .replace(/^(?:l\s+p|lp|a|an|the)\s+/i, '')
      .trim() || 'Mystery Object';
    approved.asset.englishName = cleanObjName;
    const isNamedChar = /\b(mario|luigi|yoshi|sonic|goku|shrek|pikachu|spongebob|freddy|steve|batman|deadpool|zelda|kirby|peach|bowser)\b/i.test(cleanObjName);
    const isVowelSound = /^[aeio]|^u(?![nrt]i)|^8/i.test(cleanObjName) && !/^(uni|use|ufo|uka|eu)/i.test(cleanObjName);
    const objArticleLower = isNamedChar ? '' : (isVowelSound ? 'an ' : 'a ');
    const nameUpper = cleanObjName.toUpperCase();
    const objHash = [...cleanObjName].reduce((a, c) => a + c.charCodeAt(0), 0);

    // Active comment + like + repost triggers proven by account data ("999 vs 1,000 cuts" + before-0:04 bet + Like-vs-Comment split!)
    const isDessertStyle = /^(cake-|croissant-|matcha-)/.test(String(approved.asset.interiorStyle || ''));
    const hookOptions = isDessertStyle
      ? [
          `IS ${isNamedChar ? '' : 'THIS '}${nameUpper} CAKE? 🍰|LIKE = YES ❤️ | COMMENT = NO 💬`,
          `WAIT... 999 OR 1,000 CUTS?! 👀|COUNT CLOSELY ON THIS ${nameUpper} 🔪`,
          `GUESS THE INSIDE LAYER BEFORE 0:04!|COMMENT YOUR GUESS NOW 👇`,
        ]
      : [
          `GUESS THE INSIDE BEFORE 0:04! 👀|COMMENT THE COLOR YOU SEE 👇`,
          `WAIT... 999 OR 1,000 CUTS?! 👀|WATCH CLOSELY ON THIS ${nameUpper} 🔪`,
          `LIKE IF IT LOOKED REAL ❤️|COMMENT IF IT FOOLED YOU 💬👇`,
          `ONLY 1% SPOT WHAT'S INSIDE 🤯|${isNamedChar ? '' : 'THIS '}${nameUpper} AT 1,000 CUTS 👇`,
        ];
    const hookText = hookOptions[objHash % hookOptions.length];

    // On-screen final trigger built specifically for Comments + Reposts/Shares + Likes!
    const endHookOptions = [
      `DID U GUESS RIGHT BEFORE 0:04? 👀|REPOST IF THAT CRUNCH HIT 🔁🔥`,
      `COUNT AGAIN: 999 OR 1,000?! 🤯|COMMENT + SEND TO A FRIEND ↗️`,
      `LIKE = 10/10 CRUNCH ❤️🔪|COMMENT WHAT TO SLICE NEXT 👇`,
      `REPOST FOR PART 2!! 🔁✨|COMMENT YOUR NEXT OBJECT 👇`,
    ];
    const endHookText = endHookOptions[(objHash + 1) % endHookOptions.length];

    const commentHandles = [
      { user: '@AlexCuts', color: '#6366f1' },
      { user: '@MiaASMR', color: '#ec4899' },
      { user: '@LeoGaming3D', color: '#10b981' },
      { user: '@NoahSlices', color: '#f59e0b' },
      { user: '@SamPlays', color: '#3b82f6' },
    ];
    const pickedUser = commentHandles[objHash % commentHandles.length];
    const badgePrompts = [
      `bro did u count 999 or 1,000 cuts?? 👀🔪`,
      `reposting this crunch rn 🔁🎧🔥`,
      `I guessed ${objArticleLower}${cleanObjName.toLowerCase()} inside 🤯👇`,
      `like if this gave u instant chills ❤️`,
    ];
    const commentBadge = {
      user: pickedUser.user,
      color: pickedUser.color,
      text: badgePrompts[objHash % badgePrompts.length],
    };

    const conceptSummary =
      `${approved.asset.englishName} [${approved.asset.source}:${approved.asset.assetId} | interior=${approved.asset.interiorStyle}] ` +
      `| blade=${approved.cutterPrompt} | board=${approved.surfacePrompt} | studio=${approved.envPrompt}`;

    console.log(`\n[autopilot] Rendering Approved Scene (hook="${hookText}" | endHook="${endHookText}" | badge="${commentBadge.user}: ${commentBadge.text}"):\n  ${conceptSummary}`);

    const manifest = await renderHeadlessVideo({
      objectId: 'external-glb',
      modelUrl: approved.modelUrl,
      modelMeta: approved.asset,
      cutterId: 'custom',
      cutterPrompt: approved.cutterPrompt,
      surfaceId: 'custom',
      surfacePrompt: approved.surfacePrompt,
      envId: 'custom',
      envPrompt: approved.envPrompt,
      handle: getFlag('handle', cfg.brand?.handle || '@atomslice3d'),
      hookText,
      endHookText,
      commentBadge,
      width,
      height,
      fps,
      rounds,
      durationScale,
      showHud: true,
      ctaOutro: false,
    });

    // Optional dedicated ~25s 4-round high-retention progression for YouTube Shorts + TikTok!
    // Data showed 57s slow Round 1 dropped avg views (762) vs fast 15-28s (859-1,234+);
    // 4 rapid rounds [10, 50, 150, 1000] @ scale 0.58 finishes Round 1 in ~3.9s & keeps high watch time!
    const needsLongShort =
      !quick &&
      !args.includes('--single-render') &&
      ((shouldPublish && (hasYouTubeCredentials() || hasTikTokCredentials())) || args.includes('--dual') || dryRun);

    let ytManifest = null;
    if (needsLongShort) {
      const ytFps = process.env.CI ? Math.min(fps, 30) : fps;
      const ytRoundPresets = [
        [8, 50, 160, 1000],
        [10, 60, 200, 1000],
        [12, 80, 220, 1000],
      ];
      const ytRounds = ytRoundPresets[Math.floor(Math.random() * ytRoundPresets.length)];
      console.log(`\n[autopilot] Rendering dedicated 4-round ~25s high-retention YouTube Shorts + TikTok edition (${width}x${height} @ ${ytFps}fps, rounds=${ytRounds.join('->')})...`);
      ytManifest = await renderHeadlessVideo({
        objectId: 'external-glb',
        modelUrl: approved.modelUrl,
        modelMeta: approved.asset,
        cutterId: 'custom',
        cutterPrompt: approved.cutterPrompt,
        surfaceId: 'custom',
        surfacePrompt: approved.surfacePrompt,
        envId: 'custom',
        envPrompt: approved.envPrompt,
        handle: getFlag('handle', cfg.brand?.handle || '@atomslice3d'),
        hookText,
        endHookText,
        commentBadge,
        width,
        height,
        fps: ytFps,
        rounds: ytRounds,
        durationScale: 0.58,
        showHud: true,
        ctaOutro: false,
        outputName: `${manifest.slug}-ytshorts-${Date.now()}`,
      });
    }

    // Build caption (preserving Gemini's viral hook if present, else standard English caption)
    let caption = buildEnglishCaption(manifest, cfg);
    if (approved.viralHook && approved.viralHook.length >= 16 && approved.viralHook.length <= 130) {
      const lines = caption.split('\n');
      lines[0] = approved.viralHook;
      caption = lines.join('\n');
    }

    // Record in anti-repetition data/history.json BEFORE publishing
    const entry = recordEntry({
      source: approved.sourceTag,
      objectId: 'external-glb',
      modelSource: approved.asset.source,
      modelAssetId: approved.asset.assetId,
      interiorStyle: approved.asset.interiorStyle,
      solidRatio: manifest.solidRatio,
      slug: manifest.slug,
      name: manifest.name,
      englishName: manifest.englishName,
      cutterId: 'custom',
      cutterPrompt: approved.cutterPrompt,
      surfaceId: 'custom',
      surfacePrompt: approved.surfacePrompt,
      envId: 'custom',
      envPrompt: approved.envPrompt,
      conceptSummary,
      rounds: manifest.rounds,
      maxCubes: manifest.maxCubes,
      durationSec: manifest.durationSec,
      resolution: `${manifest.width}x${manifest.height}`,
      fps: manifest.fps,
      videoFile: manifest.videoFile,
      caption,
    });

    if (shouldPublish || dryRun) {
      const ytMissing = ['YT_CLIENT_ID', 'YT_CLIENT_SECRET', 'YT_REFRESH_TOKEN'].filter((k) => !process.env[k]);
      const ttMissing = ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET', 'TIKTOK_REFRESH_TOKEN'].filter((k) => !process.env[k]);
      console.log(
        `[autopilot] Channels configured -> IG:${Boolean(process.env.IG_ACCESS_TOKEN || process.env.N8N_WEBHOOK_URL)} ` +
          `| FB:${Boolean(process.env.FB_PAGE_ID && (process.env.FB_PAGE_ACCESS_TOKEN || process.env.IG_ACCESS_TOKEN))} ` +
          `| YouTube:${hasYouTubeCredentials()}${ytMissing.length ? ` (missing: ${ytMissing.join(',')})` : ''} ` +
          `| TikTok:${hasTikTokCredentials()}${ttMissing.length ? ` (missing: ${ttMissing.join(',')})` : ''}`
      );

      let pub = { provider: 'skipped' };
      if (dryRun || process.env.IG_ACCESS_TOKEN || process.env.N8N_WEBHOOK_URL) {
        pub = await publishReel({
          videoPath: manifest.videoFile,
          dryRun,
          captionOverride: caption,
        });
      }
      const ytShortManifest = ytManifest || manifest;
      if (dryRun || hasYouTubeCredentials()) {
        try {
          const ytRes = await publishYouTubeShort({
            videoPath: ytShortManifest.videoFile,
            manifest: ytShortManifest,
            dryRun,
          });
          if (!dryRun && ytRes?.videoId) {
            const hNow = loadHistory();
            const target = hNow.entries.find((e) => e.id === entry.id);
            if (target) {
              target.publish = { ...(target.publish || {}), youtube: ytRes };
              saveHistory(hNow);
            }
          }
        } catch (ytErr) {
          console.error('[autopilot] YouTube Shorts cross-post warning:', ytErr.message);
        }
      } else {
        console.warn(`[autopilot] YouTube Shorts SKIPPED — add GitHub Secrets: ${ytMissing.join(', ')}`);
      }
      if (dryRun || hasTikTokCredentials()) {
        try {
          const ttRes = await publishTikTokVideo({
            videoPath: ytShortManifest.videoFile,
            manifest: ytShortManifest,
            dryRun,
          });
          if (!dryRun && ttRes?.publishId) {
            const hNow = loadHistory();
            const target = hNow.entries.find((e) => e.id === entry.id);
            if (target) {
              target.publish = { ...(target.publish || {}), tiktok: ttRes };
              saveHistory(hNow);
            }
          }
        } catch (ttErr) {
          console.error('[autopilot] TikTok cross-post warning:', ttErr.message);
        }
      }
      if (cleanup && shouldPublish && !dryRun && pub.provider !== 'dry-run') {
        if (fs.existsSync(manifest.videoAbsolutePath)) {
          fs.unlinkSync(manifest.videoAbsolutePath);
        }
        if (ytManifest?.videoAbsolutePath && fs.existsSync(ytManifest.videoAbsolutePath)) {
          fs.unlinkSync(ytManifest.videoAbsolutePath);
        }
        console.log(`[autopilot] Cleaned up uploaded MP4(s) to save cloud disk space.`);
      }
    } else {
      console.log('\n[autopilot] Rendered locally (pass --publish to upload to Instagram + Facebook Reels, or --dry-run to preview).');
    }
  } finally {
    cleanupRuntimeModelDir();
  }
}

main().catch((err) => {
  console.error('[autopilot] FATAL:', err);
  process.exit(1);
});
