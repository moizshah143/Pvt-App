import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: corsHeaders });

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Authentication required" }), { status: 401, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const turnKeyId = Deno.env.get("TURN_KEY_ID");
  const turnKeySecret = Deno.env.get("TURN_KEY_API_TOKEN");
  if (!supabaseUrl || !anonKey || !turnKeyId || !turnKeySecret) {
    return new Response(JSON.stringify({ error: "TURN service is not configured yet" }), { status: 503, headers: corsHeaders });
  }

  const supabase = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return new Response(JSON.stringify({ error: "Valid sign-in required" }), { status: 401, headers: corsHeaders });
  }

  try {
    const response = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(turnKeyId)}/credentials/generate-ice-servers`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${turnKeySecret}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ttl: 43200, customIdentifier: user.id }),
      },
    );
    if (!response.ok) {
      return new Response(JSON.stringify({ error: "TURN credential service unavailable" }), { status: 502, headers: corsHeaders });
    }
    const data = await response.json();
    if (!Array.isArray(data?.iceServers) || !data.iceServers.some((server: any) => String(server.urls).includes("turn:") || String(server.urls).includes("turns:"))) {
      return new Response(JSON.stringify({ error: "TURN provider returned invalid ICE configuration" }), { status: 502, headers: corsHeaders });
    }
    return new Response(JSON.stringify({ iceServers: data.iceServers, expiresIn: 43200 }), {
      status: 200,
      headers: { ...corsHeaders, "Cache-Control": "no-store" },
    });
  } catch {
    return new Response(JSON.stringify({ error: "Could not generate TURN credentials" }), { status: 502, headers: corsHeaders });
  }
});
