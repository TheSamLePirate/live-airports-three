import index from "./index.html";

const port = Number(process.env.PORT ?? 3000);
// black-hole-gpu assets are read-only: served straight from there, never copied
const ASSETS = new URL("../black-hole-gpu/assets/", import.meta.url).pathname;

const server = Bun.serve({
  port,
  routes: {
    "/": index,
    "/earth-surface/*": async (req) => {
      const path = new URL(req.url).pathname.replace(/^.*\/earth-surface\//, "");
      if (path.includes("..")) return new Response("bad path", { status: 400 });
      const file = Bun.file(`${ASSETS}earth-surface/${path}`);
      if (!(await file.exists())) return new Response("not found", { status: 404 });
      return new Response(file);
    },
    "/basis/*": async (req) => {
      const path = new URL(req.url).pathname.replace(/^.*\/basis\//, "");
      if (path.includes("..") || !/^[\w.]+$/.test(path)) return new Response("bad path", { status: 400 });
      const file = Bun.file(`./node_modules/three/examples/jsm/libs/basis/${path}`);
      if (!(await file.exists())) return new Response("not found", { status: 404 });
      return new Response(file);
    },
    "/traffic/*": async (req) => {
      const path = new URL(req.url).pathname.replace(/^.*\/traffic\//, "");
      if (path.includes("..")) return new Response("bad path", { status: 400 });
      const file = Bun.file(`${ASSETS}traffic/${path}`);
      if (!(await file.exists())) return new Response("not found", { status: 404 });
      return new Response(file);
    },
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
