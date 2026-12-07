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
    <main id="main" className="min-h-dvh bg-canvas px-4 py-8 sm:px-6 sm:py-12">
      {token === null ? null : token ? (
        <PublicEmergencyCardScreen key={token} api={api} token={token} />
      ) : (
        <p className="mx-auto max-w-reading rounded-tile bg-subtle p-6 text-body-lg text-ink">
          Scan an Emergency card QR code to open the card.
        </p>
      )}
    </main>
  );
}
