import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { QUESTIONS_PANGKAT } from './src/data/questionsPangkat.ts';
import { QUESTIONS_PLSV } from './src/data/questionsPlsv.ts';
import { QUESTIONS_PYTHAGORAS } from './src/data/questionsPythagoras.ts';
import type { DifficultyLevel, PLSVQuestion, QuestionTopic } from './src/types/game.ts';
import { fetchQuestionsFromPublicSpreadsheet } from './server/publicSheetService.ts';
import { attachRoomWebSocketServer } from './server/roomManager.ts';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(process.cwd(), 'data');
const QUESTIONS_FILE = path.resolve(DATA_DIR, 'questions.json');
const SEED_VERSION_FILE = path.resolve(DATA_DIR, 'seed-version.json');
const ADMIN_AUTH_FILE = path.resolve(DATA_DIR, 'admin-auth.json');
const CURRENT_SEED_VERSION = 5;

const SEED_QUESTIONS: PLSVQuestion[] = [
  ...QUESTIONS_PLSV,
  ...QUESTIONS_PANGKAT,
  ...QUESTIONS_PYTHAGORAS,
];

interface AdminAuthRecord {
  salt: string;
  hash: string;
  createdAt: string;
}

const VALID_TOPICS: QuestionTopic[] = ['plsv', 'pangkat', 'pythagoras'];
const VALID_DIFFICULTIES: DifficultyLevel[] = ['mudah', 'sedang', 'sulit'];

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function getStoredSeedVersion(): number {
  if (!fs.existsSync(SEED_VERSION_FILE)) return 1;
  try {
    const parsed = JSON.parse(fs.readFileSync(SEED_VERSION_FILE, 'utf8')) as {
      version?: unknown;
    };
    return typeof parsed.version === 'number' ? parsed.version : 1;
  } catch {
    return 1;
  }
}

function writeSeedVersion(version: number) {
  ensureDataDir();
  fs.writeFileSync(
    SEED_VERSION_FILE,
    JSON.stringify({ version, updatedAt: new Date().toISOString() }, null, 2),
    'utf8'
  );
}

function loadQuestions(): PLSVQuestion[] {
  ensureDataDir();
  if (!fs.existsSync(QUESTIONS_FILE)) {
    fs.writeFileSync(QUESTIONS_FILE, JSON.stringify(SEED_QUESTIONS, null, 2), 'utf8');
    writeSeedVersion(CURRENT_SEED_VERSION);
    return [...SEED_QUESTIONS];
  }
  try {
    const raw = fs.readFileSync(QUESTIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const existingList = parsed as PLSVQuestion[];
      if (getStoredSeedVersion() < CURRENT_SEED_VERSION) {
        const customQuestions = existingList.filter(
          (q) => !/^(plsv|pkt|pyt)-[msh]-\d+$/.test(q.id)
        );
        const merged = [...customQuestions, ...SEED_QUESTIONS];
        fs.writeFileSync(QUESTIONS_FILE, JSON.stringify(merged, null, 2), 'utf8');
        writeSeedVersion(CURRENT_SEED_VERSION);
        return merged;
      }
      return existingList;
    }
  } catch {
    // Fall back to seed if file is corrupted
  }
  fs.writeFileSync(QUESTIONS_FILE, JSON.stringify(SEED_QUESTIONS, null, 2), 'utf8');
  writeSeedVersion(CURRENT_SEED_VERSION);
  return [...SEED_QUESTIONS];
}

function saveQuestions(questions: PLSVQuestion[]) {
  ensureDataDir();
  fs.writeFileSync(QUESTIONS_FILE, JSON.stringify(questions, null, 2), 'utf8');
}

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function loadAdminAuthRecord(): AdminAuthRecord | null {
  ensureDataDir();
  if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
  try {
    const raw = fs.readFileSync(ADMIN_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AdminAuthRecord>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return parsed as AdminAuthRecord;
    }
  } catch {
    return null;
  }
  return null;
}

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function timingSafeStringMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyScryptHash(password: string, record: AdminAuthRecord): boolean {
  const computed = Buffer.from(hashPasswordScrypt(password, record.salt), 'hex');
  const expected = Buffer.from(record.hash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

function issueAdminToken(): string {
  const payload = {
    role: 'admin',
    exp: Date.now() + 8 * 60 * 60 * 1000,
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const bufA = Buffer.from(sigB64);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return false;
  }
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return payload.role === 'admin' && typeof payload.exp === 'number' && payload.exp > Date.now();
  } catch {
    return false;
  }
}

// Simple in-memory rate limit for login attempts
const loginFailures = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginFailures.get(ip);
  if (!entry || entry.resetAt <= now) {
    return true;
  }
  return entry.count < 10;
}

function recordLoginFailure(ip: string) {
  const now = Date.now();
  const entry = loginFailures.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginFailures.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

function clearLoginFailures(ip: string) {
  loginFailures.delete(ip);
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Akses ditolak. Silakan login sebagai admin.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!verifyAdminToken(token)) {
    res.status(401).json({ error: 'Sesi admin tidak valid atau sudah kedaluwarsa.' });
    return;
  }
  next();
}

