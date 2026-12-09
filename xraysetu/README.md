# MedAdapt AI Frontend (`xraysetu`)

Next.js 15 / React 19 / TypeScript web interface for MedAdapt AI.

## Environment Setup

```powershell
Copy-Item .env.example .env.local
```

Default configuration expects the Django API at `http://localhost:8000` (`NEXT_PUBLIC_API_URL`).

## Available Commands

```powershell
npm ci
npm run dev          # Development server (http://localhost:3000)
npm run lint         # ESLint check
npm run typecheck    # TypeScript verification
npm test -- --run    # Vitest + React Testing Library suite
npm run build        # Standalone production build (.next/)
npm start            # Start production build locally
```

See the root [README.md](../README.md) and [docker-compose.yml](../docker-compose.yml) for full-stack startup and containerized deployment.
