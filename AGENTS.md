<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Commit Message Rules

Follow Conventional Commits in **Indonesian (Bahasa Indonesia)** as defined in `docs/COMMIT_RULES.md`:
- Format: `<type>(<scope>): <subject>` (Indonesian imperative lowercase, max 72 chars, no trailing period).
- Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`.
- Keep `<!-- BEGIN:nextjs-agent-rules --> ... <!-- END:nextjs-agent-rules -->` intact.

## Project Rules & Architecture

- This app runs **100% client-side in the browser** across **15 tools** (10 PDF tools + 5 Photo tools). Never add server uploads, login walls, or tracking.
- Always follow `docs/PRD.md`, `docs/DESIGN_SYSTEM.md`, and `docs/DEVELOPMENT_PLAN.md`:
  - Dynamically import heavy client libraries (`pdf-lib`, `pdfjs-dist`, `jszip`, `docx`, `mammoth`, `jspdf`, `html2canvas`, `react-easy-crop`, HEIC decoders) only inside tool routes/workers.
  - Always clean up `URL.revokeObjectURL()` and `ImageBitmap.close()` after processing or unmount.
  - Respect EXIF orientation (`imageOrientation: "from-image"`) on image operations, keep TypeScript `strict` (no `any`), and keep all UI text in natural Bahasa Indonesia.
- Verify changes with `npm run lint`, `npx tsc --noEmit`, `npm test`, and `npm run build`.


