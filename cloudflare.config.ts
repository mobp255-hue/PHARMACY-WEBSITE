import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "mudamburi-pharmacy",
    entrypoint,
    workersDev: false,
    previewUrls: false,
    domains: ["mudamburipharmacy.co.zw", "www.mudamburipharmacy.co.zw"],
    compatibilityDate: "2026-12-15",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({
        id: "fdd6a876-ddf7-4642-b7cf-ba3553d9fedd",
        name: "mudamburi-pharmacy",
      }),
      AI: bindings.ai({ dev: { remote: true } }),
      AI_MODEL: bindings.text("@cf/openai/gpt-oss-120b"),
      IMAGEKIT_URL_ENDPOINT: bindings.text("https://ik.imagekit.io/5yuzbftiw"),
      IMAGEKIT_PUBLIC_KEY: bindings.text("public_MskJFxekshqlP4MfMEU+7gCouFU="),
      IMAGEKIT_PRIVATE_KEY: bindings.secret(),
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
      SESSION_SECRET: bindings.secret(),
    },
    exports: {
      ChatRoom: exports.durableObject({ storage: "sqlite" }),
      AiRateLimiter: exports.durableObject({ storage: "sqlite" }),
    },
    observability: { enabled: true },
  },
});
