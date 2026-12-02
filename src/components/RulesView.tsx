import React from 'react';
import { ArrowUpRight, Bomb, Dices, Flag, Gauge, ShieldAlert, Sparkles } from 'lucide-react';
import { DIFFICULTY_RULES } from '../data/boardConfig';

export const RulesView: React.FC = () => {
  const rules = [
    {
      icon: Dices,
      title: '01. Lempar Dadu & Melangkah',
      desc: 'Pemain bergantian melempar dadu bernilai 1 sampai 6. Bidak berjalan menyusuri petak 1 hingga petak 100 dengan arah zig-zag.',
    },
    {
      icon: ArrowUpRight,
      title: '02. Petak Tangga (Kesempatan Naik)',
      desc: 'Jika berhenti di pangkal tangga, jawab 1 soal matematika (PLSV, Pangkat, atau Pythagoras) dengan benar untuk langsung memanjat ke ujung atas tangga dan meraih poin sesuai level.',
    },
    {
      icon: ShieldAlert,
      title: '03. Petak Ular (Turun Sesuai Panjang Ekor)',
      desc: 'Jika bidak berhenti tepat di atas kepala ular, pemain wajib turun mengikuti panjang ular hingga ke petak ujung ekornya.',
    },
    {
      icon: Sparkles,
      title: '04. Kotak Harta Karun Bergerak Acak & Penalti Salah',
      desc: 'Jumlah kotak bergambar peti harta karun mengikuti level (25 kotak di Mudah, 30 di Sedang, 40 di Sulit) dan berpindah acak tiap putaran lempar dadu bergiliran. Menjawab benar memberi bonus +2 langkah maju dan poin; jika salah, mundur 2–3 kotak dan poin berkurang.',
    },
    {
      icon: Bomb,
      title: '05. Petak Bom Bergerak Acak',
      desc: 'Jumlah bom mengikuti level (6, 10, atau 15 Bom) dan ikut berpindah posisi secara acak setiap putaran lempar dadu bergiliran. Jika terkena bom, pemain langsung dikembalikan ke petak sebelumnya.',
    },
    {
      icon: Gauge,
      title: '06. Aturan Level Kesulitan & Ular/Tangga Pindah Acak',
      desc: 'Semua level (Mudah, Sedang, dan Sulit) tidak memiliki batas waktu pengerjaan soal (Tanpa batas waktu). Level Sedang memindahkan 1 ular secara acak tiap putaran penuh, sedangkan Level Sulit memindahkan 2 ular dan 1 tangga secara acak.',
    },
    {
      icon: Flag,
      title: '07. Mencapai Petak 100 (Finis)',
      desc: 'Untuk menang, bidak harus mendarat tepat di petak 100. Jika angka dadu melebihi petak 100, bidak akan memantul mundur sejumlah kelebihan langkahnya.',
    },
  ];

  const levelList = [DIFFICULTY_RULES.mudah, DIFFICULTY_RULES.sedang, DIFFICULTY_RULES.sulit];

  return (
    <div className="max-w-3xl mx-auto py-4 space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
          Aturan Main Ular Tangga Kelas 8
        </h1>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
          Gabungan ketangkasan papan klasik dan pemahaman matematika Kelas 8 SMP (PLSV, Bilangan Pangkat, dan Teorema Pythagoras).
        </p>
      </div>

      {/* Level Summary Table */}
      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
        <div className="px-5 py-4">
          <h2 className="font-display font-bold text-base sm:text-lg text-slate-900">
            Rincian Tingkat Kesulitan
          </h2>
        </div>
        {levelList.map((lvl) => (
          <div key={lvl.level} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-display font-bold text-sm text-slate-900 shrink-0">
              Level {lvl.label}
            </span>
            <span className="font-math text-xs sm:text-sm text-slate-700 tabular-nums">
              {lvl.summary}
            </span>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
        {rules.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="p-5 sm:p-6 flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display font-bold text-base sm:text-lg text-slate-900">
                  {item.title}
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

