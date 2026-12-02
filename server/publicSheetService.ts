import type { DifficultyLevel, QuestionTopic } from '../src/types/game.ts';

export interface PublicQuestionDraft {
  category: QuestionTopic;
  difficulty: DifficultyLevel;
  prompt: string;
  equation: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  hint: string;
}

export interface PublicSpreadsheetRef {
  spreadsheetId: string;
  gid: string | null;
}

export interface PublicSheetFetchResult {
  spreadsheetId: string;
  title: string;
  sheetName: string;
  availableTabs: string[];
  source: 'sheets-api' | 'public-csv';
  totalRows: number;
  validQuestions: PublicQuestionDraft[];
  skippedRows: number;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{10,120}$/;
const VALID_GID_REGEX = /^\d{1,20}$/;

export function parsePublicSpreadsheetInput(input: string): PublicSpreadsheetRef | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (VALID_ID_REGEX.test(trimmed)) {
    return { spreadsheetId: trimmed, gid: null };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsedUrl.protocol !== 'https:') {
    return null;
  }

  if (parsedUrl.hostname !== 'docs.google.com') {
    return null;
  }

  const pathMatch = parsedUrl.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!pathMatch || !VALID_ID_REGEX.test(pathMatch[1])) {
    return null;
  }

  const queryGid = parsedUrl.searchParams.get('gid');
  const hashGidMatch = parsedUrl.hash.match(/gid=(\d+)/);
  const rawGid = queryGid || (hashGidMatch ? hashGidMatch[1] : null);
  const gid = rawGid && VALID_GID_REGEX.test(rawGid) ? rawGid : null;

  return {
    spreadsheetId: pathMatch[1],
    gid,
  };
}

export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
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

export function parseQuestionRows(rows: string[][]): {
  validQuestions: PublicQuestionDraft[];
  skippedRows: number;
} {
  if (rows.length === 0) {
    return { validQuestions: [], skippedRows: 0 };
  }

  const firstRow = rows[0].map((c) => String(c || '').trim().toLowerCase());
  const hasHeader =
    firstRow.some((c) => c.includes('pertanyaan') || c.includes('materi')) ||
    firstRow.some((c) => c.includes('opsi a') || c.includes('kunci'));

  const dataRows = hasHeader ? rows.slice(1) : rows;
  const validQuestions: PublicQuestionDraft[] = [];
  let skippedRows = 0;

  for (const row of dataRows) {
    const cells = row.map((c) => String(c ?? '').trim());
    if (cells.every((c) => !c)) continue;

    // Support both 11-column format (ID first) and 10-column format (Materi first)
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
      skippedRows++;
      continue;
    }

    validQuestions.push({
      category,
      difficulty,
      prompt,
      equation,
      options: [optA, optB, optC, optD],
      correctIndex: keyIdx,
      hint,
    });
  }

  return { validQuestions, skippedRows };
}

