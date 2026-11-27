import index from "./index.html";

const port = Number(process.env.PORT ?? 3000);
const server = Bun.serve({
  port,
  routes: { "/": index },
  fetch(req) {
    return new Response("not found", { status: 404 });
  },
});
console.log(`live-airports-three → http://localhost:${server.port}`);
