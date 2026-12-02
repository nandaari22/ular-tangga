import type { PLSVQuestion } from '../types/game';
import type { ParsedQuestionDraft } from '../utils/googleSheets';

export interface PublicSheetPreview {
  spreadsheetId: string;
  title: string;
  sheetName: string;
  availableTabs: string[];
  source: 'sheets-api' | 'public-csv';
  totalRows: number;
  validQuestions: ParsedQuestionDraft[];
  skippedRows: number;
}

export const PUBLIC_SHEET_COLUMNS = [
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
] as const;

export const PUBLIC_SHEET_SAMPLE_TSV = [
  PUBLIC_SHEET_COLUMNS.join('\t'),
  [
    'plsv',
    'mudah',
    'Tentukan nilai x yang memenuhi persamaan berikut:',
    '3x + 4 = 19',
    'x = 3',
    'x = 4',
    'x = 5',
    'x = 6',
    'C',
    'Kurangi kedua ruas dengan 4, lalu bagi 3.',
  ].join('\t'),
  [
    'pangkat',
    'sedang',
    'Sederhanakan bentuk pangkat berikut:',
    '2⁴ × 2³',
    '2⁷',
    '2¹²',
    '4⁷',
    '2¹',
    'A',
    'Untuk perkalian basis sama, jumlahkan pangkatnya.',
  ].join('\t'),
  [
    'pythagoras',
    'sulit',
    'Sebuah segitiga siku-siku memiliki sisi siku-siku 9 cm dan 12 cm. Panjang sisi miringnya adalah...',
    'c = √(9² + 12²)',
    '14 cm',
    '15 cm',
    '16 cm',
    '18 cm',
    'B',
    'Gunakan rumus c² = a² + b².',
  ].join('\t'),
].join('\n');

export function isValidPublicSheetInput(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  if (/^[a-zA-Z0-9_-]{10,120}$/.test(trimmed)) return true;
  try {
    const url = new URL(trimmed);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'docs.google.com' &&
      /\/spreadsheets\/d\/[a-zA-Z0-9_-]{10,120}/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export async function fetchQuestionsFromPublicSheet(params: {
  sheetUrl: string;
  sheetName?: string;
  adminToken: string;
  googleAccessToken?: string | null;
}): Promise<PublicSheetPreview> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${params.adminToken}`,
  };
  if (params.googleAccessToken) {
    headers['X-Google-Access-Token'] = params.googleAccessToken;
  }

  const res = await fetch('/api/admin/questions/public-sheet', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      sheetUrl: params.sheetUrl,
      sheetName: params.sheetName || undefined,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as PublicSheetPreview & {
    error?: string;
  };

  if (!res.ok) {
    throw new Error(
      data.error || 'Gagal mengambil soal dari URL Google Sheet tersebut.'
    );
  }

  return data;
}

export async function importQuestionsFromPublicSheet(params: {
  drafts: ParsedQuestionDraft[];
  mode: 'append' | 'replace';
  adminToken: string;
}): Promise<{ importedCount: number; questions: PLSVQuestion[] }> {
  const res = await fetch('/api/admin/questions/import', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.adminToken}`,
    },
    body: JSON.stringify({
      mode: params.mode,
      questions: params.drafts,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    importedCount?: number;
    questions?: PLSVQuestion[];
    error?: string;
  };

  if (!res.ok || !Array.isArray(data.questions)) {
    throw new Error(data.error || 'Gagal mengimpor soal ke Bank Soal.');
  }

  return {
    importedCount: data.importedCount ?? params.drafts.length,
    questions: data.questions,
  };
}