function escapeSheetTitle(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

async function fetchViaSheetsApi(
  ref: PublicSpreadsheetRef,
  requestedSheetName: string,
  authHeader: { bearer?: string; apiKey?: string }
): Promise<PublicSheetFetchResult> {
  const safeId = encodeURIComponent(ref.spreadsheetId);
  const keyParam = authHeader.apiKey
    ? `&key=${encodeURIComponent(authHeader.apiKey)}`
    : '';
  const headers: Record<string, string> = {};
  if (authHeader.bearer) {
    headers.Authorization = `Bearer ${authHeader.bearer}`;
  }

  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${safeId}?fields=spreadsheetId,properties.title,sheets(properties(sheetId,title))${keyParam}`;
  const metaRes = await fetch(metaUrl, { headers });
  const metaData = (await metaRes.json().catch(() => ({}))) as {
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
    error?: { message?: string };
  };

  if (!metaRes.ok) {
    throw new Error(
      metaData.error?.message ||
        `Gagal mengakses Google Sheets API (HTTP ${metaRes.status}).`
    );
  }

  const sheets = (metaData.sheets || [])
    .map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title || '',
    }))
    .filter((s) => Boolean(s.title));

  if (sheets.length === 0) {
    throw new Error('Spreadsheet tidak memiliki tab sheet yang dapat dibaca.');
  }

  const availableTabs = sheets.map((s) => s.title);
  let targetTab = sheets[0].title;

  if (requestedSheetName.trim()) {
    const matched = sheets.find(
      (s) => s.title.toLowerCase() === requestedSheetName.trim().toLowerCase()
    );
    if (!matched) {
      throw new Error(
        `Tab "${requestedSheetName.trim()}" tidak ditemukan. Tab tersedia: ${availableTabs.join(', ')}.`
      );
    }
    targetTab = matched.title;
  } else if (ref.gid) {
    const byGid = sheets.find((s) => String(s.sheetId) === ref.gid);
    if (byGid) {
      targetTab = byGid.title;
    }
  }

  const range = encodeURIComponent(`${escapeSheetTitle(targetTab)}!A1:K1000`);
  const valuesKeyQuery = authHeader.apiKey
    ? `?key=${encodeURIComponent(authHeader.apiKey)}`
    : '';
  const valuesUrl = `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${range}${valuesKeyQuery}`;

  const valuesRes = await fetch(valuesUrl, { headers });
  const valuesData = (await valuesRes.json().catch(() => ({}))) as {
    values?: string[][];
    error?: { message?: string };
  };

  if (!valuesRes.ok) {
    throw new Error(
      valuesData.error?.message ||
        `Gagal membaca isi tab "${targetTab}" (HTTP ${valuesRes.status}).`
    );
  }

  const rows = Array.isArray(valuesData.values) ? valuesData.values : [];
  const { validQuestions, skippedRows } = parseQuestionRows(rows);

  return {
    spreadsheetId: ref.spreadsheetId,
    title: metaData.properties?.title || 'Google Spreadsheet Publik',
    sheetName: targetTab,
    availableTabs,
    source: 'sheets-api',
    totalRows: rows.length,
    validQuestions,
    skippedRows,
  };
}

async function fetchViaPublicCsv(
  ref: PublicSpreadsheetRef,
  requestedSheetName: string
): Promise<PublicSheetFetchResult> {
  const safeId = encodeURIComponent(ref.spreadsheetId);
  const params = new URLSearchParams({ tqx: 'out:csv' });

  if (requestedSheetName.trim()) {
    params.set('sheet', requestedSheetName.trim());
  } else if (ref.gid) {
    params.set('gid', ref.gid);
  }

  const csvUrl = `https://docs.google.com/spreadsheets/d/${safeId}/gviz/tq?${params.toString()}`;
  const res = await fetch(csvUrl, {
    redirect: 'manual',
    headers: { Accept: 'text/csv, text/plain;q=0.9' },
  });

  if (res.status >= 300 && res.status < 400) {
    throw new Error(
      'Spreadsheet tidak dapat diakses secara publik. Pastikan pengaturan berbagi Google Sheet diubah ke "Siapa saja yang memiliki link dapat melihat" (Viewer).'
    );
  }

  const contentType = res.headers.get('content-type') || '';
  const bodyText = await res.text();

  if (!res.ok || contentType.includes('text/html') || bodyText.trimStart().startsWith('<')) {
    throw new Error(
      'Spreadsheet tidak dapat diakses secara publik. Pastikan pengaturan berbagi Google Sheet diubah ke "Siapa saja yang memiliki link dapat melihat" (Viewer).'
    );
  }

  const rows = parseCsvRows(bodyText);
  const { validQuestions, skippedRows } = parseQuestionRows(rows);

  return {
    spreadsheetId: ref.spreadsheetId,
    title: 'Google Spreadsheet Publik',
    sheetName: requestedSheetName.trim() || (ref.gid ? `gid:${ref.gid}` : 'Tab Utama'),
    availableTabs: [],
    source: 'public-csv',
    totalRows: rows.length,
    validQuestions,
    skippedRows,
  };
}

export async function fetchQuestionsFromPublicSpreadsheet(options: {
  sheetUrl: string;
  sheetName?: string;
  googleAccessToken?: string;
}): Promise<PublicSheetFetchResult> {
  const ref = parsePublicSpreadsheetInput(options.sheetUrl);
  if (!ref) {
    throw new Error(
      'URL atau ID Google Sheet tidak valid. Gunakan tautan https://docs.google.com/spreadsheets/d/...'
    );
  }

  const requestedSheetName = options.sheetName || '';
  const apiKey = (process.env.GOOGLE_SHEETS_API_KEY || '').trim();
  const bearer = (options.googleAccessToken || '').trim();

  if (bearer) {
    try {
      return await fetchViaSheetsApi(ref, requestedSheetName, { bearer });
    } catch {
      // Fall back to API key or public CSV if user OAuth token lacks access or expired
    }
  }

  if (apiKey) {
    return await fetchViaSheetsApi(ref, requestedSheetName, { apiKey });
  }

  return await fetchViaPublicCsv(ref, requestedSheetName);
}
