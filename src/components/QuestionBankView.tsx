import React, { useMemo, useState } from 'react';
import {
  Check,
  FileSpreadsheet,
  Lock,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { DIFFICULTY_LABELS, TOPIC_SHORT_LABELS } from '../data/boardConfig';
import {
  DifficultyFilter,
  DifficultyLevel,
  PLSVQuestion,
  QuestionTopic,
  TopicCategory,
} from '../types/game';
import { GoogleSheetsPanel } from './GoogleSheetsPanel';
import { MathText } from './MathText';
import type { PublicSheetPreview } from '../services/googleSheetQuestionService';

export interface QuestionDraft {
  category: QuestionTopic;
  difficulty: DifficultyLevel;
  prompt: string;
  equation: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  hint: string;
}

interface QuestionBankViewProps {
  questions: PLSVQuestion[];
  onCreateQuestion: (draft: QuestionDraft) => Promise<void>;
  onUpdateQuestion: (id: string, draft: QuestionDraft) => Promise<void>;
  onDeleteQuestion: (id: string) => Promise<void>;
  onImportQuestions: (drafts: QuestionDraft[], mode: 'append' | 'replace') => Promise<void>;
  onFetchPublicSheet: (sheetUrl: string, sheetName?: string) => Promise<PublicSheetPreview>;
  onLogout: () => void;
}

const TOPICS: TopicCategory[] = ['all', 'plsv', 'pangkat', 'pythagoras'];
const QUESTION_TOPICS: QuestionTopic[] = ['plsv', 'pangkat', 'pythagoras'];
const DIFFICULTIES: DifficultyFilter[] = ['all', 'mudah', 'sedang', 'sulit'];
const QUESTION_DIFFICULTIES: DifficultyLevel[] = ['mudah', 'sedang', 'sulit'];
const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

const EMPTY_DRAFT: QuestionDraft = {
  category: 'plsv',
  difficulty: 'mudah',
  prompt: '',
  equation: '',
  options: ['', '', '', ''],
  correctIndex: 0,
  hint: '',
};

function toDraft(q: PLSVQuestion): QuestionDraft {
  return {
    category: q.category,
    difficulty: q.difficulty,
    prompt: q.prompt,
    equation: q.equation || '',
    options: [...q.options] as [string, string, string, string],
    correctIndex: q.correctIndex,
    hint: q.hint || '',
  };
}

export const QuestionBankView: React.FC<QuestionBankViewProps> = ({
  questions,
  onCreateQuestion,
  onUpdateQuestion,
  onDeleteQuestion,
  onImportQuestions,
  onFetchPublicSheet,
  onLogout,
}) => {
  const [topicFilter, setTopicFilter] = useState<TopicCategory>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [showSheetsPanel, setShowSheetsPanel] = useState<boolean>(false);
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [newDraft, setNewDraft] = useState<QuestionDraft>(EMPTY_DRAFT);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<QuestionDraft>(EMPTY_DRAFT);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const questionCodeMap = useMemo(() => {
    const counters: Record<string, number> = {};
    const prefixes: Record<DifficultyLevel, string> = {
      mudah: 'M',
      sedang: 'S',
      sulit: 'SS',
    };
    const map = new Map<string, string>();
    for (const q of questions) {
      const key = `${q.category}:${q.difficulty}`;
      counters[key] = (counters[key] ?? 0) + 1;
      const num = String(counters[key]).padStart(2, '0');
      map.set(q.id, `${prefixes[q.difficulty]}${num}`);
    }
    return map;
  }, [questions]);

  const difficultyCounts = useMemo(() => {
    const counts: Record<DifficultyLevel, number> = {
      mudah: 0,
      sedang: 0,
      sulit: 0,
    };
    for (const q of questions) {
      if (topicFilter === 'all' || q.category === topicFilter) {
        counts[q.difficulty] += 1;
      }
    }
    return counts;
  }, [questions, topicFilter]);

  const filteredQuestions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const diffOrder: Record<DifficultyLevel, number> = {
      mudah: 0,
      sedang: 1,
      sulit: 2,
    };

    return questions
      .filter((q) => {
        const matchTopic = topicFilter === 'all' || q.category === topicFilter;
        const matchDiff = difficultyFilter === 'all' || q.difficulty === difficultyFilter;
        if (!matchTopic || !matchDiff) return false;
        if (!query) return true;
        const code = (questionCodeMap.get(q.id) ?? '').toLowerCase();
        return (
          code.includes(query) ||
          q.prompt.toLowerCase().includes(query) ||
          (q.equation && q.equation.toLowerCase().includes(query)) ||
          q.options.some((opt) => opt.toLowerCase().includes(query))
        );
      })
      .sort((a, b) => diffOrder[a.difficulty] - diffOrder[b.difficulty]);
  }, [questions, topicFilter, difficultyFilter, searchQuery, questionCodeMap]);

  const validateDraft = (draft: QuestionDraft): string | null => {
    if (!draft.prompt.trim()) return 'Teks pertanyaan wajib diisi.';
    if (draft.options.some((o) => !o.trim())) {
      return 'Keempat pilihan jawaban (A, B, C, D) wajib diisi.';
    }
    return null;
  };

  const handleSaveNew = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateDraft(newDraft);
    if (err) {
      setFormError(err);
      return;
    }
    setFormError(null);
    setBusyId('new');
    try {
      await onCreateQuestion(newDraft);
      setNewDraft(EMPTY_DRAFT);
      setIsCreating(false);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Gagal menyimpan soal baru.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStartEdit = (q: PLSVQuestion) => {
    setFormError(null);
    setConfirmDeleteId(null);
    setEditingId(q.id);
    setEditDraft(toDraft(q));
  };

  const handleSaveEdit = async (e: React.FormEvent, id: string) => {
    e.preventDefault();
    const err = validateDraft(editDraft);
    if (err) {
      setFormError(err);
      return;
    }
    setFormError(null);
    setBusyId(id);
    try {
      await onUpdateQuestion(id, editDraft);
      setEditingId(null);
      setSavedId(id);
      window.setTimeout(() => setSavedId((cur) => (cur === id ? null : cur)), 1800);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Gagal menyimpan perubahan soal.');
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickAnswerKey = async (q: PLSVQuestion, nextKey: 0 | 1 | 2 | 3) => {
    setFormError(null);
    setBusyId(q.id);
    try {
      await onUpdateQuestion(q.id, { ...toDraft(q), correctIndex: nextKey });
      setSavedId(q.id);
      window.setTimeout(() => setSavedId((cur) => (cur === q.id ? null : cur)), 1600);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Gagal memperbarui kunci jawaban.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setFormError(null);
    try {
      await onDeleteQuestion(id);
      setConfirmDeleteId(null);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Gagal menghapus soal.');
    } finally {
      setBusyId(null);
    }
  };

  const renderDraftForm = (
    draft: QuestionDraft,
    setDraft: React.Dispatch<React.SetStateAction<QuestionDraft>>,
    onSubmit: (e: React.FormEvent) => void,
    onCancel: () => void,
    submitLabel: string,
    isBusy: boolean
  ) => (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="block text-xs font-semibold text-slate-700">Materi</label>
          <select
            value={draft.category}
            onChange={(e) =>
              setDraft((d) => ({ ...d, category: e.target.value as QuestionTopic }))
            }
            className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
          >
            {QUESTION_TOPICS.map((t) => (
              <option key={t} value={t}>
                {TOPIC_SHORT_LABELS[t]}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-semibold text-slate-700">
            Tingkat Kesulitan
          </label>
          <select
            value={draft.difficulty}
            onChange={(e) =>
              setDraft((d) => ({ ...d, difficulty: e.target.value as DifficultyLevel }))
            }
            className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
          >
            {QUESTION_DIFFICULTIES.map((lvl) => (
              <option key={lvl} value={lvl}>
                {DIFFICULTY_LABELS[lvl]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1">
        <label className="block text-xs font-semibold text-slate-700">Pertanyaan</label>
        <textarea
          rows={2}
          value={draft.prompt}
          onChange={(e) => setDraft((d) => ({ ...d, prompt: e.target.value }))}
          placeholder="Tulis pertanyaan soal..."
          className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="block text-xs font-semibold text-slate-700">
            Persamaan / Rumus (Opsional)
          </label>
          <input
            type="text"
            value={draft.equation}
            onChange={(e) => setDraft((d) => ({ ...d, equation: e.target.value }))}
            placeholder="Contoh: 2x + 5 = 13, 3/4, atau 27^(2/3)"
            className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 bg-white font-math text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
          {(draft.equation.includes('^') || draft.equation.includes('/')) && (
            <p className="text-xs text-slate-600 font-math pt-1">
              Pratinjau: <MathText text={draft.equation} />
            </p>
          )}
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-semibold text-slate-700">
            Petunjuk Singkat (Opsional)
          </label>
          <input
            type="text"
            value={draft.hint}
            onChange={(e) => setDraft((d) => ({ ...d, hint: e.target.value }))}
            placeholder="Petunjuk saat bermain..."
            className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      <div className="space-y-2">
        <label className="block text-xs font-semibold text-slate-700">
          Pilihan Jawaban &amp; Kunci Jawaban
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {OPTION_LETTERS.map((letter, idx) => {
            const typedIdx = idx as 0 | 1 | 2 | 3;
            const isKey = draft.correctIndex === typedIdx;
            return (
              <div
                key={letter}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border ${
                  isKey ? 'border-emerald-500 bg-emerald-50/50' : 'border-slate-200 bg-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, correctIndex: typedIdx }))}
                  title={`Jadikan ${letter} sebagai kunci jawaban`}
                  className={`min-w-[32px] min-h-[32px] rounded-lg text-xs font-math font-bold transition-colors shrink-0 ${
                    isKey
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {letter}
                </button>
                <input
                  type="text"
                  value={draft.options[idx]}
                  onChange={(e) =>
                    setDraft((d) => {
                      const nextOpts = [...d.options] as [string, string, string, string];
                      nextOpts[idx] = e.target.value;
                      return { ...d, options: nextOpts };
                    })
                  }
                  placeholder={`Pilihan ${letter}`}
                  className="w-full bg-transparent text-sm font-math text-slate-900 focus:outline-none"
                />
              </div>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-500">
          Klik huruf A, B, C, atau D di sebelah pilihan untuk menetapkan kunci jawaban.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-medium text-slate-700 inline-flex items-center gap-1.5"
        >
          <X className="w-4 h-4" />
          <span>Batal</span>
        </button>
        <button
          type="submit"
          disabled={isBusy}
          className="min-h-[40px] px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
        >
          <Save className="w-4 h-4" />
          <span>{isBusy ? 'Menyimpan...' : submitLabel}</span>
        </button>
      </div>
    </form>
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6 py-4">
      {/* Header & Admin Actions */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Bank Soal Matematika Kelas 8
          </h1>
          <p className="text-sm sm:text-base text-slate-600 max-w-2xl leading-relaxed">
            Kelola soal PLSV, Bilangan Berpangkat, dan Teorema Pythagoras beserta kunci jawabannya.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSheetsPanel((v) => !v)}
            className={`min-h-[40px] px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              showSheetsPanel
                ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>Google Sheets</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setEditingId(null);
              setIsCreating((v) => !v);
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Soal</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Kunci &amp; Keluar</span>
          </button>
        </div>
      </div>

      {formError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800"
        >
          {formError}
        </div>
      )}

      {showSheetsPanel && (
        <GoogleSheetsPanel
          mode="questions"
          questions={questions}
          onImportQuestions={onImportQuestions}
          onFetchPublicSheet={onFetchPublicSheet}
        />
      )}

      {/* Create New Question Panel */}
      {isCreating && (
        <section className="bg-white rounded-2xl border-2 border-indigo-200 p-5 sm:p-6 space-y-4">
          <h2 className="font-display font-bold text-lg text-slate-900">
            Tambah Soal Baru
          </h2>
          {renderDraftForm(
            newDraft,
            setNewDraft,
            handleSaveNew,
            () => {
              setIsCreating(false);
              setFormError(null);
            },
            'Simpan Soal Baru',
            busyId === 'new'
          )}
        </section>
      )}

      {/* Filter Bar */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {TOPICS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTopicFilter(t)}
                className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  topicFilter === t
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {TOPIC_SHORT_LABELS[t]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {DIFFICULTIES.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDifficultyFilter(d)}
                className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  difficultyFilter === d
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {d === 'all'
                  ? 'Semua'
                  : `${DIFFICULTY_LABELS[d]} (${difficultyCounts[d]})`}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari soal, persamaan, atau kode soal (M01, S01, SS01)..."
              aria-label="Cari soal"
              className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-indigo-500 focus:outline-none text-sm text-slate-900"
            />
          </div>

          <p className="text-xs sm:text-sm text-slate-600 font-math tabular-nums">
            Menampilkan <strong className="text-slate-900">{filteredQuestions.length}</strong> dari{' '}
            <strong className="text-slate-900">{questions.length}</strong> soal
          </p>
        </div>
      </section>

      {/* Questions List (No Pembahasan Section) */}
      {filteredQuestions.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <p className="font-display font-bold text-lg text-slate-900">
            Soal tidak ditemukan
          </p>
          <p className="text-sm text-slate-600">
            Coba ubah kata kunci pencarian atau pilih filter materi dan tingkat kesulitan lainnya.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredQuestions.map((q) => {
            const questionCode = questionCodeMap.get(q.id) ?? q.id;
            const isEditing = editingId === q.id;
            const isConfirmingDelete = confirmDeleteId === q.id;
            const isBusy = busyId === q.id;

            const diffClass =
              q.difficulty === 'mudah'
                ? 'text-emerald-700'
                : q.difficulty === 'sedang'
                  ? 'text-amber-700'
                  : 'text-rose-700';

            const codeBadgeClass =
              q.difficulty === 'mudah'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : q.difficulty === 'sedang'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800';

            return (
              <article
                key={q.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4"
              >
                {isEditing ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-math text-xs font-semibold text-indigo-700">
                        Mengedit Soal {questionCode}
                      </span>
                    </div>
                    {renderDraftForm(
                      editDraft,
                      setEditDraft,
                      (e) => handleSaveEdit(e, q.id),
                      () => {
                        setEditingId(null);
                        setFormError(null);
                      },
                      'Simpan Perubahan',
                      isBusy
                    )}
                  </div>
                ) : (
                  <>
                    {/* Metadata & Edit/Delete Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-math font-bold px-2 py-0.5 rounded-md border tabular-nums ${codeBadgeClass}`}
                        >
                          {questionCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{TOPIC_SHORT_LABELS[q.category]}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${diffClass}`}>
                          Tingkat {DIFFICULTY_LABELS[q.difficulty]}
                        </span>
                        {savedId === q.id && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-700 font-semibold">Tersimpan</span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(q)}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1 transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>

                        {!isConfirmingDelete ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(q.id)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-medium inline-flex items-center gap-1 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus</span>
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-0.5">
                            <span className="text-xs text-rose-900 font-medium">Yakin?</span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(q.id)}
                              className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded bg-white border border-slate-200 text-slate-700 text-xs"
                            >
                              Batal
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Question Prompt & Equation */}
                    <div className="space-y-2.5">
                      <p className="text-sm sm:text-base font-medium text-slate-900 leading-relaxed">
                        <MathText text={q.prompt} />
                      </p>
                      {q.equation && (
                        <div className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 inline-block">
                          <span className="font-math text-sm sm:text-base font-semibold text-slate-900">
                            <MathText text={q.equation} />
                          </span>
                        </div>
                      )}
                    </div>

                    {/* 4 Options Display */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                      {q.options.map((opt, idx) => {
                        const isKey = idx === q.correctIndex;
                        return (
                          <div
                            key={idx}
                            className={`px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-2 ${
                              isKey
                                ? 'border-emerald-500 bg-emerald-50/70 text-emerald-950 font-semibold'
                                : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-math text-xs font-semibold text-slate-500 shrink-0">
                                {OPTION_LETTERS[idx]}.
                              </span>
                              <span className="font-math leading-snug py-0.5 break-words">
                                <MathText text={opt} />
                              </span>
                            </div>
                            {isKey && <Check className="w-4 h-4 text-emerald-700 shrink-0" />}
                          </div>
                        );
                      })}
                    </div>

                    {/* Tempat Kunci Jawaban */}
                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Tempat Kunci Jawaban:
                      </span>
                      <div
                        className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
                        role="group"
                        aria-label={`Pilih kunci jawaban untuk soal ${questionCode}`}
                      >
                        {OPTION_LETTERS.map((letter, idx) => {
                          const typedIdx = idx as 0 | 1 | 2 | 3;
                          const selected = q.correctIndex === typedIdx;
                          return (
                            <button
                              key={letter}
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleQuickAnswerKey(q, typedIdx)}
                              className={`min-w-[36px] min-h-[34px] px-2.5 py-1 rounded-md text-xs font-math font-semibold transition-colors ${
                                selected
                                  ? 'bg-emerald-600 text-white shadow-sm'
                                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                              }`}
                            >
                              {letter}
                            </button>
                          );
                        })}
                      </div>
                      <span className="text-xs font-math text-emerald-800 font-semibold">
                        ({OPTION_LETTERS[q.correctIndex]}: <MathText text={q.options[q.correctIndex]} />)
                      </span>
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
