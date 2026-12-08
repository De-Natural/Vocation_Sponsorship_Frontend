# Vocation Sponsorship: frontend

The website for the Vocation Sponsorship Platform (Next.js 16).

1. Start the backend first (see the README in `Vocation sponsorship Backend`).
2. `npm install`
3. `npm run dev`, then open http://localhost:3000

Requests to `/api` and `/storage` are passed to the backend. If it isn't on
`http://localhost:4000`, copy `.env.example` to `.env.local` and set `BACKEND_URL`.

All amounts are naira. Gifts from abroad are charged in the giver's currency by
Stripe and converted by the backend.
