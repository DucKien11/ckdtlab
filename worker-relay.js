/**
 * Cầu nối Cloudflare Worker (Miễn phí) cho phép NHIỀU NGƯỜI DÙNG cùng vào web
 * https://duckien11.github.io/ckdtlab/ upload ảnh mạch mà không ai phải nhập GitHub Token,
 * đồng thời giữ an toàn Token ở phía server (không bị GitHub khóa/thu hồi).
 *
 * Cách bật nhanh (1 phút):
 * 1. Vào https://dash.cloudflare.com -> Workers & Pages -> Create Worker -> dán code này -> Deploy.
 * 2. Vào Settings -> Variables and Secrets của Worker -> Add Secret tên: GITHUB_TOKEN (dán github_pat_... vào).
 * 3. Copy URL Worker (vd: https://ckdtlab-relay.<ten>.workers.dev) điền vào hằng số SHARED_RELAY_URL ở đầu file app.js.
 */
const OWNER = "DucKien11";
const REPO = "ckdtlab";
const BRANCH = "main";
const VALID_LESSONS = new Set(["9.1","9.2","10.2","11.1","11.2","12.1","12.2","13.1","13.2","14.1","15.1","15.2"]);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

async function ghApi(env, path, method = "GET", bodyObj = null) {
  const res = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}${path}`, {
    method,
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "CKDTLAB-Worker-Relay",
      ...(bodyObj ? { "Content-Type": "application/json" } : {})
    },
    body: bodyObj ? JSON.stringify(bodyObj) : undefined
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || `GitHub ${res.status}`);
  return data;
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return Response.json({ ok: true }, { headers: CORS });
    }

    if (url.pathname === "/upload-circuit" && request.method === "POST") {
      try {
        const { lessonId, files = [], removedImages = [], newTinkercadId = "", removeTinkercad = false } = await request.json();
        if (!VALID_LESSONS.has(lessonId)) throw new Error("Mã bài không hợp lệ.");

        const uploadedPaths = [];
        for (const f of files) {
          if (!/^images\/[0-9a-zA-Z._-]+\.(png|jpg|jpeg|webp|gif)$/.test(f.path)) {
            throw new Error("Đường dẫn ảnh không hợp lệ.");
          }
          await ghApi(env, `/contents/${f.path}`, "PUT", {
            message: `Shared upload ${f.path} (Bài ${lessonId})`,
            content: f.base64,
            branch: BRANCH
          });
          uploadedPaths.push(f.path);
        }

        const cFile = await ghApi(env, `/contents/data/circuits.json?ref=${BRANCH}`);
        const decoded = new TextDecoder().decode(Uint8Array.from(atob(cFile.content.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
        const circuits = JSON.parse(decoded);
        circuits.items = circuits.items || {};

        const prev = circuits.items[lessonId] || { images: [], tinkercadId: "" };
        const removedSet = new Set(removedImages);
        const mergedImages = Array.from(new Set([...(prev.images || []), ...uploadedPaths])).filter((p) => !removedSet.has(p));
        const finalTc = newTinkercadId ? newTinkercadId : (removeTinkercad ? "" : (prev.tinkercadId || ""));

        circuits.version = (Number(circuits.version) || 1) + 1;
        circuits.items[lessonId] = { images: mergedImages, tinkercadId: finalTc };

        const newJson = JSON.stringify(circuits, null, 2) + "\n";
        const jsonBytes = new TextEncoder().encode(newJson);
        let bin = "";
        for (let i = 0; i < jsonBytes.length; i++) bin += String.fromCharCode(jsonBytes[i]);
        const b64Json = btoa(bin);
        await ghApi(env, `/contents/data/circuits.json`, "PUT", {
          message: `Update circuits.json (Bài ${lessonId})`,
          content: b64Json,
          branch: BRANCH,
          sha: cFile.sha
        });

        return Response.json({ ok: true, entry: circuits.items[lessonId] }, { headers: CORS });
      } catch (err) {
        return Response.json({ ok: false, error: err.message }, { status: 400, headers: CORS });
      }
    }

    return new Response("CKDTLAB Relay", { headers: CORS });
  }
};
