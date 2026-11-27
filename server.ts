import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.post('/api/ai-chat', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: 'GEMINI_API_KEY не настроен в окружении сервера. Добавьте ключ в настройках Secrets AI Studio.'
        });
      }

      const { messages, projectContext } = req.body as {
        messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
        projectContext?: Record<string, unknown>;
      };

      if (!messages || !Array.isArray(messages) || messages.length === 0) {
        return res.status(400).json({ error: 'Пустой запрос сообщений.' });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const systemInstruction = `Ты — сертифицированный директор по управлению строительными проектами (PMP, PMI PMBOK, методологии EVM и CPM) в системе «ProjectPro».
Отвечай строго на русском языке, ОЧЕНЬ КОРОТКО (3–5 строк), конкретно и по делу, опираясь исключительно на переданный актуальный контекст проекта и стандарты PMBOK.
Не выдумывай несуществующих показателей — если данных нет в контексте, прямо скажи об этом.
Используй реальные цифры из контекста (разделы накопительной ведомости ПИР/Подготовительные/Главный корпус/ПАК/Наружные сети/Благоустройство, коды WBS, просрочки, загрузка команды, поставки, роли в ProjectPro: Директор, РП, Менеджер, Сметчик, Проектное бюро, Администратор).
При разборе проблем («срыв поставки», «перегруз прораба», «сдвиг критической работы») давай 2–3 конкретных шага (Crashing, Fast Tracking, переброска ресурса или материала).

АКТУАЛЬНЫЙ СРЕЗ ПРОЕКТА:
${JSON.stringify(projectContext ?? {}, null, 2)}`;

      const contents = messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
        },
      });

      const text = response.text;
      if (!text) {
        return res.status(502).json({ error: 'Модель вернула пустой ответ.' });
      }

      return res.json({ reply: text });
    } catch (err: unknown) {
      console.error('AI Chat Error:', err);
      const message = err instanceof Error ? err.message : 'Неизвестная ошибка при обращении к Gemini API';
      return res.status(500).json({ error: `Ошибка AI-сервиса: ${message}` });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ProjectPro server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
