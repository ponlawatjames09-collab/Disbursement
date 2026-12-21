import { createApiApp } from './apiApp.ts';
import type { Request, Response } from 'express';

const app = createApiApp();

// Fallback handler ensuring any unknown /api route responds in JSON.
app.use((req: Request, res: Response) => {
  res.status(404).json({ error: `ไม่พบเส้นทาง API: ${req.method} ${req.url}` });
});

export default function handler(req: Request, res: Response) {
  try {
    return app(req, res);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์';
    console.error('[Vercel Handler Error]', message);
    res.status(500).json({ error: message });
  }
}