function validateQuestionBody(body: unknown): {
  valid: true;
  data: Omit<PLSVQuestion, 'id'>;
} | { valid: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Format data soal tidak valid.' };
  }
  const b = body as Record<string, unknown>;

  const category = b.category;
  if (typeof category !== 'string' || !VALID_TOPICS.includes(category as QuestionTopic)) {
    return { valid: false, error: 'Materi soal harus PLSV, Bilangan Pangkat, atau Pythagoras.' };
  }

  const difficulty = b.difficulty;
  if (
    typeof difficulty !== 'string' ||
    !VALID_DIFFICULTIES.includes(difficulty as DifficultyLevel)
  ) {
    return { valid: false, error: 'Tingkat kesulitan harus mudah, sedang, atau sulit.' };
  }

  const prompt = typeof b.prompt === 'string' ? b.prompt.trim() : '';
  if (!prompt || prompt.length > 600) {
    return { valid: false, error: 'Teks pertanyaan wajib diisi (maksimal 600 karakter).' };
  }

  const equation = typeof b.equation === 'string' ? b.equation.trim() : '';
  if (equation.length > 200) {
    return { valid: false, error: 'Persamaan terlalu panjang (maksimal 200 karakter).' };
  }

  if (!Array.isArray(b.options) || b.options.length !== 4) {
    return { valid: false, error: 'Harus tersedia tepat 4 pilihan jawaban (A, B, C, D).' };
  }

  const cleanOptions: string[] = [];
  for (const opt of b.options) {
    const text = typeof opt === 'string' ? opt.trim() : '';
    if (!text || text.length > 200) {
      return { valid: false, error: 'Setiap pilihan jawaban wajib diisi (maksimal 200 karakter).' };
    }
    cleanOptions.push(text);
  }

  const correctIndex = b.correctIndex;
  if (
    typeof correctIndex !== 'number' ||
    !Number.isInteger(correctIndex) ||
    correctIndex < 0 ||
    correctIndex > 3
  ) {
    return { valid: false, error: 'Kunci jawaban harus dipilih antara A, B, C, atau D.' };
  }

  const hint =
    typeof b.hint === 'string' && b.hint.trim().length > 0
      ? b.hint.trim().slice(0, 400)
      : 'Periksa kembali langkah perhitungan.';

  return {
    valid: true,
    data: {
      category: category as QuestionTopic,
      difficulty: difficulty as DifficultyLevel,
      prompt,
      equation: equation || undefined,
      options: cleanOptions as [string, string, string, string],
      correctIndex: correctIndex as 0 | 1 | 2 | 3,
      hint,
      steps: [],
    },
  };
}

app.use(express.json({ limit: '1mb' }));

// =========================================================
// AUTH ROUTES
// =========================================================
app.get('/api/auth/status', (_req: Request, res: Response) => {
  const usingEnvPasscode = getEnvPasscode().length > 0;
  const hasStoredAdmin = loadAdminAuthRecord() !== null;
  res.json({
    configured: usingEnvPasscode || hasStoredAdmin,
    usingEnvPasscode,
  });
});

app.post('/api/auth/setup', (req: Request, res: Response) => {
  const usingEnvPasscode = getEnvPasscode().length > 0;
  const hasStoredAdmin = loadAdminAuthRecord() !== null;

  if (usingEnvPasscode || hasStoredAdmin) {
    res.status(409).json({
      error: 'Kata sandi admin sudah terdaftar. Silakan masuk melalui form login.',
    });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({
      error: 'Kata sandi admin minimal 6 karakter dan maksimal 128 karakter.',
    });
    return;
  }

  ensureDataDir();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPasswordScrypt(password, salt);
  const record: AdminAuthRecord = {
    salt,
    hash,
    createdAt: new Date().toISOString(),
  };
  fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(record, null, 2), 'utf8');

  const token = issueAdminToken();
  res.status(201).json({ token });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const ip = req.ip || 'unknown';
  if (!checkLoginRateLimit(ip)) {
    res.status(429).json({
      error: 'Terlalu banyak percobaan login gagal. Coba lagi beberapa menit.',
    });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (!password) {
    res.status(400).json({ error: 'Kata sandi admin wajib diisi.' });
    return;
  }

  const envPasscode = getEnvPasscode();
  let ok = false;

  if (envPasscode.length > 0) {
    ok = timingSafeStringMatch(password, envPasscode);
  } else {
    const record = loadAdminAuthRecord();
    if (!record) {
      res.status(400).json({
        error: 'Kata sandi admin belum dibuat. Silakan atur kata sandi admin pertama kali.',
      });
      return;
    }
    ok = verifyScryptHash(password, record);
  }

  if (!ok) {
    recordLoginFailure(ip);
    res.status(401).json({ error: 'Kata sandi admin tidak sesuai.' });
    return;
  }

  clearLoginFailures(ip);
  const token = issueAdminToken();
  res.json({ token });
});

