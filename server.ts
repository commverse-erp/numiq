import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getApiErrorInfo(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return {
      status: 403,
      message: 'Please check your GEMINI_API_KEY in the Settings > Secrets panel.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API quota exhausted. Please check your billing plan in Settings > Secrets.',
    };
  }
  return { status: 500, message: msg || 'Failed to generate AI analysis.' };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  // Structured Management Insights Endpoint
  app.post('/api/ai/insights', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
      });
      return;
    }

    const { businessContext } = req.body ?? {};
    if (!businessContext || typeof businessContext !== 'object') {
      res.status(400).json({ error: 'Missing businessContext payload.' });
      return;
    }

    try {
      const prompt = `Analyze the following verified sales, returns, GST, state, HSN, product, and anomaly summary data from the user's business dashboard. Produce strictly factual, explainable management insights referencing exact figures from the provided dataset only. Never fabricate numbers or assume facts not present in the data. Format currency in INR (Rs. / Lakhs / Crores).

DATA SUMMARY:
${JSON.stringify(businessContext, null, 2)}`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are a senior corporate financial & sales intelligence analyst presenting to Indian business directors. Every single claim must cite exact figures from the supplied JSON summary. Clearly separate taxable sales, GST, and gross invoice value. Highlight return-rate risks (distinguishing cohort vs period ratios if provided), concentration risks, and actionable recommendations.',
        input: prompt,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              executiveSummary: { type: 'string' },
              positiveIndicators: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    detail: { type: 'string' },
                    metricRef: { type: 'string' },
                  },
                  required: ['title', 'detail', 'metricRef'],
                },
              },
              areasOfConcern: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    detail: { type: 'string' },
                    metricRef: { type: 'string' },
                    impact: { type: 'string' },
                  },
                  required: ['title', 'detail', 'metricRef'],
                },
              },
              opportunities: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    detail: { type: 'string' },
                    metricRef: { type: 'string' },
                  },
                  required: ['title', 'detail', 'metricRef'],
                },
              },
              recommendations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    detail: { type: 'string' },
                    metricRef: { type: 'string' },
                    impact: { type: 'string' },
                  },
                  required: ['title', 'detail', 'metricRef'],
                },
              },
            },
            required: [
              'executiveSummary',
              'positiveIndicators',
              'areasOfConcern',
              'opportunities',
              'recommendations',
            ],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Model returned an empty response.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({
        ...parsed,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const info = getApiErrorInfo(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // Grounded AI Chat Endpoint
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
      });
      return;
    }

    const { question, history, businessContext } = req.body ?? {};
    if (!question || typeof question !== 'string' || !question.trim()) {
      res.status(400).json({ error: 'Question is required.' });
      return;
    }
    if (!businessContext || typeof businessContext !== 'object') {
      res.status(400).json({ error: 'Missing businessContext payload.' });
      return;
    }

    try {
      const historyLines = Array.isArray(history)
        ? history
            .slice(-6)
            .filter((m) => m && typeof m.content === 'string')
            .map((m) => `${m.role === 'user' ? 'User' : 'Analyst'}: ${m.content.slice(0, 600)}`)
            .join('\n')
        : '';

      const input = `ACTIVE FILTERED BUSINESS DATASET SUMMARY:
${JSON.stringify(businessContext, null, 2)}

${historyLines ? `RECENT CONVERSATION:\n${historyLines}\n\n` : ''}USER QUESTION:
${question.trim().slice(0, 1200)}`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are an executive Sales Intelligence analyst. Answer the user question using ONLY the exact numbers, states, products, HSN codes, anomalies, and trends in the ACTIVE FILTERED BUSINESS DATASET SUMMARY. If the summary does not contain enough information to answer (e.g., missing historical months), state that limitation clearly instead of guessing. Be concise, structured with clean bullet points when helpful, and cite INR figures accurately.',
        input,
        store: false,
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        res.status(502).json({ error: 'Model returned an empty answer.' });
        return;
      }

      res.json({ answer, timestamp: new Date().toISOString() });
    } catch (err) {
      const info = getApiErrorInfo(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sales Intelligence Dashboard server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
