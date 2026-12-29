import type { NextConfig } from "next";
const csp = [
  "default-src 'self'", "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""), "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org", "font-src 'self' data:", "connect-src 'self'", "media-src 'self' blob:", "frame-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'",
].join("; ");
const config: NextConfig = {
  output: "standalone", poweredByHeader: false, reactStrictMode: true,
  serverExternalPackages: ["pdfkit", "exceljs", "bullmq", "ioredis", "imapflow", "mailparser", "nodemailer", "@prisma/adapter-pg", "pg", "sanitize-html"],
  outputFileTracingIncludes: { "/api/v1/[[...path]]": ["./assets/**/*", "./node_modules/pdfkit/js/data/**/*"] },
  experimental: { optimizePackageImports: ["lucide-react", "recharts", "date-fns"] },
  async headers() {
    return [{ source: "/((?!api/).*)", headers: [{ key: "Content-Security-Policy", value: csp }] },
      { source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=(self)" }, { key: "Strict-Transport-Security", value: "max-age=31536000" }] }];
  },
};
export default config;
