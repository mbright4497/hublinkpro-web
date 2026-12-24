import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { confirmListingEmail } from "@/lib/autopublish";

export const metadata: Metadata = { title: "Confirm your email | HubLinkPro", robots: { index: false } };

// A button, not a bare link: mail scanners open links on their own, and that must not count as a confirmation.
async function confirm(formData: FormData) {
  "use server";
  const ok = await confirmListingEmail(String(formData.get("u") ?? ""), String(formData.get("s") ?? ""));
  redirect(`/confirm-listing?done=${ok ? "1" : "0"}`);
}

export default async function ConfirmListing({ searchParams }: { searchParams: Promise<{ u?: string; s?: string; done?: string }> }) {
  const { u = "", s = "", done } = await searchParams;
  return (
    <div className="page">
      {done === "1" ? (
        <>
          <h1>Email confirmed</h1>
          <p className="lead">Thanks. We&apos;ll review your page before it goes live.</p>
        </>
      ) : done === "0" || !u || !s ? (
        <>
          <h1>That link didn&apos;t work</h1>
          <p className="lead">Sign in to your dashboard and send yourself a new one.</p>
          <a className="btn-primary" href="/login">Sign in</a>
        </>
      ) : (
        <>
          <h1>Confirm your email</h1>
          <p className="lead">Press the button to confirm you set up this page.</p>
          <form action={confirm}>
            <input type="hidden" name="u" value={u} />
            <input type="hidden" name="s" value={s} />
            <button className="btn-primary" type="submit">Confirm my email</button>
          </form>
        </>
      )}
    </div>
  );
}
