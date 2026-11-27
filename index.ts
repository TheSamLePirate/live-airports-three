import index from "./index.html";

const port = Number(process.env.PORT ?? 3000);
// black-hole-gpu assets are read-only: served straight from there, never copied
const ASSETS = new URL("../black-hole-gpu/assets/", import.meta.url).pathname;

const server = Bun.serve({
  port,
  routes: {
    "/": index,
    "/runways/*": async (req) => {
      const path = new URL(req.url).pathname.replace(/^.*\/runways\//, "");
      if (path.includes("..")) return new Response("bad path", { status: 400 });
      const file = Bun.file(`${ASSETS}runways/${path}`);
      if (!(await file.exists())) return new Response("not found", { status: 404 });
      return new Response(file);
    },
  },
  fetch() {
    return new Response("not found", { status: 404 });
  },
});
console.log(`live-airports-three → http://localhost:${server.port}`);
