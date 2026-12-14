# Assignment 1. Server-Side Programming Fundamentals with Node.js

**Project idea:** Car Rental Service
**Team members:** Meyirzhan Talapbek, Nursultan Rassulov, Gabidin Kaldybek, Nurzhau Nurkhan
**Group:** SE-2503

**Main resource:** cars
**Filter field:** category (`economy`, `sedan`, `suv`, `minivan`, `luxury`)

---

## Task 0. Setup

1. Checked the installed tools: `node -v` (v24), `npm -v`, `git --version`.
2. Created the project folder and ran `npm init -y`.
3. In `package.json` added `"type": "module"` and two scripts: `"start": "node server.js"` and `"dev": "node --watch server.js"`.
4. Created the folder structure:

```
car-rental-service/
├── server.js
├── package.json
├── README.md
├── modules/
│   ├── storage.js      reading and writing data/cars.json
│   ├── router.js       picks the handler for method + path, catches errors
│   ├── validator.js    checks the body of POST /api/cars
│   ├── http-utils.js   sendJson, sendError, sendFile, readJsonBody
│   └── logger.js       request logging
├── data/cars.json
├── public/ (index.html, style.css, app.js)
└── logs/ (requests.log is created here)
```

> [Screenshot: terminal with node -v, npm -v, git --version]
> [Screenshot: package.json]
> [Screenshot: project tree in VS Code]

## Part 1. Node.js Fundamentals

### Task 1. Own modules

- The code is split into five own ES modules (`storage`, `router`, `validator`, `http-utils`, `logger`) with `export` / `import`.
- `server.js` only creates the server, connects the logger and the router, and starts listening.
- All built-in modules are imported with the `node:` prefix (`node:http`, `node:fs/promises`, `node:path`, `node:crypto`).

> [Screenshot: server.js]

### Task 2. Data file

`data/cars.json` contains 10 real car models that are rented in Astana (Toyota Camry, Hyundai Accent, Kia Sportage, Land Cruiser Prado, etc.). Each record has a unique `id` and 10 other fields of different types:

- string: `brand`, `model`, `category`, `transmission`
- number: `year`, `seats`, `pricePerDay`
- boolean: `available`
- array: `features`
- date string: `addedAt`

> [Screenshot: data/cars.json]

### Task 3. Asynchronous file reading and writing

In `modules/storage.js`:

1. `readCars()` reads the file with `await readFile()` from `node:fs/promises`.
2. If the error code is `ENOENT` (file does not exist), it creates the file with `[]` and returns an empty array, so the server does not crash.
3. If `JSON.parse()` fails, it throws an error. The router catches it and returns `500`.
4. `getAll(filters)`, `getById(id)` and `create(data)` are built on top of `readCars()` / `saveCars()`. `saveCars()` writes with `JSON.stringify(cars, null, 2)`.
5. No synchronous functions (`readFileSync`) are used anywhere.

> [Screenshot: storage.js]
> [Screenshot: 500 response when cars.json contains broken JSON + error in terminal]

## Part 2. HTTP Server and Routing

### Task 4. HTTP server

`http.createServer()` is created in `server.js`. The port is `process.env.PORT || 3000`. On start the terminal prints `Server running at http://localhost:3000`.

> [Screenshot: terminal after npm start]

### Task 5. Routing

Routing is written by hand in `modules/router.js`:

1. `new URL(req.url, 'http://localhost')` gives `pathname` and `searchParams`.
2. `/api/cars`: `GET` returns all cars or filters them by `?category=` (also `brand`, `transmission`, `available`); `POST` creates a car.
3. `/api/cars/:id` is matched with the regular expression `^/api/cars/([^/]+)$`. If the car is not found, it returns 404 `{ "error": "Car with id 42 not found" }`.
4. `/`, `/style.css`, `/app.js` are served from `public/` with the correct `Content-Type` (from a MIME map by file extension).
5. An unknown path under `/api` returns a 404 JSON error. Any other unknown path returns a simple HTML "Not Found" page.

| Method | Path | Status |
|---|---|---|
| GET | `/` | 200 text/html |
| GET | `/style.css`, `/app.js` | 200 text/css, text/javascript |
| GET | `/api/cars` | 200 |
| GET | `/api/cars?category=suv` | 200 (`[]` if nothing matches) |
| GET | `/api/cars/:id` | 200 / 404 |
| POST | `/api/cars` | 201 / 400 |
| other | unknown path | 404 |

