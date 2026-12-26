"use client";

import { useState } from "react";

/** Bagikan tautan halaman ini (menu berbagi HP, atau salin ke clipboard). */
export function ShareLink({ title }: { title: string }) {
  const [message, setMessage] = useState("");
  const share = async () => {
    const url = window.location.origin + window.location.pathname;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        setMessage("Tautan disalin");
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setMessage(`Salin manual: ${url}`);
    }
  };
  return (
    <>
      <button type="button" onClick={() => void share()} className="inline-flex min-h-11 items-center rounded-full bg-brand-blue px-5 text-sm font-semibold text-white">Bagikan tautan</button>
      <span role="status" className="self-center text-sm text-ink-muted">{message}</span>
    </>
  );
}
