import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "mudamburi-pharmacy",
    entrypoint,
    compatibilityDate: "2026-12-15",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*", "/media/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ name: "mudamburi-pharmacy" }),
      MEDIA: bindings.r2({ name: "mudamburi-pharmacy-media" }),
      AI: bindings.ai({ dev: { remote: true } }),
      AI_MODEL: bindings.text("@cf/openai/gpt-oss-120b"),
      CHAT_ROOMS: bindings.durableObject({
        worker: "mudamburi-pharmacy",
        exportName: "ChatRoom",
      }),
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
      SESSION_SECRET: bindings.secret(),
      ADMIN_SETUP_TOKEN: bindings.secret(),
    },
    exports: {
      ChatRoom: exports.durableObject({ storage: "sqlite" }),
    },
    observability: { enabled: true },
  },
});
