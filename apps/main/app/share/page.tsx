"use client";

import { useSyncExternalStore } from "react";
import { SharedRecordScreen } from "@/components/share/shared-record";
import { api } from "@/lib/supabase";

/*
 * `/share#<token>`: the page a Share link opens. The token is in the URL
 * fragment, which browsers never send to the web host, so it stays out of
 * its request logs; only the API sees it.
 */

function onHashChange(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

export default function SharedRecordPage() {
  const token = useSyncExternalStore(
    onHashChange,
    () => window.location.hash.slice(1),
    () => null,
  );

  return (
    <main className="flex min-h-dvh justify-center bg-surface-soft px-4 py-6 sm:py-12">
      {token === null ? null : token ? (
        <SharedRecordScreen key={token} api={api} token={token} />
      ) : (
        <p className="text-xl text-ink">
          Open a Share link or scan its QR code to see the record.
        </p>
      )}
    </main>
  );
}
