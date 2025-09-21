export const metadata = {
  title: "LUFS Mastering – Pro Plus",
  description: "Batch loudness analysis, per-section LUFS graphs, targets & tips"
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "ui-sans-serif, system-ui, -apple-system", background: "#0b1020", color: "#e6ecff" }}>
        <div style={{ maxWidth: 1200, margin: "36px auto", padding: "0 16px" }}>{children}</div>
      </body>
    </html>
  );
}
