import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY no está configurada en el servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getTtsClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY no está configurada en el servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

let aiInstance: GoogleGenAI | null = null;
let ttsAiInstance: GoogleGenAI | null = null;

function ai() {
  if (!aiInstance) aiInstance = getAiClient();
  return aiInstance;
}

function ttsAi() {
  if (!ttsAiInstance) ttsAiInstance = getTtsClient();
  return ttsAiInstance;
}

function extractErrorInfo(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (rawMessage.includes('GEMINI_API_KEY')) {
    return { status: 503, message: rawMessage };
  }
  if (rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('403')) {
    return {
      status: 403,
      message: 'Error de permisos con la API de Gemini. Verifica la clave en Settings > Secrets.',
    };
  }
  if (rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('400')) {
    return { status: 400, message: `Solicitud inválida al servicio de IA: ${rawMessage}` };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return {
      status: 429,
      message: 'Cuota temporal alcanzada en el servicio de audio/IA. Intenta nuevamente en unos segundos.',
    };
  }
  return { status: 500, message: rawMessage || 'Error interno en el servidor.' };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
      endpoints: [
        'POST /api/audio/tts',
        'POST /api/accent/evaluate',
        'POST /api/lessons/generate',
        'POST /api/vocab/generate',
      ],
    });
  });

  app.post('/api/audio/tts', async (req, res) => {
    try {
      const { text, language, speed = 'normal', voice = 'female' } = req.body ?? {};
      if (typeof text !== 'string' || !text.trim() || text.length > 350) {
        return res.status(400).json({ error: 'El texto debe tener entre 1 y 350 caracteres.' });
      }
      if (language !== 'it' && language !== 'en') {
        return res.status(400).json({ error: 'Idioma inválido. Usa "it" o "en".' });
      }

      const isSlow = speed === 'slow';
      const voiceName =
        language === 'it'
          ? voice === 'male'
            ? 'Charon'
            : 'Kore'
          : voice === 'male'
            ? 'Puck'
            : 'Zephyr';

      const stylePrompt =
        language === 'it'
          ? isSlow
            ? 'Native standard Italian speaker (italiano standard), speaking slowly and clearly for pronunciation study, articulating double consonants and open/closed vowels distinctly.'
            : 'Native standard Italian speaker (italiano standard), warm natural conversational rhythm and clear articulation.'
          : isSlow
            ? 'Native English speaker, speaking slowly and clearly for pronunciation study, articulating vowel length, dental fricatives, and word stress distinctly.'
            : 'Native English speaker, warm natural conversational cadence and clear pronunciation.';

      const promptText = isSlow
        ? `Speak slowly and clearly in ${language === 'it' ? 'Italian' : 'English'}: ${text.trim()}`
        : text.trim();

      const response = await ttsAi().models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: promptText,
                speechMetadata: {
                  style: stylePrompt,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return res.status(502).json({ error: 'El modelo TTS no devolvió datos de audio.' });
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
        voiceName,
      });
    } catch (err) {
      const info = extractErrorInfo(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  app.post('/api/accent/evaluate', async (req, res) => {
    try {
      const { audioBase64, mimeType, targetText, language, ipaHint } = req.body ?? {};
      if (typeof audioBase64 !== 'string' || audioBase64.length < 100) {
        return res.status(400).json({ error: 'Audio inválido o vacío. Graba al menos 1 segundo.' });
      }
      if (typeof mimeType !== 'string' || !mimeType.startsWith('audio/')) {
        return res.status(400).json({ error: 'Formato de audio no compatible.' });
      }
      if (typeof targetText !== 'string' || !targetText.trim() || targetText.length > 300) {
        return res.status(400).json({ error: 'Texto objetivo inválido.' });
      }
      if (language !== 'it' && language !== 'en') {
        return res.status(400).json({ error: 'Idioma inválido. Usa "it" o "en".' });
      }

      const cleanMime = mimeType.split(';')[0] || 'audio/webm';
      const languageLabel = language === 'it' ? 'italiano' : 'inglés';

      const evaluationPrompt = `Eres un fonetista y profesor experto de ${languageLabel} especializado en ayudar a hispanohablantes a perfeccionar su acento.
El estudiante intentó pronunciar la siguiente frase objetivo en ${languageLabel}:
Frase objetivo: "${targetText.trim()}"
${ipaHint ? `Referencia IPA esperada: ${ipaHint}` : ''}

Escucha con atención el audio adjunto del estudiante. Evalúa honestamente:
1. Qué palabras o sonidos se escucharon realmente (transcripción fiel en ${languageLabel}; si el audio está en silencio o ininteligible, indícalo con honestidad y puntaje bajo).
2. Precisión fonética (vocales, consonantes dobles en italiano como c/cc, f/ff, ll/l, gl, gn, z; o en inglés sonidos th /θ/ /ð/, r retrofleja, v vs b, vocales cortas vs largas, s líquida sin "e-" inicial).
3. Fluidez y ritmo (pausas, encadenamiento entre palabras).
4. Entonación y acento prosódico (sílaba tónica correcta).

Responde exclusivamente en el JSON estructurado requerido. Todas las explicaciones, notas fonéticas, resumen y consejos articulatorios deben estar escritos en español claro, directo y práctico.`;

      const response = await ai().models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: cleanMime,
                data: audioBase64,
              },
            },
            { text: evaluationPrompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              transcript: {
                type: Type.STRING,
                description: 'Transcripción literal de lo escuchado en el audio.',
              },
              overallScore: {
                type: Type.INTEGER,
                description: 'Puntuación global de 0 a 100.',
              },
              pronunciationScore: {
                type: Type.INTEGER,
                description: 'Precisión de fonemas y consonantes/vocales de 0 a 100.',
              },
              fluencyScore: {
                type: Type.INTEGER,
                description: 'Fluidez y ritmo natural de 0 a 100.',
              },
              intonationScore: {
                type: Type.INTEGER,
                description: 'Entonación y sílaba tónica de 0 a 100.',
              },
              tipSummary: {
                type: Type.STRING,
                description: 'Diagnóstico breve en español (1-2 frases) sobre el acento.',
              },
              wordBreakdown: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    word: { type: Type.STRING },
                    status: {
                      type: Type.STRING,
                      description: 'Uno de: correct, needs_work, missed',
                    },
                    phoneticNote: {
                      type: Type.STRING,
                      description: 'Nota específica en español sobre cómo sonó esta palabra.',
                    },
                  },
                  required: ['word', 'status', 'phoneticNote'],
                },
              },
              articulatoryTips: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2 o 3 consejos físicos concretos (lengua, labios, aire) en español.',
              },
              practiceDrill: {
                type: Type.STRING,
                description: 'Una frase corta de práctica en el idioma objetivo para reforzar el sonido más débil.',
              },
            },
            required: [
              'transcript',
              'overallScore',
              'pronunciationScore',
              'fluencyScore',
              'intonationScore',
              'tipSummary',
              'wordBreakdown',
              'articulatoryTips',
              'practiceDrill',
            ],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);

      const clamp = (v: unknown) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

      res.json({
        transcript: String(parsed.transcript || ''),
        overallScore: clamp(parsed.overallScore),
        pronunciationScore: clamp(parsed.pronunciationScore),
        fluencyScore: clamp(parsed.fluencyScore),
        intonationScore: clamp(parsed.intonationScore),
        tipSummary: String(parsed.tipSummary || 'Evaluación completada.'),
        wordBreakdown: Array.isArray(parsed.wordBreakdown)
          ? parsed.wordBreakdown.slice(0, 20).map((w: Record<string, unknown>) => ({
              word: String(w.word || ''),
              status:
                w.status === 'correct' || w.status === 'missed' ? w.status : 'needs_work',
              phoneticNote: String(w.phoneticNote || ''),
            }))
          : [],
        articulatoryTips: Array.isArray(parsed.articulatoryTips)
          ? parsed.articulatoryTips.slice(0, 4).map((t: unknown) => String(t))
          : [],
        practiceDrill: String(parsed.practiceDrill || targetText),
      });
    } catch (err) {
      const info = extractErrorInfo(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  app.post('/api/lessons/generate', async (req, res) => {
    try {
      const { language, topic, cefrLevel = 'A2' } = req.body ?? {};
      if (language !== 'it' && language !== 'en') {
        return res.status(400).json({ error: 'Idioma inválido. Usa "it" o "en".' });
      }
      const cleanTopic = typeof topic === 'string' && topic.trim() ? topic.trim().slice(0, 100) : 'Conversación cotidiana';
      const validLevel = ['A1', 'A2', 'B1', 'B2'].includes(cefrLevel) ? cefrLevel : 'A2';
      const languageLabel = language === 'it' ? 'italiano' : 'inglés';

      const prompt = `Crea una lección diaria de ${languageLabel} nivel ${validLevel} para un estudiante hispanohablante sobre el tema: "${cleanTopic}".
Incluye un foco fonético concreto (por ejemplo, sonidos difíciles para hispanohablantes), 5 frases prácticas reales con su transcripción IPA exacta, traducción al español y consejo de pronunciación, más 2 preguntas de comprensión auditiva/contextual.`;

      const response = await ai().models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Título breve en español.' },
              subtitle: { type: Type.STRING, description: 'Subtítulo descriptivo en español.' },
              focusPhoneme: { type: Type.STRING, description: 'Foco fonético de la lección.' },
              culturalNote: { type: Type.STRING, description: 'Nota cultural o de uso real en español.' },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    phrase: { type: Type.STRING },
                    ipa: { type: Type.STRING },
                    translation: { type: Type.STRING },
                    pronunciationTip: { type: Type.STRING },
                    exampleContext: { type: Type.STRING },
                  },
                  required: ['phrase', 'ipa', 'translation', 'pronunciationTip', 'exampleContext'],
                },
              },
              quiz: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    promptEs: { type: Type.STRING },
                    audioPhrase: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    correctIndex: { type: Type.INTEGER },
                    explanation: { type: Type.STRING },
                  },
                  required: ['promptEs', 'audioPhrase', 'options', 'correctIndex', 'explanation'],
                },
              },
            },
            required: ['title', 'subtitle', 'focusPhoneme', 'culturalNote', 'items', 'quiz'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        language,
        cefrLevel: validLevel,
        title: String(parsed.title || cleanTopic),
        subtitle: String(parsed.subtitle || ''),
        focusPhoneme: String(parsed.focusPhoneme || ''),
        culturalNote: String(parsed.culturalNote || ''),
        items: Array.isArray(parsed.items) ? parsed.items.slice(0, 6) : [],
        quiz: Array.isArray(parsed.quiz) ? parsed.quiz.slice(0, 3) : [],
      });
    } catch (err) {
      const info = extractErrorInfo(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  app.post('/api/vocab/generate', async (req, res) => {
    try {
      const { language, category = 'Viajes', cefrLevel = 'A2' } = req.body ?? {};
      if (language !== 'it' && language !== 'en') {
        return res.status(400).json({ error: 'Idioma inválido. Usa "it" o "en".' });
      }
      const cleanCategory = typeof category === 'string' && category.trim() ? category.trim().slice(0, 60) : 'Vida diaria';
      const languageLabel = language === 'it' ? 'italiano' : 'inglés';

      const response = await ai().models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Genera 6 palabras o expresiones esenciales en ${languageLabel} (nivel ${cefrLevel}) para la categoría "${cleanCategory}", pensadas para un estudiante hispanohablante. Incluye IPA, traducción al español, oración de ejemplo y consejo fonético breve.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                word: { type: Type.STRING },
                ipa: { type: Type.STRING },
                translation: { type: Type.STRING },
                example: { type: Type.STRING },
                exampleTranslation: { type: Type.STRING },
                pronunciationTip: { type: Type.STRING },
              },
              required: ['word', 'ipa', 'translation', 'example', 'exampleTranslation', 'pronunciationTip'],
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '[]').trim());
      res.json({
        language,
        category: cleanCategory,
        words: Array.isArray(parsed) ? parsed.slice(0, 8) : [],
      });
    } catch (err) {
      const info = extractErrorInfo(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Voz & Acento server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
