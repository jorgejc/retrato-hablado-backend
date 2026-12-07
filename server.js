/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SISTEMA FORENSE DE GENERACIÓN DE RETRATOS HABLADOS
 * Modelo de generación automática mediante Inteligencia Artificial Generativa
 * ─────────────────────────────────────────────────────────────────────────
 * Backend - Node.js / Express
 *
 * Arquitectura del modelo:
 *  1. Módulo NLP  → Claude (Anthropic) procesa la descripción del testigo
 *  2. Módulo Gen  → Stable Diffusion (HuggingFace) o DALL-E 3 (OpenAI)
 *                   genera la imagen facial
 * ═══════════════════════════════════════════════════════════════════════════
 */

const express = require('express');
const cors    = require('cors');
require('dotenv').config();

const app = express();



const axios = require('axios');

axios.interceptors.request.use((cfg) => {
  if (cfg.url && cfg.url.includes('image.pollinations.ai')) {
    try {
      const u = new URL(cfg.url);
      u.searchParams.set('seed', String(Math.floor(Math.random() * 1000000)));
      u.searchParams.set('nologo', 'true');
      u.searchParams.set('referrer', 'tfm-retrato-hablado');

      const i = u.pathname.indexOf('/prompt/');
      if (i >= 0) {
        let p = decodeURIComponent(u.pathname.slice(i + 8));
        p = p.replace(/create a detailed police sketch of a/gi, 'studio portrait photograph of a')
             .replace(/police (forensic )?sketch( portrait)?/gi, 'portrait illustration')
             .replace(/\brace:/gi, 'appearance:')
             .replace(/suspect|criminal|wanted/gi, 'person')
             .replace(/\s+/g, ' ').trim().slice(0, 700);
        u.pathname = u.pathname.slice(0, i + 8) + encodeURIComponent(p);
      }

      cfg.url = u.toString();
      if (cfg.headers && typeof cfg.headers.set === 'function') cfg.headers.set('Referer', 'tfm-retrato-hablado');
      else cfg.headers = Object.assign({}, cfg.headers, { Referer: 'tfm-retrato-hablado' });

      console.log('[URL FINAL]', cfg.url);
    } catch (e) { console.error('[parche]', e.message); }
  }
  return cfg;
});


