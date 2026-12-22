# Astana Car Rental

WT2 project of group SE-2503. Assignment 1 was a plain Node.js server (git tag `assignment-1`);
Assignment 2 moved it to **Express 5** with a layered architecture; Assignment 3 keeps the same endpoints and pages
but stores the data in **PostgreSQL** (package `pg`, SQL written by hand) and adds one external API.

- Main table: **cars**; second table: **categories** (one category has many cars), also the main filter
- Third table: **rentals**, because bookings may no longer be kept in a JSON file
- Photos stay as files in `data/photos/`, the table keeps only their addresses

## Run

Requires Node.js 22+ and PostgreSQL (tested on version 18).

1. `npm install`
2. Copy `.env.example` to `.env` and write your PostgreSQL password in `DATABASE_URL`.
3. `npm run db:setup`: creates the database if it does not exist, runs `db/schema.sql` and `db/seed.sql`, adds sample bookings.
4. `npm start` and open http://localhost:3000. The terminal shows the time from the database.

```bash
npm run dev        # restarts on file changes
npm run seed:demo  # a fresh sample booking history for the last 30 days (replaces all bookings)
npm run db:reset   # DELETES all tables with their data and creates them again
```

Without the script: create an empty database in pgAdmin and run `schema.sql`, then `seed.sql` in the Query Tool.

## Database

![ER diagram](db/er-diagram.svg)

- `cars.category_id` is `ON DELETE RESTRICT`: the database refuses to delete a category that still has cars.
- `rentals.car_id` is `ON DELETE SET NULL`: old bookings stay for the revenue statistics when a car is deleted.
- `cars.plate` is `UNIQUE`; a unique index allows one active booking per car, so two people cannot book it at the same moment.
- Booking changes two tables in one transaction: the car becomes unavailable and the booking is saved, or neither.

## Architecture

```
server.js                     starts the HTTP server (app.listen), prints the database time
config/env.js, config/db.js   reads .env; one pool of PostgreSQL connections for all repositories
db/schema.sql, db/seed.sql    CREATE TABLE and INSERT commands; db/setup.js runs them
app.js                        express(), middleware, routers, static files, 404, error handler
routes/cars.routes.js         express.Router(): paths and methods -> middleware -> controller
routes/                       also rentals, categories, external and admin routes
controllers/cars.controller.js     reads req (params, query, body), calls a service, sends res
controllers/                  also rentals, categories, external and admin controllers
controllers/pages.controller.js    car page, admin page, HTML 404 page
services/cars.service.js      business logic: rules, categories of a car, stats (no req/res)
services/rentals.service.js   renting and returning, price rules
services/external.service.js  asks the external API with fetch() and keeps 3 fields
services/admin.service.js     admin code and sessions
repositories/cars.repository.js        SQL for cars: JOIN with the category, WHERE, ORDER BY, LIMIT
repositories/categories.repository.js  SQL for categories
repositories/rentals.repository.js     SQL for bookings
repositories/database.repository.js    SELECT NOW() and transactions
repositories/photos.repository.js      files in data/photos
middleware/requestId.js       id for every request (X-Request-Id, logs, error bodies)
middleware/logger.js          one line per request in the terminal and logs/requests.log
middleware/validate.js        reusable validation for POST, PUT, PATCH, rent and query strings
middleware/adminSession.js    admin cookie, 401 for admin-only routes
middleware/methodNotAllowed.js  405 with an Allow header
middleware/notFound.js        JSON 404 for unknown /api routes
middleware/errorHandler.js    one place that turns every error into a JSON answer
utils/carRules.js             field rules and business rules for a car
utils/photo.js                checks uploaded images
utils/errors.js               error classes with HTTP status codes
public/                       pages, style.css, app.js (front end), logo.png, 404.html
```

Rules the layers follow: routes hold no logic, controllers never touch the database, services never
see `req`/`res`, SQL is written only in repositories (plus the setup files in `db/`), and user values go into a
query only as parameters (`$1`, `$2`).

## API

| Method | Path | Result |
|---|---|---|
| GET | `/api/cars` | `{ data, pagination }`, see query parameters below |
| GET | `/api/cars/stats` | fleet numbers for the home page; the admin also gets revenue and bookings |
| GET | `/api/cars/:id` | one car, 400 if the id is not a number, or 404 |
| POST | `/api/cars` | creates a car: 201, 400, or 409 if the number plate is taken |
| PUT | `/api/cars/:id` | replaces all editable fields: 200, 400, 404, 409 |
| PATCH | `/api/cars/:id` | changes the sent fields: 200, 400, 404, 409 |
| DELETE | `/api/cars/:id` | 204 with an empty body, 404, or 409 if the car is rented |
| POST | `/api/cars/:id/photo` | adds or replaces the photo: 200, 400, 404 |
| POST | `/api/cars/:id/rent` | books the car: 201, 400, 404, 409 (already rented) |
| POST | `/api/cars/:id/return` | the car is back: 200, 404, 409 (not rented) |
| GET | `/api/categories` | all categories: `id`, `name`, `title`, `description` |
| GET | `/api/external?query=toyota` | models of a brand from the external API: 200, 400 (no query), 404 (nothing found), 502 (the API failed) |
| GET | `/api/rentals?carId=&status=` | bookings (admin) |
| POST | `/api/admin/login` | `{ "code" }`: 200 and a session cookie, 400, 401 (wrong code), 429 (5 wrong codes, wait a minute) |
| POST | `/api/admin/logout` | 204 |
| GET | `/api/admin/session` | `{ "admin": true or false }` |
| other method on a known path | | 405 + `Allow` header |
| unknown `/api/...` | | 404 JSON |

