import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/supabase/server";

// Only ever redirect to a path on this site.
const safe = (n: string | null) => (n && n.startsWith("/") && !n.startsWith("//") ? n : "/dashboard");

export async function GET(req: Request) {
  const { searchParams, origin } = new URL(req.url);
  const code = searchParams.get("code");
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = safe(searchParams.get("next"));

  const supabase = await supabaseServer();
  let failed = true;
  // Short reason, shown on the login page so a failed sign-in can be diagnosed.
  let why = searchParams.get("error_description") || searchParams.get("error") || (code || token_hash ? "" : "no_code");
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    failed = !!error;
    if (error) why = error.message;
  } else if (token_hash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash });
    failed = !!error;
    if (error) why = error.message;
  }
  const q = `error=1${why ? `&why=${encodeURIComponent(why.slice(0, 120))}` : ""}`;
  return NextResponse.redirect(`${origin}${failed ? `/login?${q}` : next}`);
}
