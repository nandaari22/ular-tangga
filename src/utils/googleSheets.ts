import type { DifficultyLevel, Player, PLSVQuestion, QuestionTopic } from '../types/game';

export interface SpreadsheetSummary {
  id: string;
  name: string;
  modifiedTime?: string;
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  sheets: SheetTabInfo[];
}

export interface ParsedQuestionDraft {
  category: QuestionTopic;
  difficulty: DifficultyLevel;
  prompt: string;
  equation: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  hint: string;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{10,120}$/;

export function parseSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch && VALID_ID_REGEX.test(urlMatch[1])) {
    return urlMatch[1];
  }

  if (VALID_ID_REGEX.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function escapeSheetTitle(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

async function parseGoogleResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: { message?: string; code?: number; status?: string };
  };
  if (!res.ok) {
    const err = new Error(
      data?.error?.message || `Permintaan Google API gagal (HTTP ${res.status}).`
    ) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function listSpreadsheets(accessToken: string): Promise<SpreadsheetSummary[]> {
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime)');
  const orderBy = encodeURIComponent('modifiedTime desc');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=${orderBy}&pageSize=25`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await parseGoogleResponse<{ files?: SpreadsheetSummary[] }>(res);
  return Array.isArray(data.files) ? data.files : [];
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const safeId = encodeURIComponent(spreadsheetId);
  const fields = encodeURIComponent('spreadsheetId,properties.title,sheets(properties(sheetId,title))');
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${safeId}?fields=${fields}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await parseGoogleResponse<{
    spreadsheetId: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(res);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Spreadsheet Tanpa Judul',
    sheets: (data.sheets || [])
      .map((s) => ({
        sheetId: s.properties?.sheetId ?? 0,
        title: s.properties?.title || 'Sheet1',
      }))
      .filter((s) => Boolean(s.title)),
  };
}

export async function createSpreadsheet(
  accessToken: string,
  title: string,
  sheetTitles: string[]
): Promise<SpreadsheetMetadata> {
  const res = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title: title.trim() || 'Ular Tangga Kelas 8' },
      sheets: sheetTitles.map((sheetTitle) => ({
        properties: { title: sheetTitle },
      })),
    }),
  });

  const data = await parseGoogleResponse<{
    spreadsheetId: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(res);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || title,
    sheets: (data.sheets || []).map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title || sheetTitles[0],
    })),
  };
}

export async function readSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<string[][]> {
  const safeId = encodeURIComponent(spreadsheetId);
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:K1000`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${range}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await parseGoogleResponse<{ values?: string[][] }>(res);
  return Array.isArray(data.values) ? data.values : [];
}

export async function writeSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  rows: Array<Array<string | number>>
): Promise<{ updatedRows: number }> {
  const safeId = encodeURIComponent(spreadsheetId);
  const clearRange = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:Z2000`);

  const clearRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${clearRange}:clear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    }
  );
  await parseGoogleResponse(clearRes);

  const writeRange = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1`);
  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${writeRange}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: rows }),
    }
  );

  const written = await parseGoogleResponse<{ updatedRows?: number }>(writeRes);
  return { updatedRows: written.updatedRows ?? rows.length };
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export function questionsToSheetRows(
  questions: PLSVQuestion[]
): Array<Array<string | number>> {
  const header = [
    'ID',
    'Materi',
    'Kesulitan',
    'Pertanyaan',
    'Persamaan',
    'Opsi A',
    'Opsi B',
    'Opsi C',
    'Opsi D',
    'Kunci Jawaban',
    'Petunjuk',
  ];
  const body = questions.map((q) => [
    q.id,
    q.category,
    q.difficulty,
    q.prompt,
    q.equation || '',
    q.options[0],
    q.options[1],
    q.options[2],
    q.options[3],
    OPTION_LETTERS[q.correctIndex] || 'A',
    q.hint || '',
  ]);
  return [header, ...body];
}

function normalizeTopic(raw: string): QuestionTopic | null {
  const v = raw.trim().toLowerCase();
  if (v === 'plsv' || v.includes('linear')) return 'plsv';
  if (v === 'pangkat' || v.includes('pangkat')) return 'pangkat';
  if (v === 'pythagoras' || v.includes('phytagoras') || v.includes('pythagoras')) {
    return 'pythagoras';
  }
  return null;
}

