import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "세무 거래처 관리",
  description: "세무사무소 통합 거래처 및 세무신고 업무관리",
  robots: { index: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
