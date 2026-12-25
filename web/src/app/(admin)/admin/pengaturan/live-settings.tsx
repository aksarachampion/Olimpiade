"use client";

import { useEffect, useState } from "react";
import { readJson } from "@/lib/read-json";

type Value = string | number | boolean;
type Row = { key: string; value: Value; default: Value };

const LABELS: Record<string, string> = {
  "exam.open_before_minutes": "Tombol masuk ujian aktif (menit sebelum mulai)",
  "exam.grace_seconds": "Toleransi waktu ujian (detik)",
  "exam.heartbeat_seconds": "Interval heartbeat ujian (detik)",
  "exam.single_active_session": "Satu sesi ujian aktif per peserta",
  "exam.max_events_per_batch": "Maks. event log per kiriman",
  "exam.violation_review_threshold": "Ambang pelanggaran untuk pemeriksaan admin",
  "auth.otp_ttl_minutes": "Masa berlaku OTP (menit)",
  "auth.otp_max_attempts": "Maks. percobaan OTP",
  "auth.max_failed_logins": "Maks. gagal login",
  "auth.lock_minutes": "Lama kunci akun (menit)",
  "privacy.policy_version": "Versi kebijakan privasi",
  "ranking.winner_count": "Jumlah juara per mapel",
  "ranking.four_eyes": "Penghitung ≠ penerbit ranking (4 mata)",
  "leaderboard.grand_prize_title": "Nama hadiah utama leaderboard",
  "leaderboard.grand_prize_target_points": "Target poin hadiah utama",
  "leaderboard.note_champion_participants": "Catatan leaderboard: jumlah peserta untuk Juara 1 mapel (0 = sembunyikan)",
  "leaderboard.note_multi_champion_participants": "Catatan leaderboard: jumlah peserta untuk Juara 1 di minimal 5 mapel (0 = sembunyikan)",
  "loyalty.points_per_exam": "Poin loyalti per ujian",
  "loyalty.points_per_gold_medal": "Poin bonus Gold Medal",
  "loyalty.points_per_silver_medal": "Poin bonus Silver Medal",
  "loyalty.points_per_bronze_medal": "Poin bonus Bronze Medal",
  "vip.early_benefit_limit": "Kuota benefit VIP pertama (maks. 300)",
  "vip.max_subjects": "Maks. mapel VIP (info)",
};

/** Pengaturan yang benar-benar tersimpan di database dan dipakai backend. */
export function LiveSettings() {
  const [rows, setRows] = useState<Row[]>([]);
  const [draft, setDraft] = useState<Record<string, Value>>({});
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/settings")
      .then(async (response) => {
        const body = await readJson<{ settings: Row[] }>(response);
        if (!response.ok) throw new Error((typeof body.error === "string" ? body.error : body.error?.message) ?? "Pengaturan gagal dimuat.");
        if (!active) return;
        setRows(body.settings);
        setDraft(Object.fromEntries(body.settings.map((row: Row) => [row.key, row.value])));
      })
      .catch((error: unknown) => active && setMessage(error instanceof Error ? error.message : "Pengaturan gagal dimuat."));
    return () => {
      active = false;
    };
  }, []);

  const save = async (key: string) => {
    setBusy(key);
    setMessage("");
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, value: draft[key], reason }),
      });
      const body = await readJson<{ value: Value }>(response);
      if (!response.ok) throw new Error((typeof body.error === "string" ? body.error : body.error?.message) ?? "Pengaturan gagal disimpan.");
      setRows((current) => current.map((row) => (row.key === key ? { ...row, value: body.value } : row)));
      setMessage(`${LABELS[key] ?? key} disimpan dan tercatat di audit log.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Pengaturan gagal disimpan.");
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line-soft bg-surface p-5">
      <div>
        <h2 className="font-semibold">Pengaturan aktif</h2>
        <p className="text-sm text-ink-muted">Tersimpan di database, langsung dipakai sistem, dan setiap perubahan tercatat di audit log.</p>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        Alasan perubahan (wajib, untuk audit)
        <input
          className="h-11 rounded-xl border border-line bg-surface px-3"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={500}
          placeholder="mis. Keputusan rapat panitia 12 Des"
        />
      </label>
      <div className="flex flex-col divide-y divide-line-soft">
        {rows.map((row) => {
          const value = draft[row.key];
          const dirty = value !== row.value;
          return (
            <div key={row.key} className="flex flex-wrap items-center gap-3 py-3">
              <span className="flex min-w-0 flex-[1_1_240px] flex-col">
                <span className="text-sm font-semibold">{LABELS[row.key] ?? row.key}</span>
                <span className="font-mono text-[11px] text-ink-muted">
                  {row.key} · bawaan {String(row.default)}
                </span>
              </span>
              {typeof row.default === "boolean" ? (
                <input
                  type="checkbox"
                  aria-label={LABELS[row.key] ?? row.key}
                  checked={Boolean(value)}
                  onChange={(event) => setDraft((d) => ({ ...d, [row.key]: event.target.checked }))}
                  className="size-5 accent-brand-blue"
                />
              ) : (
                <input
                  aria-label={LABELS[row.key] ?? row.key}
                  type={typeof row.default === "number" ? "number" : "text"}
                  value={String(value ?? "")}
                  onChange={(event) =>
                    setDraft((d) => ({
                      ...d,
                      [row.key]: typeof row.default === "number" ? Number(event.target.value) : event.target.value,
                    }))
                  }
                  className="h-10 w-36 rounded-xl border border-line bg-surface px-3 text-sm"
                />
              )}
              <button
                type="button"
                onClick={() => void save(row.key)}
                disabled={!dirty || reason.trim().length < 3 || busy !== ""}
                className="min-h-10 rounded-full bg-success px-4 text-sm font-semibold text-white disabled:opacity-40"
              >
                {busy === row.key ? "Menyimpan…" : "Simpan"}
              </button>
            </div>
          );
        })}
      </div>
      {message && <p role="status" className="text-sm text-ink-muted">{message}</p>}
    </section>
  );
}
