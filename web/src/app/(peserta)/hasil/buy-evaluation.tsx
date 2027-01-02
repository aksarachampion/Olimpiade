"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/primitives";

export function BuyEvaluation({ competitionId, label }: { competitionId: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const buy = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/payments/evaluation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competitionId, idempotencyKey: crypto.randomUUID() }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message ?? "Tagihan gagal dibuat.");
      router.push("/pembayaran");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Tagihan gagal dibuat.");
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col items-start gap-2">
      <Button variant="blue" disabled={busy} onClick={() => void buy()}>{busy ? "Membuat tagihan…" : label}</Button>
      {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
    </div>
  );
}
