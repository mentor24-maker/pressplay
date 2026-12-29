"use client";
/** "Retry" for a dashboard that could not be read (PP-128): asks the server to build the page again. */
import { useTransition } from "react";
import { useRouter } from "next/navigation";

export default function RetryButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" className="btn" disabled={pending} onClick={() => start(() => router.refresh())}>
      {pending ? "Trying again…" : "Retry"}
    </button>
  );
}