> [Screenshot: GET /api/cars in browser or Postman]
> [Screenshot: GET /api/cars?category=suv]
> [Screenshot: GET /api/cars/3 and GET /api/cars/42]
> [Screenshot: /something HTML 404 page]

### Task 6. Reading and validating the request body

1. `readJsonBody()` in `http-utils.js` reads the body with `for await (const chunk of req)`.
2. Empty or invalid JSON returns 400 `Request body is not valid JSON`.
3. `validateCar()` in `validator.js` checks that `brand` and `model` are non-empty strings, `year` is an integer from 1990 to next year, `category` is one of the allowed values, `seats` is from 2 to 9, `pricePerDay` is a positive number, and the optional `available`, `transmission` and `features` have the right types. All problems are joined into one 400 message.
4. The `id` is generated on the server with `crypto.randomUUID()`. An `id` sent by the client is ignored.
5. The new car is saved to the file and returned with status 201.

> [Screenshot: POST valid car → 201]
> [Screenshot: POST invalid JSON → 400]
> [Screenshot: POST missing field / negative price → 400]

### Task 7. Frontend page

`public/index.html` + `app.js` + `style.css`:

- On load, `fetch('/api/cars')` gets the cars and shows them as cards (brand, model, year, category, seats, price, features, available/rented badge).
- The "Add a car" form sends `POST /api/cars` with `Content-Type: application/json`. On success the list reloads without a full page reload.
- If the server returns 400, the `error` text from the server is shown under the form in red.
- The "Filter by category" select requests `/api/cars?category=...`.
- Values from the server are escaped before insertion into HTML.
- Extra: navigation bar, "How to rent", "About us", FAQ and contacts sections; search by brand/model, sorting and "only available" on the received list; a **Rent** button that opens a dialog with date pickers and calculates the total price (long-term discount, delivery); a light/dark theme switch in the header.
- Accessibility: keyboard focus is visible everywhere, buttons are at least 44px high, each Rent button has its own name for screen readers.
- Number fields have `min`/`max` limits and do not accept a minus sign, so a negative year cannot be typed. The server still validates everything, and fields from the 400 message are highlighted in red.

> [Screenshot: main page with cards]
> [Screenshot: filter set to SUV]
> [Screenshot: form with error message from server]
> [Screenshot: new car added]

## Part 3. Logging and Error Handling

### Task 8. Request logger

`logRequest(req, res)` in `logger.js` saves `Date.now()` when the request starts and subscribes to `res.on('finish')`. When the response is sent it builds the line

```
[2026-12-12T16:54:34.954Z] GET /api/cars?category=suv 200 2ms
```

prints it with `console.log` and adds it to `logs/requests.log` with `fs.appendFile()`.

> [Screenshot: terminal with log lines]
> [Screenshot: logs/requests.log]

### Task 9. Server-side error handling

- `handleRequest()` wraps all routing in `try...catch`. Unknown errors are printed in the terminal with `console.error` and the client gets only `500 { "error": "Internal Server Error" }`.
- `BadRequestError` (bad body) becomes 400.
- A wrong method on a known path returns 405 with an `Allow` header: `Allow: GET, POST` for `/api/cars`, `Allow: GET` for `/api/cars/:id`.
- All JSON errors have one format: `{ "error": "..." }`.

Postman tests:

| Case | Request | Result |
|---|---|---|
| Invalid JSON | POST /api/cars body `{bad` | 400 |
| Missing field | POST without `category` | 400 |
| Unknown id | GET /api/cars/42 | 404 |
| Wrong method | DELETE /api/cars | 405, `Allow: GET, POST` |
| Unknown path | GET /api/unknown | 404 |

> [Screenshots: each Postman test]

## Reflection

- **Routing without Express.** We had to match the path ourselves. For `/api/cars/:id` we used a regular expression and `decodeURIComponent` for the id.
- **Reading the body.** The body comes from a stream in chunks, so we used `for await...of` and parsed JSON only after the whole body arrived. A size limit protects the server from huge bodies.
- **Different error types.** Invalid JSON from the client must be 400, but a broken data file must be 500. We made a separate `BadRequestError` class, so the `catch` in the router can tell them apart.
- **Logging the status code.** The status is not known when the request arrives, so the logger waits for the `finish` event of the response.
- **Missing data file.** On `ENOENT` the storage creates the file with an empty array, so the server keeps working.
