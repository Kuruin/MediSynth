import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Accept an invite" };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
