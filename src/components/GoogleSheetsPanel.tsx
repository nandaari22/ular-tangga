import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Link2,
  LogOut,
  Plus,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  isValidPublicSheetInput,
  PUBLIC_SHEET_COLUMNS,
  PUBLIC_SHEET_SAMPLE_TSV,
  PublicSheetPreview,
} from '../services/googleSheetQuestionService';
import { Player, PLSVQuestion } from '../types/game';
import {
  clearGoogleAccessToken,
  getGoogleAccessToken,
  googleLogout,
  googleSignIn,
  initGoogleAuth,
} from '../utils/googleAuth';
import { MathText } from './MathText';
import {
  createSpreadsheet,
  getSpreadsheetMetadata,
  listSpreadsheets,
  ParsedQuestionDraft,
  parseSheetRowsToQuestions,
  parseSpreadsheetId,
  questionsToSheetRows,
  readSheetValues,
  SpreadsheetMetadata,
  SpreadsheetSummary,
  statsToSheetRows,
  writeSheetValues,
} from '../utils/googleSheets';
import { GoogleSignInButton } from './GoogleSignInButton';

interface GoogleSheetsPanelProps {
  mode: 'questions' | 'stats';
  questions?: PLSVQuestion[];
  players?: Player[];
  onImportQuestions?: (
    drafts: ParsedQuestionDraft[],
    importMode: 'append' | 'replace'
  ) => Promise<void>;
  onFetchPublicSheet?: (
    sheetUrl: string,
    sheetName?: string
  ) => Promise<PublicSheetPreview>;
}

type PendingAction =
  | {
      type: 'export-existing';
      spreadsheetId: string;
      spreadsheetTitle: string;
      sheetTitle: string;
      rowCount: number;
    }
  | {
      type: 'import-questions';
      importMode: 'append' | 'replace';
      drafts: ParsedQuestionDraft[];
      skipped: number;
      spreadsheetTitle: string;
      sheetTitle: string;
    };

