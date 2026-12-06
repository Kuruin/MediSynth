"use client";

import { useSyncExternalStore } from "react";
import { PublicEmergencyCardScreen } from "@/components/emergency/public-card";
import { api } from "@/lib/supabase";

/*
 * `/emergency#<token>`: the page the Emergency card QR opens. The token is in
 * the URL fragment, which browsers never send to the web host, so it stays
 * out of its request logs; only the API sees it.
 */

function onHashChange(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

export default function PublicEmergencyCardPage() {
  const token = useSyncExternalStore(
    onHashChange,
    () => window.location.hash.slice(1),
    () => null,
  );

  return (
    <main className="flex min-h-dvh justify-center bg-surface-soft px-4 py-6 sm:py-12">
      {token === null ? null : token ? (
        <PublicEmergencyCardScreen key={token} api={api} token={token} />
      ) : (
        <p className="text-xl text-ink">
          Scan an Emergency card QR code to open the card.
        </p>
      )}
    </main>
  );
}
