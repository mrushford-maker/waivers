export async function onRequestGet(context) {
  try {
    const url = new URL(context.request.url);
    const email = (url.searchParams.get("email") || "").trim().toLowerCase();

    if (!email) {
      return json({ error: "Missing email" }, 400);
    }

    const API_KEY = context.env.SMARTWAIVER_API_KEY;
    const TEMPLATE_ID = context.env.SMARTWAIVER_TEMPLATE_ID;

    if (!API_KEY || !TEMPLATE_ID) {
      return json({ error: "Server not configured (missing env vars)" }, 500);
    }

    // Date window: last 10 days
    const now = new Date();
    const from = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);

    // Smartwaiver expects ISO 8601
    const fromDts = from.toISOString();
    const toDts = now.toISOString();

    // 1) Search
    const searchUrl = new URL("https://api.smartwaiver.com/v4/search");
    searchUrl.searchParams.set("templateId", TEMPLATE_ID);
    searchUrl.searchParams.set("email", email);
    searchUrl.searchParams.set("fromDts", fromDts);
    searchUrl.searchParams.set("toDts", toDts);
    searchUrl.searchParams.set("sort", "desc");
    // optional if you only accept verified waivers:
    // searchUrl.searchParams.set("verified", "true");

    const searchRes = await fetch(searchUrl, {
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        Accept: "application/json",
      },
    });

    const searchData = await safeJson(searchRes);
    if (!searchRes.ok) {
      return json({ error: "Smartwaiver search failed", details: searchData }, 502);
    }

    const count = searchData?.search?.count ?? 0;
    const guid = searchData?.search?.guid;

    if (!count || !guid) {
      return json({ signed: false }, 200);
    }

    // 2) Get page 0 (latest waiver first because sort=desc)
    const resultsUrl = new URL(`https://api.smartwaiver.com/v4/search/${guid}/results`);
    resultsUrl.searchParams.set("page", "0");

    const resultsRes = await fetch(resultsUrl, {
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        Accept: "application/json",
      },
    });

    const resultsData = await safeJson(resultsRes);
    if (!resultsRes.ok) {
      // If count>0 but results error, still report signed=true without details
      return json({ signed: true, waiverId: null, createdOn: null }, 200);
    }

    const first = (resultsData?.search_results && resultsData.search_results[0]) || null;

    return json({
      signed: true,
      waiverId: first?.waiverId || null,
      createdOn: first?.createdOn || null,
    }, 200);

  } catch (err) {
    return json({ error: err?.message || "Unknown error" }, 500);
  }
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

async function safeJson(res) {
  try { return await res.json(); } catch { return null; }
}