### Query parameters of `GET /api/cars`

| Parameter | Example | Notes |
|---|---|---|
| `category` | `?category=suv` | the project filter |
| `brand`, `transmission`, `available` | `?available=true` | more filters |
| `search` | `?search=kia` | case-insensitive part of brand, model, category or a feature |
| `sort` | `?sort=price` | `price`, `year`, `brand`, `seats`, `added` |
| `order` | `?order=desc` | `asc` (default) or `desc` |
| `page`, `limit` | `?page=2&limit=5` | defaults 1 and 10, `limit` up to 50 |

All parameters work together. A wrong value or an unknown parameter gives 400; no matches give
`{ "data": [], ... }`.

```
GET /api/cars?category=suv&search=toyota&sort=price&order=desc&page=1&limit=5
{ "data": [ ... ], "pagination": { "page": 1, "limit": 5, "totalItems": 2, "totalPages": 1 } }
```

### Validation

Required for POST and PUT: `brand`, `model`, `year` (1990 to next year), `categoryId`
(or `category` with its name, as in Assignment 2),
`seats` (2 to 9), `pricePerDay` (1 000 to 1 000 000). Optional: `transmission`, `available`,
`features`, `plate` (like 123 AB 01), and `photo` on POST. Technical specs, all optional: `fuel` (petrol, diesel, hybrid,
electric), `engine` (0.6 to 8 L), `power` (40 to 1 500 hp), `drive` (fwd, rwd, awd, 4wd), `doors` (2 to 5),
`color`, `consumption` (1 to 30 L / 100 km), `luggage` (50 to 3 000 L). `id`, `addedAt`, `photoCredit` and `rentedUntil` are set by the
server and cannot be sent; unknown fields are rejected. Business rules checked on the whole
record (also after a PATCH): a luxury car costs at least 30 000 ₸ a day, a minivan has at least
7 seats. PATCH with `null` empties an optional field. A rented car cannot be deleted or made available by editing; it has to be returned.

```json
{
  "error": "Validation failed",
  "message": "Some fields are not valid",
  "requestId": "c2bf62d9",
  "details": [
    { "field": "pricePerDay", "message": "pricePerDay must be from 1 000 to 1 000 000 ₸" },
    { "field": "model", "message": "model is required" }
  ]
}
```

### Errors

Every error has the same shape: `{ "error", "message", "requestId" }` (plus `details` for
validation). 400 invalid JSON, fields or query; 404 unknown record or route; 405 wrong method;
409 a business rule blocks the operation; 413 body too large; 500 unexpected error; 502 the external API failed.

| PostgreSQL code | Situation | Answer |
|---|---|---|
| 23505 | the number plate already exists, or the car has just been booked | 409 |
| 23503 | the selected category does not exist | 400 |
| any other | for example the database is stopped | 500 |

Details are printed only in the terminal. The server keeps running and works again when PostgreSQL is back.

## External API

[NHTSA vPIC](https://vpic.nhtsa.dot.gov/api/): a free list of car makes and models, no key. Our server asks it with `fetch()`
and returns `make`, `model` and `modelId`; the address is `CARS_API_URL` in `.env`. The admin panel uses it in
"Find a model": choose a model and the "Add a car" form opens with the brand and model filled in.

## Pages

`/` home, `/cars` catalog (search, filter, sort and pages through the API, rent dialog),
`/cars/:id` one car with every specification, features, similar cars and the rent button,
`/how-to-rent`, `/about` (team and map), `/faq`, `/contacts`, and `/admin` for
the admin: statistics, trend cards for revenue, bookings and average booking (7, 14 or 30 days, change against the
period before), bar charts (free and rented cars per category, average price per category,
bookings per day for 30 days, most rented cars; each with hover hints and a table view), table with search, category and status filters, sorting, page size and pages,
"Find a model" from the external API, view details with bookings, add and edit (PATCH) with a photo, delete with confirmation, return a rented car.

## Admin

The "Admin login" button is at the bottom left of the sidebar (in the "More" menu on a phone).
The code is `1234` by default. To set your own, change `ADMIN_CODE` in `.env` and restart the server.

POST, PUT, PATCH and DELETE of cars, photo upload, return of a car and the list of bookings answer 401 without a login.
Visitors can still see cars and rent them. A session lasts 8 hours or until the server restarts.

## Photos

Car photos are from Wikimedia Commons under free licences (CC BY-SA, CC BY, CC0). Each car keeps
`photoCredit` (author, licence, source), and the site shows it on every photo, as the licences
require. Uploaded photos are checked by their first bytes (JPG, PNG, WebP up to 3 MB) and get a
random file name.
