# Car Rental Service

WT2 Assignment 1: a web server on plain Node.js (no Express), using only
`node:http`, `node:fs/promises`, `node:path`, `node:url`, `node:crypto`.

- Main resource: **cars**
- Filter field: **category** (`economy`, `sedan`, `suv`, `minivan`, `luxury`).
  The API also accepts `brand`, `transmission` and `available` as filters.

## Run

```bash
npm start        # http://localhost:3000
npm run dev      # restarts on file changes
PORT=8080 npm start
```

Requires Node.js 22+ (uses `import.meta.dirname`).

## Structure

```
server.js              creates the server, connects logger and router
modules/router.js      matches method + path, calls handlers, catches errors (500)
modules/storage.js     getAll / getById / create on data/cars.json (async fs)
modules/validator.js   checks the POST body
modules/http-utils.js  sendJson, sendError, sendFile, readJsonBody
modules/logger.js      logs every request to terminal and logs/requests.log
data/cars.json         10 cars
public/                index.html, style.css, app.js (frontend)
logs/requests.log      created on first request
```

## API

| Method | Path | Result |
|---|---|---|
| GET | `/` | HTML page |
| GET | `/style.css`, `/app.js` | static files |
| GET | `/api/cars` | all cars |
| GET | `/api/cars?category=suv` | filtered cars (`[]` if none) |
| GET | `/api/cars/:id` | one car, or 404 |
| POST | `/api/cars` | creates a car: 201, or 400 |
| other method on `/api/cars` | | 405 + `Allow: GET, POST` |
| other method on `/api/cars/:id` | | 405 + `Allow: GET` |
| unknown `/api/...` | | 404 JSON |
| unknown other path | | 404 HTML |

All JSON errors look like `{ "error": "message" }`.

Example POST body:

```json
{
  "brand": "Toyota",
  "model": "Corolla",
  "year": 2022,
  "category": "sedan",
  "transmission": "automatic",
  "seats": 5,
  "pricePerDay": 20000,
  "available": true,
  "features": ["bluetooth", "rear camera"]
}
```

Required: `brand`, `model`, `year` (1990 to next year), `category`, `seats` (2 to 9),
`pricePerDay` (> 0). Optional: `transmission`, `available`, `features`.
The `id` is generated on the server with `crypto.randomUUID()`.
