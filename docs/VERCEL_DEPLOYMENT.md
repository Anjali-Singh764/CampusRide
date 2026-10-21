# Vercel deployment

Import the repository as ONE project with repository root as Root Directory.
Use Node.js 22.x or newer supported LTS. Each service installs its own dependencies.
The root vercel.json builds frontend (Vite) and backend (Express) independently.
Public /api and /api/* go to backend without stripping the prefix; other paths go to frontend.
Frontend rewrites support refreshing React Router deep links; static assets retain filesystem precedence.

## Bindings

No internal service calls exist. The static frontend runs in the browser and calls same-origin /api.
Runtime service bindings are unavailable in browser code or during Vite builds, so no unused binding is declared.
MongoDB Atlas and SMTP are external dependencies, not Vercel services.

## Environment

Set MONGO_URI (or MONGODB_URI) to the existing Atlas database and JWT_SECRET to a strong secret in Vercel settings.
Set NODE_ENV=production. Do not upload or commit backend/.env.
Set EMAIL_USER and EMAIL_PASSWORD for verification email, and API_PUBLIC_URL to the public HTTPS site origin.
If API_PUBLIC_URL is omitted on Vercel, verification links use the deployment's VERCEL_URL.
Leave VITE_API_URL unset or use /api; never set it to localhost on Vercel.
Allow the deployment to connect through Atlas Network Access. Do not run seed/reset commands during builds.
The Express entrypoint initializes MongoDB once per warm instance, shares in-flight startup, and retries after failure.

## Verification

From repository root run npx vercel@latest dev -L (or vercel dev for a linked project).
Check /, a deep link such as /admin/dashboard, and a protected /api/admin endpoint.
API requests should return JSON, assets their original content, and frontend deep links HTML.
Before deployment, run npm test and npm run build in frontend.
A Git push is not confirmation of successful deployment: configure environment variables and inspect the Vercel build/runtime logs.
