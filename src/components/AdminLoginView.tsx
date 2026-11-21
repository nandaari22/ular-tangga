import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';

interface AdminLoginViewProps {
  onAuthenticated: (token: string) => void;
  onBackToGame: () => void;
}

export const AdminLoginView: React.FC<AdminLoginViewProps> = ({
  onAuthenticated,
  onBackToGame,
}) => {
  const [checking, setChecking] = useState<boolean>(true);
  const [configured, setConfigured] = useState<boolean>(true);
  const [usingEnvPasscode, setUsingEnvPasscode] = useState<boolean>(false);

  const [password, setPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/status')
      .then((res) => res.json())
      .then((data: { configured?: boolean; usingEnvPasscode?: boolean }) => {
        if (!active) return;
        setConfigured(Boolean(data.configured));
        setUsingEnvPasscode(Boolean(data.usingEnvPasscode));
      })
      .catch(() => {
        if (!active) return;
        setError('Tidak dapat terhubung ke server autentikasi.');
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!configured) {
      if (password.trim().length < 6) {
        setError('Kata sandi admin minimal 6 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi kata sandi tidak cocok.');
        return;
      }
    } else if (!password.trim()) {
      setError('Masukkan kata sandi admin.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = configured ? '/api/auth/login' : '/api/auth/setup';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setError(data.error || 'Autentikasi gagal. Periksa kembali kata sandi.');
        return;
      }
      onAuthenticated(data.token);
    } catch {
      setError('Terjadi gangguan koneksi saat memverifikasi akses admin.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-8 sm:py-12">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
        <div className="space-y-2 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white mx-auto flex items-center justify-center">
            {configured ? <Lock className="w-5 h-5" /> : <KeyRound className="w-5 h-5" />}
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {checking
              ? 'Memeriksa Akses Admin...'
              : configured
                ? 'Login Admin Bank Soal'
                : 'Atur Kata Sandi Admin'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {checking
              ? 'Menghubungkan ke verifikasi server.'
              : configured
                ? 'Halaman Bank Soal dikunci. Masukkan kata sandi admin untuk melihat, mengedit, menambah, atau menghapus soal.'
                : 'Belum ada kata sandi admin terdaftar. Buat kata sandi admin pertama kali untuk mengunci Bank Soal.'}
          </p>
        </div>

        {!checking && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-slate-700"
              >
                {configured ? 'Kata Sandi Admin' : 'Kata Sandi Admin Baru (Min. 6 karakter)'}
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={configured ? 'current-password' : 'new-password'}
                  placeholder="Masukkan kata sandi..."
                  className="w-full min-h-[44px] pl-3.5 pr-11 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-indigo-500 focus:outline-none text-sm text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 flex items-center justify-center"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {!configured && (
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-password-confirm"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Konfirmasi Kata Sandi Admin
                </label>
                <input
                  id="admin-password-confirm"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Ulangi kata sandi..."
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-indigo-500 focus:outline-none text-sm text-slate-900"
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Memverifikasi...'
                  : configured
                    ? 'Masuk ke Bank Soal'
                    : 'Simpan & Buka Bank Soal'}
              </span>
            </button>

            {configured && usingEnvPasscode && (
              <p className="text-[11px] text-center text-slate-500">
                Autentikasi menggunakan konfigurasi kunci admin server.
              </p>
            )}
          </form>
        )}

        <div className="pt-4 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={onBackToGame}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke Permainan</span>
          </button>
        </div>
      </div>
    </div>
  );
};
