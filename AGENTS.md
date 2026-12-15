<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

---

# Regole del Progetto: Quadri in Musica

## Panoramica
Web app Next.js (deploy automatico su Vercel tramite push su GitHub) che analizza dipinti e li traduce in musica generativa tramite Web Audio API.

## Regole Operative e Risparmio Quota
1. **Solo file locali:** Lavora esclusivamente sui file presenti sul disco. Non usare server MCP o API remote di GitHub.
2. **Esclusioni rigide:** Non leggere, indicizzare o cercare dentro `.next/`, `dist/`, `build/`, `.vercel/`, `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml` o asset immagine pesanti. Ignora anche `node_modules/`, con l'unica eccezione di `node_modules/next/dist/docs/` quando devi verificare le convenzioni di questa versione di Next.js.
3. **Lettura mirata:** Apri solo i file strettamente necessari al task corrente; evita scansioni indiscriminate dell'intero repository.
4. **Git manuale:** Non eseguire `git commit` o `git push` in autonomia. La sincronizzazione con GitHub/Vercel viene gestita manualmente dopo aver testato le modifiche in locale.
5. **Piano sintetico prima delle modifiche:** Prima di modificare il motore audio o aggiungere nuovi connettori, indica in 3-4 righe quali file creerai o modificherai.

## Architettura e Convenzioni Tecniche
- **Motore Audio:** Mantieni separata l'analisi visiva/cromatica dalla sintesi Web Audio (`triggerPunchyKick`, `compileScore`, `BASS_PATTERNS`, `LEAD_STYLES`).
- **Connettori Museali:** Centralizza le chiamate alle collezioni esterne in moduli dedicati lato server/API route per evitare problemi CORS, normalizzare i metadati delle opere (titolo, autore, data, URL immagine ad alta risoluzione, museo di origine) e gestire fallback puliti se un endpoint è lento o non disponibile.