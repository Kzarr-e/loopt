import type { NextConfig } from "next";

// Every screen in Loopt shows live data (calendars, holds, bookings), so we
// keep the classic "render on every request" model instead of Cache Components.
// See DECISIONS.md.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
