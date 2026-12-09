import type { NextConfig } from "next";

// 로그인 사용자별로 항상 최신 데이터를 보여주는 업무 시스템이라 Cache Components는 쓰지 않습니다.
const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "exceljs", "tesseract.js", "sharp", "unpdf"],
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
