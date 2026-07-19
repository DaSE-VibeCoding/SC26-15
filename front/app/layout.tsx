import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NutriChat | AI 动态饮食助手",
  description: "NutriChat 是一个结合用户建档、饮食计划和动态调整的 AI 营养助手。",
  icons: {
    icon: "/bear-original.png",
    shortcut: "/bear-original.png",
    apple: "/bear-original.png"
  }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
