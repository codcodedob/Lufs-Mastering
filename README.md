# LUFS Mastering – Pro Plus

Batch loudness analysis, per‑section LUFS graph, mastering suggestions, upload limits, and CSV export. Uses FFmpeg `ebur128`.

## One‑Click Deploy
1. Push this folder to a GitHub repo.
2. In Vercel, click **New Project → Import**, select the repo, Deploy.
   - Install Command: `npm i`
   - Build Command: `next build`
   - Ensure **Node.js** runtime for API routes.
3. (Optional) Set env overrides for limits and Supabase keys.

## Local Dev
```bash
npm i
npm run dev   # http://localhost:3000
```

## Limits (env overrides)
```
NEXT_PUBLIC_MAX_FILES=10
NEXT_PUBLIC_MAX_FILE_MB=50
NEXT_PUBLIC_MAX_TOTAL_MB=200
```

## Notes
- Per‑section LUFS graph parses FFmpeg ebur128 logs (when available) for short‑term/momentary loudness over time.
- If timeline data is not emitted by a specific FFmpeg build, the app still returns the overall metrics.
# Mastering