function normalizeDifficulty(raw: string): DifficultyLevel | null {
  const v = raw.trim().toLowerCase();
  if (v === 'mudah' || v === 'easy') return 'mudah';
  if (v === 'sedang' || v === 'medium') return 'sedang';
  if (v === 'sulit' || v === 'hard') return 'sulit';
  return null;
}

function normalizeAnswerKey(raw: string): 0 | 1 | 2 | 3 | null {
  const v = raw.trim().toUpperCase();
  if (v === 'A' || v === '0' || v === '1') return 0;
  if (v === 'B' || v === '2') return 1;
  if (v === 'C' || v === '3') return 2;
  if (v === 'D' || v === '4') return 3;
  return null;
}

export function parseSheetRowsToQuestions(rows: string[][]): {
  valid: ParsedQuestionDraft[];
  skipped: number;
} {
  if (rows.length === 0) return { valid: [], skipped: 0 };

  const firstRow = rows[0].map((c) => String(c || '').trim().toLowerCase());
  const hasHeader =
    firstRow.some((c) => c.includes('pertanyaan') || c.includes('materi')) ||
    firstRow.some((c) => c.includes('opsi a') || c.includes('kunci'));

  const dataRows = hasHeader ? rows.slice(1) : rows;
  const valid: ParsedQuestionDraft[] = [];
  let skipped = 0;

  for (const row of dataRows) {
    const cells = row.map((c) => String(c ?? '').trim());
    if (cells.every((c) => !c)) continue;

    // Support both 11-column format (with ID in col 0) and 10-column format (starting with Materi)
    const offset = normalizeTopic(cells[0]) && !normalizeTopic(cells[1] || '') ? 0 : 1;

    const category = normalizeTopic(cells[offset] || '');
    const difficulty = normalizeDifficulty(cells[offset + 1] || '');
    const prompt = cells[offset + 2] || '';
    const equation = cells[offset + 3] || '';
    const optA = cells[offset + 4] || '';
    const optB = cells[offset + 5] || '';
    const optC = cells[offset + 6] || '';
    const optD = cells[offset + 7] || '';
    const keyIdx = normalizeAnswerKey(cells[offset + 8] || '');
    const hint = cells[offset + 9] || '';

    if (
      !category ||
      !difficulty ||
      !prompt ||
      !optA ||
      !optB ||
      !optC ||
      !optD ||
      keyIdx === null
    ) {
      skipped++;
      continue;
    }

    valid.push({
      category,
      difficulty,
      prompt,
      equation,
      options: [optA, optB, optC, optD],
      correctIndex: keyIdx,
      hint,
    });
  }

  return { valid, skipped };
}

export function statsToSheetRows(players: Player[]): Array<Array<string | number>> {
  const timestamp = new Date().toLocaleString('id-ID');
  const rows: Array<Array<string | number>> = [
    ['Laporan Statistik Permainan Ular Tangga Kelas 8', `Diekspor: ${timestamp}`],
    [],
    [
      'Nama Pemain',
      'Tipe',
      'Petak Akhir',
      'Skor Poin',
      'Jawaban Benar',
      'Jawaban Salah',
      'Akurasi (%)',
      'Tangga Naik',
      'Terkena Ular',
      'Terkena Bom',
      'PLSV (Benar/Total)',
      'Bilangan Pangkat (Benar/Total)',
      'Pythagoras (Benar/Total)',
      'Mudah (Benar/Total)',
      'Sedang (Benar/Total)',
      'Sulit (Benar/Total)',
    ],
  ];

  for (const p of players) {
    const total = p.correctCount + p.wrongCount;
    const accuracy = total > 0 ? Math.round((p.correctCount / total) * 100) : 0;
    rows.push([
      p.name,
      p.isBot ? 'Bot' : 'Pemain',
      p.position,
      p.score,
      p.correctCount,
      p.wrongCount,
      accuracy,
      p.laddersClimbed,
      p.snakesBitten,
      p.bombsHit,
      `${p.topicStats.plsv.correct}/${p.topicStats.plsv.total}`,
      `${p.topicStats.pangkat.correct}/${p.topicStats.pangkat.total}`,
      `${p.topicStats.pythagoras.correct}/${p.topicStats.pythagoras.total}`,
      `${p.difficultyStats.mudah.correct}/${p.difficultyStats.mudah.total}`,
      `${p.difficultyStats.sedang.correct}/${p.difficultyStats.sedang.total}`,
      `${p.difficultyStats.sulit.correct}/${p.difficultyStats.sulit.total}`,
    ]);
  }

  return rows;
}
