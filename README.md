# PDF Summary & Read Aloud

A Next.js application that extracts English/Hindi text from PDFs in the browser, generates an AI summary with Gemini, and reads the extracted text or summary aloud using the browser's speech synthesis API.

## Requirements

- Node.js 20.9 or newer
- npm
- A Google Gemini API key for AI summaries

## Local development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env.local` from `.env.example` and set `GEMINI_API_KEY`.
3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open http://localhost:3000.

## Production build

```bash
npm run build
npm run start
```

The `postinstall` script copies the matching PDF.js worker from `pdfjs-dist` into `public/`. Do not commit the generated worker; it is recreated during installation on Vercel.

## Deploy to Vercel

Import `harshpreet20/ksr` as a new Vercel project, keep the framework preset as Next.js, and set `GEMINI_API_KEY` in **Project Settings → Environment Variables** for Preview and Production. Redeploy after adding the variable.

The repository intentionally does not include `.env.local` or any API key. PDF extraction runs in the browser; only extracted text is sent to the `/api/summarize` route for Gemini summarization.

## Notes

- Scanned PDFs use Tesseract.js OCR and may need an internet connection on first use to download language data.
- The in-memory API rate limiter is best-effort on serverless infrastructure. For production traffic, replace it with a shared store such as Redis.
