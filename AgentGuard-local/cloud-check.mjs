import { cloudHealth } from "./cloud.mjs";
const auth = await cloudHealth();
console.log(auth.message);
if (!auth.available) process.exitCode = 1;
else {
  const endpoint = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const apikey =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  try {
    const r = await fetch(
      new URL("/rest/v1/workspaces?select=id&limit=0", endpoint),
      {
        headers: { apikey },
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      }
    );
    const result = await r.json().catch(() => null);
    if (r.ok && Array.isArray(result) && !result.length)
      console.log(
        "Workspace endpoint reachable. Sign in to verify membership and permissions."
      );
    else if ([401, 403].includes(r.status) && result?.code === "42501")
      console.log(
        "Data API reachable. Workspace access requires an authenticated account."
      );
    else {
      console.error(
        "Workspace endpoint check failed. HTTP",
        r.status,
        result?.code === "PGRST205"
          ? "Check the workspaces table and exposed schema."
          : "Check Data API configuration."
      );
      process.exitCode = 1;
    }
  } catch {
    console.error("Cannot reach the Supabase Data API.");
    process.exitCode = 1;
  }
}