export const GoogleSheetsPanel: React.FC<GoogleSheetsPanelProps> = ({
  mode,
  questions = [],
  players = [],
  onImportQuestions,
  onFetchPublicSheet,
}) => {
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);

  const [spreadsheets, setSpreadsheets] = useState<SpreadsheetSummary[]>([]);
  const [loadingFiles, setLoadingFiles] = useState<boolean>(false);
  const [manualInput, setManualInput] = useState<string>('');
  const [newSheetTitle, setNewSheetTitle] = useState<string>(
    mode === 'questions'
      ? 'Bank Soal Ular Tangga Kelas 8'
      : 'Statistik Ular Tangga Kelas 8'
  );

  const [selectedMeta, setSelectedMeta] = useState<SpreadsheetMetadata | null>(null);
  const [selectedTab, setSelectedTab] = useState<string>('');
  const [loadingMeta, setLoadingMeta] = useState<boolean>(false);

  // Public Google Sheet URL import states (for teachers maintaining external sheets)
  const [publicUrl, setPublicUrl] = useState<string>('');
  const [publicTabName, setPublicTabName] = useState<string>('');
  const [publicPreview, setPublicPreview] = useState<PublicSheetPreview | null>(null);
  const [copiedFormat, setCopiedFormat] = useState<boolean>(false);
  const [showFormatGuide, setShowFormatGuide] = useState<boolean>(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastSpreadsheetUrl, setLastSpreadsheetUrl] = useState<string | null>(null);

  const refreshSpreadsheets = async (tokenOverride?: string) => {
    const token = tokenOverride || (await getGoogleAccessToken());
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setLoadingFiles(true);
    setErrorMsg(null);
    try {
      const files = await listSpreadsheets(token);
      setSpreadsheets(files);
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        clearGoogleAccessToken();
        setNeedsAuth(true);
        setErrorMsg('Sesi Google berakhir. Silakan masuk kembali.');
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Gagal memuat daftar Google Sheets.'
        );
      }
    } finally {
      setLoadingFiles(false);
    }
  };

  useEffect(() => {
    const unsub = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setNeedsAuth(false);
        void refreshSpreadsheets(token);
      },
      () => {
        setGoogleUser(null);
        setNeedsAuth(true);
      }
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const result = await googleSignIn();
      setGoogleUser(result.user);
      setNeedsAuth(false);
      await refreshSpreadsheets(result.accessToken);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal masuk dengan akun Google.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await googleLogout();
    setGoogleUser(null);
    setNeedsAuth(true);
    setSpreadsheets([]);
    setSelectedMeta(null);
    setSelectedTab('');
    setPendingAction(null);
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const handleCopySampleTemplate = async () => {
    try {
      await navigator.clipboard.writeText(PUBLIC_SHEET_SAMPLE_TSV);
      setCopiedFormat(true);
      window.setTimeout(() => setCopiedFormat(false), 2000);
    } catch {
      setErrorMsg('Tidak dapat menyalin contoh ke clipboard browser.');
    }
  };

  const handleFetchPublicUrl = async (e: React.FormEvent, tabOverride?: string) => {
    e.preventDefault();
    if (!onFetchPublicSheet) return;

    if (!isValidPublicSheetInput(publicUrl)) {
      setErrorMsg(
        'Masukkan tautan Google Sheet yang valid (contoh: https://docs.google.com/spreadsheets/d/...) atau ID spreadsheet.'
      );
      return;
    }

    setBusyAction('fetch-public');
    setErrorMsg(null);
    setStatusMsg(null);
    setPendingAction(null);

    try {
      const targetTab = tabOverride !== undefined ? tabOverride : publicTabName;
      const preview = await onFetchPublicSheet(publicUrl, targetTab);
      setPublicPreview(preview);
      if (tabOverride !== undefined) {
        setPublicTabName(tabOverride);
      }
      if (preview.validQuestions.length === 0) {
        setErrorMsg(
          `Sheet terbaca (${preview.totalRows} baris), namun belum ada baris soal yang valid. Periksa urutan kolom menggunakan panduan format di bawah.`
        );
      }
    } catch (err) {
      setPublicPreview(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal mengambil soal dari Google Sheet publik.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSelectSpreadsheet = async (spreadsheetId: string) => {
    const token = await getGoogleAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setLoadingMeta(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setPendingAction(null);
    try {
      const meta = await getSpreadsheetMetadata(token, spreadsheetId);
      setSelectedMeta(meta);
      setSelectedTab(meta.sheets[0]?.title || '');
      setLastSpreadsheetUrl(
        `https://docs.google.com/spreadsheets/d/${encodeURIComponent(meta.spreadsheetId)}`
      );
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        clearGoogleAccessToken();
        setNeedsAuth(true);
        setErrorMsg('Token akses Google kedaluwarsa. Silakan masuk kembali.');
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Gagal membaca metadata spreadsheet.'
        );
      }
    } finally {
      setLoadingMeta(false);
    }
  };

  const handleLoadManualId = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedId = parseSpreadsheetId(manualInput);
    if (!parsedId) {
      setErrorMsg('URL atau ID Google Spreadsheet tidak valid.');
      return;
    }
    await handleSelectSpreadsheet(parsedId);
  };

  const handleCreateAndExport = async () => {
    const token = await getGoogleAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setBusyAction('create');
    setErrorMsg(null);
    setStatusMsg(null);
    setPendingAction(null);

    try {
      const tabName = mode === 'questions' ? 'Bank Soal' : 'Statistik Pemain';
      const rows =
        mode === 'questions'
          ? questionsToSheetRows(questions)
          : statsToSheetRows(players);

      const created = await createSpreadsheet(token, newSheetTitle, [tabName]);
      await writeSheetValues(token, created.spreadsheetId, tabName, rows);

      setSelectedMeta(created);
      setSelectedTab(tabName);
      setLastSpreadsheetUrl(
        `https://docs.google.com/spreadsheets/d/${encodeURIComponent(created.spreadsheetId)}`
      );
      setStatusMsg(
        mode === 'questions'
          ? `Spreadsheet baru "${created.title}" berhasil dibuat dengan ${questions.length} soal.`
          : `Spreadsheet baru "${created.title}" berhasil dibuat dengan statistik ${players.length} pemain.`
      );
      await refreshSpreadsheets(token);
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        clearGoogleAccessToken();
        setNeedsAuth(true);
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal membuat Google Spreadsheet baru.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleRequestExportToSelected = () => {
    if (!selectedMeta || !selectedTab) {
      setErrorMsg('Pilih spreadsheet dan tab sheet terlebih dahulu.');
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);
    setPendingAction({
      type: 'export-existing',
      spreadsheetId: selectedMeta.spreadsheetId,
      spreadsheetTitle: selectedMeta.title,
      sheetTitle: selectedTab,
      rowCount: mode === 'questions' ? questions.length : players.length,
    });
  };

  const handlePreviewImport = async (importMode: 'append' | 'replace') => {
    if (!selectedMeta || !selectedTab) {
      setErrorMsg('Pilih spreadsheet dan tab sheet sumber terlebih dahulu.');
      return;
    }
    const token = await getGoogleAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }

    setBusyAction('preview-import');
    setErrorMsg(null);
    setStatusMsg(null);
    setPendingAction(null);

    try {
      const rows = await readSheetValues(
        token,
        selectedMeta.spreadsheetId,
        selectedTab
      );
      const parsed = parseSheetRowsToQuestions(rows);
      if (parsed.valid.length === 0) {
        setErrorMsg(
          'Tidak ditemukan baris soal yang valid pada tab yang dipilih. Pastikan kolom berisi: Materi (plsv/pangkat/pythagoras), Kesulitan (mudah/sedang/sulit), Pertanyaan, Persamaan, Opsi A–D, dan Kunci (A–D).'
        );
        return;
      }

      setPendingAction({
        type: 'import-questions',
        importMode,
        drafts: parsed.valid,
        skipped: parsed.skipped,
        spreadsheetTitle: selectedMeta.title,
        sheetTitle: selectedTab,
      });
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        clearGoogleAccessToken();
        setNeedsAuth(true);
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal membaca data dari Google Sheets.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmPendingAction = async () => {
    if (!pendingAction) return;

    if (pendingAction.type === 'export-existing') {
      const token = await getGoogleAccessToken();
      if (!token) {
        setNeedsAuth(true);
        setPendingAction(null);
        return;
      }
      setBusyAction('confirm');
      setErrorMsg(null);
      try {
        const rows =
          mode === 'questions'
            ? questionsToSheetRows(questions)
            : statsToSheetRows(players);

        await writeSheetValues(
          token,
          pendingAction.spreadsheetId,
          pendingAction.sheetTitle,
          rows
        );
        setLastSpreadsheetUrl(
          `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
            pendingAction.spreadsheetId
          )}`
        );
        setStatusMsg(
          `Berhasil memperbarui tab "${pendingAction.sheetTitle}" di "${pendingAction.spreadsheetTitle}".`
        );
        setPendingAction(null);
      } catch (err: unknown) {
        const status = (err as { status?: number })?.status;
        if (status === 401) {
          clearGoogleAccessToken();
          setNeedsAuth(true);
        }
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Gagal menulis data ke Google Sheets.'
        );
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (pendingAction.type === 'import-questions' && onImportQuestions) {
      setBusyAction('confirm');
      setErrorMsg(null);
      try {
        await onImportQuestions(
          pendingAction.drafts,
          pendingAction.importMode
        );
        setStatusMsg(
          `Berhasil mengimpor ${pendingAction.drafts.length} soal dari "${pendingAction.spreadsheetTitle}" (${pendingAction.sheetTitle})${
            pendingAction.skipped > 0
              ? ` · ${pendingAction.skipped} baris dilewati.`
              : '.'
          }`
        );
        setPendingAction(null);
        setPublicPreview(null);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan soal impor ke Bank Soal.'
        );
      } finally {
        setBusyAction(null);
      }
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <h2 className="font-display font-bold text-base sm:text-lg text-slate-900">
              Integrasi Google Sheets
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              {mode === 'questions'
                ? 'Impor soal dari URL Google Sheet publik milik guru atau sinkronkan langsung dengan Google Drive Anda.'
                : 'Simpan hasil skor dan ringkasan statistik pemain langsung ke Google Sheets.'}
            </p>
          </div>
        </div>

        {!needsAuth && googleUser && (
          <div className="flex items-center gap-2.5 self-start sm:self-center">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-semibold text-slate-800 truncate max-w-[180px]">
                {googleUser.displayName || 'Akun Google'}
              </p>
              <p className="text-[11px] text-slate-500 truncate max-w-[180px]">
                {googleUser.email}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Putuskan</span>
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800"
        >
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{statusMsg}</span>
          </div>
          {lastSpreadsheetUrl && (
            <a
              href={lastSpreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-emerald-800 underline underline-offset-2"
            >
              <span>Buka Spreadsheet</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Section 1 (Questions Mode): Direct Public Google Sheet URL Import */}
      {mode === 'questions' && onFetchPublicSheet && onImportQuestions && (
        <div className="p-4 sm:p-5 rounded-xl bg-indigo-50/50 border border-indigo-200/80 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-indigo-700 shrink-0" />
              <h3 className="font-display font-bold text-sm sm:text-base text-slate-900">
                Impor dari URL Google Sheet Publik
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowFormatGuide((v) => !v)}
                className="text-xs font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-2"
              >
                {showFormatGuide ? 'Tutup Panduan Kolom' : 'Lihat Format Kolom'}
              </button>
              <button
                type="button"
                onClick={() => void handleCopySampleTemplate()}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-xs font-medium text-indigo-800 inline-flex items-center gap-1.5"
              >
                {copiedFormat ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Contoh Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Template Tabel</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Tempel link Google Sheet yang sudah dibagikan publik (<span className="font-medium text-slate-800">Anyone with the link · Viewer</span>) agar guru dapat mengelola bank soal secara eksternal tanpa perlu login akun Google.
          </p>

          {showFormatGuide && (
            <div className="p-3 rounded-lg bg-white border border-indigo-100 space-y-2 text-xs text-slate-700">
              <p className="font-semibold text-slate-900">
                Urutan Kolom Google Sheet (Baris 1 sebagai Header):
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse font-math text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600">
                      {PUBLIC_SHEET_COLUMNS.map((col) => (
                        <th key={col} className="py-1.5 pr-3 whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="text-slate-800">
                      <td className="py-1.5 pr-3">plsv</td>
                      <td className="py-1.5 pr-3">mudah</td>
                      <td className="py-1.5 pr-3 whitespace-nowrap">Tentukan nilai x:</td>
                      <td className="py-1.5 pr-3 whitespace-nowrap">3x + 4 = 19</td>
                      <td className="py-1.5 pr-3">x = 3</td>
                      <td className="py-1.5 pr-3">x = 4</td>
                      <td className="py-1.5 pr-3">x = 5</td>
                      <td className="py-1.5 pr-3">x = 6</td>
                      <td className="py-1.5 pr-3">C</td>
                      <td className="py-1.5 pr-3 whitespace-nowrap">Kurangi 4 lalu bagi 3</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-500">
                Nilai <span className="font-math">Materi</span>: <code>plsv</code>, <code>pangkat</code>, atau <code>pythagoras</code> · <span className="font-math">Kesulitan</span>: <code>mudah</code>, <code>sedang</code>, atau <code>sulit</code> · <span className="font-math">Kunci Jawaban</span>: <code>A</code>, <code>B</code>, <code>C</code>, atau <code>D</code>.
              </p>
            </div>
          )}

          <form
            onSubmit={(e) => void handleFetchPublicUrl(e)}
            className="grid grid-cols-1 md:grid-cols-12 gap-2.5"
          >
            <input
              type="text"
              value={publicUrl}
              onChange={(e) => setPublicUrl(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              aria-label="URL Google Sheet Publik"
              className="md:col-span-7 min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="text"
              value={publicTabName}
              onChange={(e) => setPublicTabName(e.target.value)}
              placeholder="Nama tab (opsional)"
              aria-label="Nama tab Google Sheet"
              className="md:col-span-3 min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busyAction !== null}
              className="md:col-span-2 min-h-[40px] px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
            >
              {busyAction === 'fetch-public' ? 'Mengambil...' : 'Ambil Soal'}
            </button>
          </form>

          {publicPreview && publicPreview.validQuestions.length > 0 && (
            <div className="p-4 rounded-xl bg-white border border-indigo-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="text-xs sm:text-sm font-bold text-slate-900">
                    Pratinjau: {publicPreview.title} ({publicPreview.sheetName})
                  </p>
                  <p className="text-xs text-slate-600 font-math tabular-nums">
                    {publicPreview.validQuestions.length} soal valid siap diimpor
                    {publicPreview.skippedRows > 0
                      ? ` · ${publicPreview.skippedRows} baris dilewati`
                      : ''}
                  </p>
                </div>

                {publicPreview.availableTabs.length > 1 && (
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-medium text-slate-600">
                      Ganti Tab:
                    </label>
                    <select
                      value={publicPreview.sheetName}
                      onChange={(e) => {
                        const nextTab = e.target.value;
                        void handleFetchPublicUrl(
                          { preventDefault: () => {} } as React.FormEvent,
                          nextTab
                        );
                      }}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                    >
                      {publicPreview.availableTabs.map((tab) => (
                        <option key={tab} value={tab}>
                          {tab}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg max-h-44 overflow-y-auto">
                {publicPreview.validQuestions.slice(0, 5).map((q, idx) => (
                  <div key={`${q.prompt}-${idx}`} className="px-3 py-2 text-xs space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-math text-slate-500">
                      <span>
                        #{idx + 1} · {q.category.toUpperCase()} · {q.difficulty}
                      </span>
                      <span className="font-semibold text-emerald-700">
                        Kunci: {['A', 'B', 'C', 'D'][q.correctIndex]}
                      </span>
                    </div>
                    <p className="text-slate-900 line-clamp-2 leading-relaxed">
                      <MathText text={q.prompt} />
                    </p>
                  </div>
                ))}
                {publicPreview.validQuestions.length > 5 && (
                  <div className="px-3 py-1.5 text-[11px] text-slate-500 bg-slate-50">
                    +{publicPreview.validQuestions.length - 5} soal lainnya siap diimpor...
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    setPendingAction({
                      type: 'import-questions',
                      importMode: 'append',
                      drafts: publicPreview.validQuestions,
                      skipped: publicPreview.skippedRows,
                      spreadsheetTitle: publicPreview.title,
                      sheetTitle: publicPreview.sheetName,
                    })
                  }
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tambahkan ke Bank Soal</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    setPendingAction({
                      type: 'import-questions',
                      importMode: 'replace',
                      drafts: publicPreview.validQuestions,
                      skipped: publicPreview.skippedRows,
                      spreadsheetTitle: publicPreview.title,
                      sheetTitle: publicPreview.sheetName,
                    })
                  }
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Ganti Seluruh Bank Soal</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Section 2: Google Account Sign-In & Drive Sync */}
      {needsAuth ? (
        <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900">
              {mode === 'questions'
                ? 'Hubungkan Akun Google (Opsional untuk Drive & Ekspor)'
                : 'Masuk dengan Akun Google'}
            </p>
            <p className="text-xs text-slate-600 max-w-xl">
              Hubungkan akun Google Anda untuk memilih spreadsheet pribadi dari Google Drive, membuat spreadsheet baru, atau mengekspor data langsung ke Google Sheets.
            </p>
          </div>
          <div className="shrink-0">
            <GoogleSignInButton
              onClick={handleLogin}
              disabled={isLoggingIn}
              label={isLoggingIn ? 'Menghubungkan...' : 'Sign in with Google'}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Option A: Create New Spreadsheet */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <label className="block text-xs font-semibold text-slate-800">
              Buat Google Spreadsheet Baru &amp; Langsung Ekspor
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newSheetTitle}
                onChange={(e) => setNewSheetTitle(e.target.value)}
                placeholder="Nama spreadsheet baru..."
                className="flex-1 min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleCreateAndExport}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {busyAction === 'create'
                    ? 'Membuat...'
                    : mode === 'questions'
                      ? `Buat & Ekspor ${questions.length} Soal`
                      : 'Buat & Ekspor Statistik'}
                </span>
              </button>
            </div>
          </div>

          {/* Option B: Pick Existing Spreadsheet */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
                  <span>Pilih dari Google Drive</span>
                </span>
                <button
                  type="button"
                  onClick={() => void refreshSpreadsheets()}
                  disabled={loadingFiles}
                  className="text-xs font-medium text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-1"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${loadingFiles ? 'animate-spin' : ''}`}
                  />
                  <span>Muat Ulang</span>
                </button>
              </div>

              <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white">
                {loadingFiles ? (
                  <p className="p-3 text-xs text-slate-500">
                    Memuat daftar spreadsheet...
                  </p>
                ) : spreadsheets.length === 0 ? (
                  <p className="p-3 text-xs text-slate-500">
                    Belum ada file Google Sheets yang ditemukan di Drive.
                  </p>
                ) : (
                  spreadsheets.map((file) => {
                    const isSelected = selectedMeta?.spreadsheetId === file.id;
                    return (
                      <button
                        key={file.id}
                        type="button"
                        onClick={() => void handleSelectSpreadsheet(file.id)}
                        className={`w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                          isSelected
                            ? 'bg-indigo-50 text-indigo-900 font-semibold'
                            : 'hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <span className="truncate">{file.name}</span>
                        <span className="text-[11px] text-slate-400 shrink-0 font-math">
                          {file.modifiedTime
                            ? new Date(file.modifiedTime).toLocaleDateString('id-ID')
                            : ''}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              <form onSubmit={handleLoadManualId} className="flex gap-2">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="Atau tempel URL / ID Spreadsheet..."
                  className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loadingMeta}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shrink-0"
                >
                  Buka
                </button>
              </form>
            </div>

            {/* Selected Sheet Tab & Actions */}
            <div className="lg:col-span-6 p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3 flex flex-col justify-between">
              {loadingMeta ? (
                <p className="text-xs text-slate-500">
                  Membaca daftar tab sheet...
                </p>
              ) : !selectedMeta ? (
                <div className="space-y-1 text-xs text-slate-500 my-auto">
                  <p className="font-semibold text-slate-700">
                    Belum ada spreadsheet dipilih
                  </p>
                  <p>
                    Pilih salah satu Google Sheets di sebelah kiri atau masukkan tautan/ID spreadsheet untuk memilih tab tujuan.
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] text-slate-500">
                          Spreadsheet Terpilih
                        </p>
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {selectedMeta.title}
                        </p>
                      </div>
                      {lastSpreadsheetUrl && (
                        <a
                          href={lastSpreadsheetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-medium text-indigo-700 hover:underline inline-flex items-center gap-1 shrink-0"
                        >
                          <span>Buka</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Pilih Tab Sheet
                      </label>
                      <select
                        value={selectedTab}
                        onChange={(e) => {
                          setSelectedTab(e.target.value);
                          setPendingAction(null);
                        }}
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm text-slate-900"
                      >
                        {selectedMeta.sheets.map((s) => (
                          <option key={s.sheetId} value={s.title}>
                            {s.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <button
                      type="button"
                      disabled={busyAction !== null || !selectedTab}
                      onClick={handleRequestExportToSelected}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Ekspor ke Tab Ini</span>
                    </button>

                    {mode === 'questions' && onImportQuestions && (
                      <>
                        <button
                          type="button"
                          disabled={busyAction !== null || !selectedTab}
                          onClick={() => void handlePreviewImport('append')}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Impor (Tambah)</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null || !selectedTab}
                          onClick={() => void handlePreviewImport('replace')}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Impor (Ganti Semua)</span>
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Dialog for Mutating / Overwriting Operations */}
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="false"
          className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs sm:text-sm text-amber-950">
              <p className="font-bold">Konfirmasi Perubahan Data</p>
              {pendingAction.type === 'export-existing' ? (
                <p>
                  Anda akan menimpa seluruh isi tab{' '}
                  <span className="font-semibold">
                    &ldquo;{pendingAction.sheetTitle}&rdquo;
                  </span>{' '}
                  di spreadsheet{' '}
                  <span className="font-semibold">
                    &ldquo;{pendingAction.spreadsheetTitle}&rdquo;
                  </span>{' '}
                  dengan {pendingAction.rowCount}{' '}
                  {mode === 'questions' ? 'baris soal' : 'baris statistik pemain'}.
                  Data lama pada tab tersebut akan digantikan.
                </p>
              ) : (
                <p>
                  Ditemukan{' '}
                  <span className="font-semibold">
                    {pendingAction.drafts.length} soal valid
                  </span>
                  {pendingAction.skipped > 0
                    ? ` (${pendingAction.skipped} baris dilewati karena tidak lengkap)`
                    : ''}{' '}
                  dari{' '}
                  <span className="font-semibold">
                    &ldquo;{pendingAction.spreadsheetTitle}&rdquo; (
                    {pendingAction.sheetTitle})
                  </span>
                  .{' '}
                  {pendingAction.importMode === 'replace'
                    ? 'Seluruh Bank Soal saat ini akan diganti dengan soal dari spreadsheet ini.'
                    : 'Soal-soal tersebut akan ditambahkan ke Bank Soal saat ini.'}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={busyAction === 'confirm'}
              onClick={() => setPendingAction(null)}
              className="min-h-[36px] px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={busyAction === 'confirm'}
              onClick={() => void handleConfirmPendingAction()}
              className="min-h-[36px] px-4 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:bg-slate-400 text-white text-xs font-semibold"
            >
              {busyAction === 'confirm'
                ? 'Memproses...'
                : 'Ya, Lanjutkan'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
