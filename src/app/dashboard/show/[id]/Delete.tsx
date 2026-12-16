"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function Delete({ id }: { id: string }) {
  const router = useRouter();
  const [state, setState] = useState<"" | "sure" | "busy" | "failed">("");
  async function go() {
    if (state !== "sure" && state !== "failed") return setState("sure");
    setState("busy");
    const res = await fetch("/api/show", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", guid: id }) }).catch(() => null);
    if (!res?.ok) return setState("failed");
    router.replace("/dashboard/show"); router.refresh();
  }
  return (
    <button type="button" disabled={state === "busy"} onClick={go} style={{ background: "none", border: 0, color: "#e0736c", padding: 12, cursor: "pointer" }}>
      {state === "" ? "Delete" : state === "sure" ? "Tap again to delete it for good" : state === "busy" ? "Deleting…" : "That didn't work. Tap to try again."}
    </button>
  );
}
