// OpenNext adapter config for Cloudflare Workers.
// https://opennext.js.org/cloudflare
//
// No incremental cache is configured on purpose: the app has no ISR routes
// (static pages are prerendered into the asset bundle, everything else is
// rendered per request), so no R2/KV binding is needed.
import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig({});
