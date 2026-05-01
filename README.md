# Boggle (multiplayer)

Monorepo: **React + Vite** client, **Express + Socket.IO** server, shared TypeScript types.

## Requirements

- Node.js 20+ (recommended)

## Setup

```bash
npm install
```

## Development

Runs shared (`tsc -w`), server (`tsx watch`), and client (`vite`) together:

```bash
npm run dev
```

- Client: `http://localhost:5173` (default Vite port)
- Server: `http://0.0.0.0:8787` — the client uses your browser hostname so phones on the same LAN can connect.

Optional server env:

- `PORT` — default `8787`
- `CLIENT_ORIGIN` — allowed CORS origin for dev (LAN origins are also allowed in development)

## Production build

```bash
npm run build
```

Run the server from `server` with `npm run start` after build; serve `client/dist` with any static host or `vite preview`.

## License

ISC (see `package.json`).