function limpiarPrompt(t) {
  return String(t || '').replace(/\s+/g, ' ').replace(/["'`\\|•*]/g, '').trim().slice(0, 800);
}


// ── Middleware ─────────────────────────────────────────────────────────────
app.use(cors({ origin: ['http://localhost:3000', 'http://127.0.0.1:3000'] }));
app.use(express.json({ limit: '5mb' }));

// ── Claude (Anthropic) ─────────────────────────────────────────────────────
const Anthropic = require('@anthropic-ai/sdk');
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ── OpenAI (opcional) ──────────────────────────────────────────────────────
let openaiClient = null;
if (process.env.OPENAI_API_KEY) {
  const OpenAI = require('openai');
  openaiClient = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

// ═══════════════════════════════════════════════════════════════════════════
// MÓDULO GENERATIVO A: DALL-E 3 (OpenAI) — alta calidad
// ═══════════════════════════════════════════════════════════════════════════
async function generateWithDALLE(prompt) {
  const response = await openaiClient.images.generate({
    model: 'dall-e-3',
    prompt,
    n: 1,
    size: '1024x1024',
    response_format: 'b64_json',
    style: 'natural',
    quality: 'standard'
  });
  return response.data[0].b64_json;
}

// ═══════════════════════════════════════════════════════════════════════════
// MÓDULO GENERATIVO B: Stable Diffusion (HuggingFace) — gratuito
// Implementa lógica de reintento para modelos en estado de carga en frío
// ═══════════════════════════════════════════════════════════════════════════
async function generateWithPollinations(prompt, seed) {
  const axios = require('axios');
  const encoded   = encodeURIComponent(prompt);
  const usedSeed  = seed || Math.floor(Math.random() * 999999);
  const url = `https://image.pollinations.ai/prompt/${encoded}?width=512&height=512&nologo=true&seed=${usedSeed}`;

  console.log(`[Pollinations] seed=${usedSeed}`);

  const response = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 90000
  });

  console.log(`[Pollinations] OK — ${response.data.byteLength} bytes`);
  return Buffer.from(response.data).toString('base64');
}

// ═══════════════════════════════════════════════════════════════════════════
// MÓDULO NLP: Claude procesa descripción libre del testigo
// Extrae características faciales → prompt estructurado para síntesis
// ═══════════════════════════════════════════════════════════════════════════
async function processWitnessDescription(witnessDescription) {
  const message = await anthropic.messages.create({
    model:      'claude-sonnet-4-20250514',
    max_tokens: 600,
    messages: [{
      role:    'user',
      content: `Eres un especialista en composición de retratos hablados forenses. 
Un testigo ocular ha proporcionado la siguiente descripción de un sospechoso. 
Tu tarea es extraer todas las características físicas mencionadas y construir 
un prompt detallado y estructurado en inglés para generación de imagen forense.

Descripción del testigo:
"${witnessDescription}"

Instrucciones para el prompt de salida:
- Comienza con: "Police forensic sketch portrait of a"
- Incluye obligatoriamente: género, edad aproximada, tono de piel, forma facial, ojos (color/forma), cejas, nariz, boca/labios, cabello (color/estilo/largo), vello facial si aplica, marcas o características distintivas
- Si el testigo no mencionó algún rasgo, omítelo naturalmente
- Estilo final: "pencil sketch style, forensic art, front view, neutral expression, neutral background"
- Responde ÚNICAMENTE con el prompt de imagen. Sin explicaciones, sin texto adicional, sin comillas.`
    }]
  });

  return message.content[0].text.trim();
}

// ═══════════════════════════════════════════════════════════════════════════
// ENDPOINT PRINCIPAL: POST /api/generate
// ═══════════════════════════════════════════════════════════════════════════
app.post('/api/generate', async (req, res) => {
  const startTime = Date.now();

  try {
    const { mode, rawPrompt, witnessDescription, n } = req.body;
    const quantity = Math.min(Math.max(parseInt(n) || 1, 1), 4); // entre 1 y 4
    const entrada = req.body.rawPrompt || req.body.prompt || req.body.descripcion || '';
    const prompt = limpiarPrompt(entrada);

     if (!prompt) return res.status(400).json({ error: 'El prompt llegó vacío desde el formulario' });
    console.log('[PROMPT]', prompt.length, 'caracteres\n', JSON.stringify(prompt));

    if (!mode) return res.status(400).json({ success: false, error: 'Campo "mode" requerido' });

    // ── Paso 1: prompt base ────────────────────────────────────
    let basePrompt   = rawPrompt || '';
    let claudeOutput = null;

    if (mode === 'witness') {
      if (!witnessDescription || witnessDescription.trim().length < 10)
        return res.status(400).json({ success: false, error: 'Descripción demasiado corta.' });

      if (process.env.ANTHROPIC_API_KEY) {
        console.log('[NLP] Procesando con Claude...');
        claudeOutput = await processWitnessDescription(witnessDescription);
        basePrompt   = claudeOutput;
      } else {
        // Sin Claude: usa la descripción directamente
        basePrompt = `Police forensic sketch portrait. Witness description: ${witnessDescription}`;
      }
    }

    if (!basePrompt || basePrompt.trim().length < 5)
      return res.status(400).json({ success: false, error: 'Prompt vacío.' });

    // ── Paso 2: estilo forense ─────────────────────────────────
    const finalPrompt = `${basePrompt}, police forensic facial composite, detailed realistic portrait, ` +
      `pencil sketch art style, front-facing, neutral gray background, professional forensic illustration, ` +
      `high detail on facial features`;

    console.log(`[GEN] Generando ${quantity} imagen(es) con Pollinations.ai...`);

    // ── Paso 3: generar N imágenes en paralelo con seeds distintas
    const baseTime = Date.now();
    const imagePromises = Array.from({ length: quantity }, (_, i) =>
      generateWithPollinations(finalPrompt, baseTime + i * 7919)
    );

    const base64Images = await Promise.all(imagePromises);
    const generationTime = ((Date.now() - startTime) / 1000).toFixed(2);

    console.log(`[OK] ${quantity} imagen(es) generadas en ${generationTime}s`);

    // ── Paso 4: respuesta ──────────────────────────────────────
    res.json({
      success:        true,
      images:         base64Images.map(b64 => `data:image/jpeg;base64,${b64}`),
      image:          `data:image/jpeg;base64,${base64Images[0]}`,  // compatibilidad
      promptUsed:     finalPrompt,
      claudeOutput,
      generationTime: parseFloat(generationTime),
      generatorUsed:  'Pollinations.ai (Stable Diffusion XL)',
      mode,
      quantity,
      timestamp:      new Date().toISOString()
    });

  } catch (error) {
    console.error('[ERROR]', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});


// ── Health check ───────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({
    status:      'ok',
    modules: {
      nlp_claude:         !!process.env.ANTHROPIC_API_KEY,
      gen_dalle:          !!process.env.OPENAI_API_KEY,
      gen_huggingface:    !!process.env.HF_API_KEY
    },
    timestamp: new Date().toISOString()
  });
});

// ── Inicio del servidor ────────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log('║   SISTEMA FORENSE — RETRATOS HABLADOS CON IA         ║');
  console.log('╚══════════════════════════════════════════════════════╝');
  console.log(`📡  Servidor: http://localhost:${PORT}`);
  console.log(`🤖  NLP / Claude:      ${process.env.ANTHROPIC_API_KEY ? '✅ Listo' : '❌ Sin llave'}`);
  console.log(`🎨  DALL-E 3:          ${process.env.OPENAI_API_KEY    ? '✅ Listo' : '⬜ No configurado'}`);
  console.log(`🎨  HuggingFace SD:    ${process.env.HF_API_KEY        ? '✅ Listo' : '⬜ No configurado'}`);
  console.log('');
});