app.get('/api/auth/verify', requireAdmin, (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// =========================================================
// QUESTION BANK ROUTES
// =========================================================
// Public read-only endpoint used by gameplay
app.get('/api/questions', (_req: Request, res: Response) => {
  const questions = loadQuestions();
  res.json({ questions });
});

// Admin-only routes for Bank Soal management
app.get('/api/admin/questions', requireAdmin, (_req: Request, res: Response) => {
  const questions = loadQuestions();
  res.json({ questions });
});

app.post('/api/admin/questions', requireAdmin, (req: Request, res: Response) => {
  const validated = validateQuestionBody(req.body);
  if (!validated.valid) {
    res.status(400).json({ error: validated.error });
    return;
  }

  const questions = loadQuestions();
  const newQuestion: PLSVQuestion = {
    id: `custom-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    ...validated.data,
  };
  const updated = [newQuestion, ...questions];
  saveQuestions(updated);
  res.status(201).json({ question: newQuestion, questions: updated });
});

app.put('/api/admin/questions/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const validated = validateQuestionBody(req.body);
  if (!validated.valid) {
    res.status(400).json({ error: validated.error });
    return;
  }

  const questions = loadQuestions();
  const index = questions.findIndex((q) => q.id === id);
  if (index === -1) {
    res.status(404).json({ error: 'Soal tidak ditemukan.' });
    return;
  }

  const existing = questions[index];
  const updatedQuestion: PLSVQuestion = {
    ...validated.data,
    id: existing.id,
    steps: existing.steps || [],
  };
  questions[index] = updatedQuestion;
  saveQuestions(questions);
  res.json({ question: updatedQuestion, questions });
});

app.delete('/api/admin/questions/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const questions = loadQuestions();
  const next = questions.filter((q) => q.id !== id);
  if (next.length === questions.length) {
    res.status(404).json({ error: 'Soal tidak ditemukan.' });
    return;
  }
  saveQuestions(next);
  res.json({ questions: next });
});

app.post('/api/admin/questions/reset', requireAdmin, (_req: Request, res: Response) => {
  saveQuestions(SEED_QUESTIONS);
  writeSeedVersion(CURRENT_SEED_VERSION);
  res.json({ questions: SEED_QUESTIONS });
});

app.post('/api/admin/questions/import', requireAdmin, (req: Request, res: Response) => {
  const mode = req.body?.mode === 'replace' ? 'replace' : 'append';
  const rawList = req.body?.questions;
  if (!Array.isArray(rawList) || rawList.length === 0) {
    res.status(400).json({ error: 'Daftar soal untuk diimpor tidak boleh kosong.' });
    return;
  }
  if (rawList.length > 500) {
    res.status(400).json({ error: 'Maksimal 500 soal per sekali impor.' });
    return;
  }

  const imported: PLSVQuestion[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const validated = validateQuestionBody(rawList[i]);
    if (!validated.valid) {
      res.status(400).json({ error: `Baris ${i + 1}: ${validated.error}` });
      return;
    }
    imported.push({
      id: `sheet-${Date.now()}-${i}-${crypto.randomBytes(2).toString('hex')}`,
      ...validated.data,
    });
  }

  const current = loadQuestions();
  const next = mode === 'replace' ? imported : [...imported, ...current];
  saveQuestions(next);
  res.json({ importedCount: imported.length, questions: next });
});

app.post('/api/admin/questions/public-sheet', requireAdmin, async (req: Request, res: Response) => {
  const sheetUrl = typeof req.body?.sheetUrl === 'string' ? req.body.sheetUrl.trim() : '';
  const sheetName = typeof req.body?.sheetName === 'string' ? req.body.sheetName.trim() : '';
  const googleAccessTokenHeader = req.headers['x-google-access-token'];
  const googleAccessToken =
    typeof googleAccessTokenHeader === 'string' ? googleAccessTokenHeader.trim() : '';

  if (!sheetUrl) {
    res.status(400).json({ error: 'URL atau ID Google Sheet wajib diisi.' });
    return;
  }

  try {
    const result = await fetchQuestionsFromPublicSpreadsheet({
      sheetUrl,
      sheetName: sheetName || undefined,
      googleAccessToken: googleAccessToken || undefined,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Gagal mengambil data soal dari Google Sheet.',
    });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);
  attachRoomWebSocketServer(httpServer, loadQuestions);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const isHmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: isHmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
      plugins: isHmrDisabled
        ? [
            {
              name: 'disable-hmr-client-ws',
              enforce: 'post',
              transform(code, id) {
                if (id.endsWith('vite/dist/client/client.mjs')) {
                  return code.replace(
                    /let wsTransport = createWebSocketModuleRunnerTransport\(\{[\s\S]*?pingInterval:\s*hmrTimeout\s*\}\);/,
                    'let wsTransport = { async connect() {}, async disconnect() {}, send() {} };'
                  );
                }
              },
            },
          ]
        : [],
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
