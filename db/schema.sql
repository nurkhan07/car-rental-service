-- Tables of the car rental database. Run on an empty database, then run seed.sql.

CREATE TABLE categories (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        VARCHAR(50)  NOT NULL UNIQUE, -- used in the API: ?category=suv
  title       VARCHAR(50)  NOT NULL,        -- shown on the pages: SUV
  description VARCHAR(200) NOT NULL
);

-- One category has many cars. RESTRICT: a category that still has cars cannot be deleted.
CREATE TABLE cars (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  category_id   INTEGER       NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  brand         VARCHAR(40)   NOT NULL,
  model         VARCHAR(40)   NOT NULL,
  year          INTEGER       NOT NULL CHECK (year >= 1990),
  plate         VARCHAR(10)   UNIQUE,       -- number plate, may be empty
  transmission  VARCHAR(10)   NOT NULL DEFAULT 'automatic' CHECK (transmission IN ('automatic', 'manual')),
  seats         INTEGER       NOT NULL CHECK (seats BETWEEN 2 AND 9),
  price_per_day NUMERIC(10,2) NOT NULL CHECK (price_per_day >= 1000),
  available     BOOLEAN       NOT NULL DEFAULT true,
  rented_until  DATE,
  features      TEXT[]        NOT NULL DEFAULT '{}',
  fuel          VARCHAR(10)   CHECK (fuel IN ('petrol', 'diesel', 'hybrid', 'electric')),
  engine        NUMERIC(4,2),               -- litres
  power         INTEGER,                    -- horsepower
  drive         VARCHAR(3)    CHECK (drive IN ('fwd', 'rwd', 'awd', '4wd')),
  doors         INTEGER,
  color         VARCHAR(30),
  consumption   NUMERIC(4,2),               -- litres per 100 km
  luggage       INTEGER,                    -- boot volume in litres
  photo         VARCHAR(100),               -- /photos/... ; the file itself is on the disk
  photo_author  VARCHAR(100),
  photo_license VARCHAR(50),
  photo_source  VARCHAR(300),
  added_at      DATE          NOT NULL DEFAULT CURRENT_DATE
);

-- One car has many bookings. SET NULL: when a car is deleted, its old bookings stay for the revenue statistics.
CREATE TABLE rentals (
  id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  car_id         INTEGER       REFERENCES cars(id) ON DELETE SET NULL,
  car_name       VARCHAR(81)   NOT NULL,    -- brand and model at the time of booking
  price_per_day  NUMERIC(10,2) NOT NULL,
  date_from      DATE          NOT NULL,
  date_to        DATE          NOT NULL,
  delivery       BOOLEAN       NOT NULL DEFAULT false,
  customer_name  VARCHAR(60)   NOT NULL,
  phone          VARCHAR(20)   NOT NULL,
  days           INTEGER       NOT NULL,
  base           NUMERIC(12,2) NOT NULL,
  discount       NUMERIC(12,2) NOT NULL,
  delivery_price NUMERIC(12,2) NOT NULL,
  total          NUMERIC(12,2) NOT NULL CHECK (total >= 0),
  status         VARCHAR(10)   NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'returned')),
  created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
  returned_at    TIMESTAMPTZ,
  CHECK (date_to > date_from)
);

-- A car can have only one active booking, even if two people press "Rent" at the same moment.
CREATE UNIQUE INDEX rentals_one_active_per_car ON rentals (car_id) WHERE status = 'active';
