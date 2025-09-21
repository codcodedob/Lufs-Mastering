// app/layout.tsx
export const metadata = {
  title: "LUFS Mastering – Pro Plus",
  description: "Batch loudness analysis, per-section LUFS graphs, targets & tips",
  icons: { icon: "/favicon.ico" },
  themeColor: "#0b1020",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={styles.body}>
        {/* Background layers */}
        <div style={styles.bgLayer} />
        <div style={styles.aurora} />
        <a href="#main" style={styles.skip}>Skip to content</a>

        {/* Page frame */}
        <div style={styles.shell}>
          {/* Header */}
          <header style={styles.header}>
            <div style={styles.titleWrap}>
              <div style={styles.badge}>Beta</div>
              <h1 style={styles.title}>LUFS Mastering — Pro Plus</h1>
              <p style={styles.subtitle}>
                Analyze integrated loudness, LRA, true peak, and per-section LUFS. Preview normalization per service.
              </p>
            </div>
            <nav style={styles.actions}>
              <a
                href="https://example.com/docs"
                target="_blank"
                rel="noreferrer"
                style={styles.linkBtn}
              >
                Docs
              </a>
              <a
                href="mailto:support@example.com"
                style={{ ...styles.linkBtn, ...styles.ghostBtn }}
              >
                Support
              </a>
            </nav>
          </header>

          {/* Content card */}
          <main id="main" style={styles.card}>
            {children}
          </main>

          {/* Footer */}
          <footer style={styles.footer}>
            <div>© {new Date().getFullYear()} Pro Plus Audio Tools</div>
            <div style={{ opacity: 0.8 }}>
              Tip: Aim for TP ≤ –1.0 dBTP for streaming; use limiter oversampling.
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}

const styles: Record<string, React.CSSProperties> = {
  body: {
    fontFamily:
      "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Inter, 'Helvetica Neue', Arial",
    background: "#0b1020",
    color: "#e6ecff",
    minHeight: "100vh",
    margin: 0,
    position: "relative",
    overflowX: "hidden",
  },

  // subtle vignette/grid base
  bgLayer: {
    position: "fixed",
    inset: 0,
    background:
      "radial-gradient(1200px 600px at 20% -10%, rgba(50,90,255,.20), transparent 60%)," +
      "radial-gradient(900px 500px at 110% 10%, rgba(255,60,120,.10), transparent 55%)," +
      "radial-gradient(800px 400px at -10% 90%, rgba(60,200,170,.10), transparent 50%)",
    pointerEvents: "none",
    zIndex: 0,
  },

  // soft aurora fog
  aurora: {
    position: "fixed",
    inset: 0,
    background:
      "conic-gradient(from 220deg at 60% 40%, rgba(255,255,255,0.06), rgba(0,0,0,0) 25% 75%, rgba(255,255,255,0.06))",
    mixBlendMode: "screen",
    filter: "blur(60px)",
    opacity: 0.6,
    pointerEvents: "none",
    zIndex: 0,
  },

  skip: {
    position: "absolute",
    left: 12,
    top: 8,
    padding: "6px 10px",
    background: "#0e1530",
    color: "#e6ecff",
    border: "1px solid #1c2b6b",
    borderRadius: 8,
    textDecoration: "none",
    transform: "translateY(-140%)",
  },

  shell: {
    position: "relative",
    zIndex: 1,
    maxWidth: 1200,
    margin: "36px auto",
    padding: "0 16px",
  },

  header: {
    display: "grid",
    gridTemplateColumns: "1fr auto",
    gap: 16,
    alignItems: "end",
    marginBottom: 16,
  },

  titleWrap: {
    display: "grid",
    gap: 6,
  },

  badge: {
    display: "inline-block",
    fontSize: 12,
    letterSpacing: 0.5,
    padding: "2px 8px",
    borderRadius: 999,
    background: "rgba(45,91,255,0.20)",
    border: "1px solid rgba(45,91,255,0.35)",
    color: "#bcd0ff",
    width: "fit-content",
  },

  title: {
    margin: 0,
    fontSize: 28,
    fontWeight: 800,
    lineHeight: 1.12,
    letterSpacing: 0.2,
    textShadow: "0 1px 0 rgba(0,0,0,0.25)",
  },

  subtitle: {
    margin: 0,
    opacity: 0.82,
    fontSize: 14,
  },

  actions: {
    display: "flex",
    gap: 10,
    alignItems: "center",
    justifyContent: "flex-end",
  },

  linkBtn: {
    padding: "8px 12px",
    borderRadius: 10,
    background: "#2d5bff",
    color: "white",
    border: "1px solid rgba(255,255,255,0.12)",
    textDecoration: "none",
    fontSize: 13,
  },

  ghostBtn: {
    background: "transparent",
    border: "1px solid #1c2b6b",
    color: "#e6ecff",
  },

  card: {
    background:
      "linear-gradient(180deg, rgba(19,26,56,0.75), rgba(14,21,48,0.75))",
    border: "1px solid rgba(28,43,107,0.75)",
    borderRadius: 16,
    padding: 16,
    boxShadow:
      "0 10px 30px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.03)",
    backdropFilter: "blur(8px)",
  },

  footer: {
    display: "flex",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 14,
    fontSize: 12,
    opacity: 0.85,
  },
};
