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
modules/storage.js     getAll / getById / create / update on data/cars.json (async fs)
modules/validator.js   checks the POST body
modules/photos.js      checks uploaded photos and saves them to data/photos
modules/rentals.js     bookings in data/rentals.json and the price rules
modules/http-utils.js  sendJson, sendError, sendFile, readJsonBody
modules/logger.js      logs every request to terminal and logs/requests.log
data/cars.json         10 cars
data/photos/           uploaded car photos
public/                one HTML file per page, style.css, app.js, logo.png
logs/requests.log      created on first request
```

## Pages

| URL | Page |
|---|---|
| `/` | home: fleet numbers and recently added cars |
| `/cars` | all cars with filter, search, sorting, rent dialog, "Add photo" |
| `/how-to-rent` | steps and what you need |
| `/about` | about the (fictional) company and sample rental terms |
| `/faq` | questions |
| `/contacts` | phone and office |
| `/add-car` | form to add a car, with an optional photo |

### Navigation

- Computer (wider than 1000px): a sidebar on the left that folds to an icon rail with the
  arrow button; the choice is remembered in `localStorage`.
- Phone: a floating bottom tab bar with five pages; the current tab opens to show its name.
  FAQ and "Add a car" are linked from the footer of every page.
- Both are rebuilt from the "Sidebar collapse" and "Bottom bar" components on
  designbookmark.com with the same spring values (stiffness / damping): sidebar width 260/24,
  arrow 300/22, highlight 380/28, labels 300/26; tab label 300/26, icon pop 520/14,
  tab highlight 340/28. The small spring engine is at the end of `public/app.js`.

## API

| Method | Path | Result |
|---|---|---|
| GET | `/api/cars` | all cars |
| GET | `/api/cars?category=suv` | filtered cars (`[]` if none) |
| GET | `/api/cars/:id` | one car, or 404 |
| POST | `/api/cars` | creates a car: 201, or 400 |
| POST | `/api/cars/:id/photo` | adds or replaces the photo: 200, 400 or 404 |
| POST | `/api/cars/:id/rent` | books the car: 201, 400 (bad data), 404, or 409 (already rented) |
| POST | `/api/cars/:id/return` | the car is back: 200, 404, or 409 (not rented) |
| GET | `/api/rentals` | every booking from `data/rentals.json` |
| GET | `/photos/:name` | an uploaded photo, or the HTML 404 page |
| other method on `/api/cars` | | 405 + `Allow: GET, POST` |
| other method on `/api/cars/:id` | | 405 + `Allow: GET` |
| other method on `/api/cars/:id/photo`, `/rent`, `/return` | | 405 + `Allow: POST` |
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
  "features": ["bluetooth", "rear camera"],
  "photo": "data:image/jpeg;base64,..."
}
```

Required: `brand`, `model`, `year` (1990 to next year), `category`, `seats` (2 to 9),
`pricePerDay` (> 0). Optional: `transmission`, `available`, `features`, `photo`.
The `id` is generated on the server with `crypto.randomUUID()`.

### Photos

The ten starting cars use photos from Wikimedia Commons under free licences
(CC BY-SA, CC BY, CC0). Each record keeps `photoCredit` (author, licence, source page),
and the site shows the credit on every photo, as the licences require.

- Sent as a data URL inside JSON, so no multipart parser is needed.
- The browser makes the image at most 1280px wide or high before sending it.
- The server accepts JPG, PNG and WebP up to 3 MB and checks the first bytes of the
  file, so a text file renamed to `.png` is rejected with 400.
- Files get a random name (`crypto.randomUUID()`) and are served from `/photos/`.
  Only names in that format are served, so `/photos/../server.js` cannot leak files.

### Renting a car

`POST /api/cars/:id/rent` with
`{ "from": "2026-12-20", "to": "2026-12-23", "delivery": true, "customerName": "Your Name", "phone": "+7 700 000 00 00" }`.

- The server checks the dates (not in the past, 1 to 90 days), the name and the phone,
  and works out the price itself: days × price, −10% from 7 days, −20% from 30 days, +5 000 ₸ delivery.
- The booking is saved to `data/rentals.json`, and the car gets `available: false` and
  `rentedUntil` in `data/cars.json`.
- `POST /api/cars/:id/return` puts the car back (`available: true`) and marks the booking `returned`.
