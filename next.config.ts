import type { NextConfig } from "next";

/** Nest backend origin (no trailing slash, no /api/v1). Server-side only: the browser talks to /nest-api. */
const API_ORIGIN = (process.env.NEST_API_ORIGIN ?? "https://nest-event-api.deployment.cc").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  images: {
    // Uploaded files are served straight from /public/uploads without optimization.
    unoptimized: false,
    // Event covers, avatars and post media come from the API's storage bucket / CDN.
    remotePatterns: [{ protocol: "https", hostname: "**" }],
  },
  async rewrites() {
    return {
      // The API does not send Access-Control-Allow-Origin for the web app's origin and does not
      // allow the X-Event-Access / X-Ticket-Access-Code headers cross-origin, so every API call
      // goes through this same-origin proxy instead of straight to the API host.
      beforeFiles: [{ source: "/nest-api/:path*", destination: `${API_ORIGIN}/api/v1/:path*` }],
      // Files written to public/uploads at runtime aren't guaranteed to be served by
      // `next start`; anything the public folder doesn't resolve falls back to the
      // upload route, which streams it from disk.
      afterFiles: [{ source: "/uploads/:name", destination: "/api/upload/:name" }],
    };
  },
};

export default nextConfig;
