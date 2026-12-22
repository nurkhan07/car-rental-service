// Frontend for every page. Each part starts only if its elements exist on the current page.

const $ = (id) => document.getElementById(id);
const money = new Intl.NumberFormat('ru-RU');
const CURRENT_YEAR = new Date().getFullYear();
const DELIVERY_PRICE = 5000;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

let cars = []; // cars shown on the current page
let redraw = () => {}; // the current page sets this: it draws the cars again after a rent or a return

// "2026-12-22" -> "22.12.2026"
const formatDate = (iso) => String(iso).split('-').reverse().join('.');

function showMessage(element, text, type = '') {
  element.textContent = text;
  element.className = `message ${type}`;
}

function escapeHtml(value) {
  const div = document.createElement('div');
  div.textContent = String(value ?? '');
  // innerHTML escapes <, > and &; quotes are escaped too because values also go into attributes.
  return div.innerHTML.replace(/"/g, '&quot;');
}

// Turns the server's error body into one readable sentence:
// { error, message, details: [{ field, message }] } -> "brand is required; year must be ..."
function errorText(data, status) {
  if (data?.details?.length) return data.details.map((d) => d.message).join('; ');
  return data?.message ?? data?.error ?? `Request failed with status ${status}`;
}
const errorFields = (data) => (data?.details ?? []).map((d) => d.field);

// fetch() + JSON; throws an Error with the server's own message when the status is not 2xx.
async function requestJson(url, options) {
  const response = await fetch(url, options);
  if (response.status === 204) return null; // DELETE answers with an empty body
  const data = await response.json();
  if (!response.ok) {
    const err = new Error(errorText(data, response.status));
    err.status = response.status;
    err.fields = errorFields(data);
    // The session ended (8 hours or a server restart): back to the code form
    if (response.status === 401 && location.pathname === '/admin') location.href = '/?admin=login';
    throw err;
  }
  return data;
}

// Categories are records of the table categories. One request per page is shared by every list on it.
let categoriesRequest = null;
function loadCategories() {
  categoriesRequest ??= requestJson('/api/categories').catch((err) => {
    categoriesRequest = null; // the next call tries again
    throw err;
  });
  return categoriesRequest;
}

// Adds the categories to a <select> after its first option. `key` is what the option sends: 'id' or 'name'.
async function fillCategories(select, key) {
  if (select.options.length > 1) return;
  const categories = await loadCategories();
  if (select.options.length > 1) return; // filled by another call while this one waited
  select.append(...categories.map((c) => new Option(c.title, c[key])));
}

// Photos: the browser makes the image smaller before sending it

async function imageToDataUrl(file) {
  if (!PHOTO_TYPES.includes(file.type)) throw new Error('Choose a JPG, PNG or WebP image.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; // transparent PNG areas become white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

// Car cards

function renderCar(car) {
  const name = `${escapeHtml(car.brand)} ${escapeHtml(car.model)}`;
  const tags = (car.features ?? []).map((f) => `<li>${escapeHtml(f)}</li>`).join('');
  // Photos taken from Wikimedia Commons carry their author and licence, which the licence requires us to show.
  const credit = car.photoCredit
    ? `<figcaption class="photo-credit">Photo: <a href="${escapeHtml(car.photoCredit.source)}" target="_blank" rel="noopener">${escapeHtml(car.photoCredit.author)}</a>, ${escapeHtml(car.photoCredit.license)}</figcaption>`
    : '';
  const photo = car.photo
    ? `<figure class="car-figure"><a class="card-photo-link" href="/cars/${encodeURIComponent(car.id)}" tabindex="-1" aria-hidden="true"><img class="car-photo" src="${escapeHtml(car.photo)}" alt="" width="640" height="400" loading="lazy"></a>${credit}</figure>`
    : `<div class="car-photo photo-missing">
        <span>No photo yet</span>
      </div>`;
  const href = `/cars/${encodeURIComponent(car.id)}`;
  return `
    <article class="card">
      ${photo}
      <div class="card-body">
        <div class="card-top">
          <h3><a href="${href}">${name}</a></h3>
          <span class="badge ${car.available ? 'yes' : 'no'}">${car.available ? 'Available' : 'Rented'}</span>
        </div>
        <p class="meta">
          ${escapeHtml(car.year)} · ${escapeHtml(car.categoryTitle)} ·
          ${escapeHtml(car.transmission)} · ${escapeHtml(car.seats)} seats
        </p>
        ${tags ? `<ul class="tags">${tags}</ul>` : ''}
        <p class="details-link-row"><a class="details-link" href="${href}" aria-label="All specifications of ${name}">All specifications ›</a></p>
        <div class="card-bottom">
          <span class="price">${money.format(car.pricePerDay)} ₸ <small>/ day</small></span>
          <button type="button" class="btn btn-primary btn-small" data-rent="${escapeHtml(car.id)}"
            aria-label="${car.available ? 'Rent' : 'Not available:'} ${name}" ${car.available ? '' : 'disabled'}>
            ${car.available ? 'Rent' : 'Not available'}
          </button>
        </div>
        ${car.available ? '' : `
        <div class="rented-row">
          <span>${car.rentedUntil ? `Rented until ${escapeHtml(formatDate(car.rentedUntil))}` : 'Rented'}</span>
        </div>`}
      </div>
    </article>`;
}

// Home page: fleet numbers and recently added cars

async function initHome() {
  const list = $('recent-list');
  const message = $('list-message');
  try {
    // In parallel: the numbers, the three newest cars and the categories
    const [stats, recent, categories] = await Promise.all([
      requestJson('/api/cars/stats'),
      requestJson('/api/cars?sort=added&order=desc&limit=3'),
      loadCategories(),
    ]);
    $('stat-total').textContent = stats.cars.total;
    $('stat-available').textContent = stats.cars.available;
    $('stat-min').textContent = stats.cars.minPrice ? money.format(stats.cars.minPrice) : '–';

    renderCategories(categories, stats.byCategory);
    redraw = initHome; // after a rent the numbers above change too, so the whole block reloads

    cars = recent.data;
    if (cars.length === 0) {
      list.innerHTML = '<p class="empty">No cars yet. Please come back later.</p>';
      return;
    }
    list.innerHTML = cars.map((car) => renderCar(car)).join('');
  } catch (err) {
    showMessage(message, err.message || 'Could not reach the server.', 'error');
  }
}

// One card per category: its text from the table, and the count, lowest price and a sample photo from the statistics.
function renderCategories(categories, byCategory) {
  const box = $('category-list');
  if (!box) return;
  box.innerHTML = categories.map((category) => {
    const cat = byCategory.find((c) => c.category === category.name);
    if (!cat) return '';
    const label = escapeHtml(category.title);
    const sample = cat.sample;
    const credit = sample?.photoCredit
      ? `<figcaption class="photo-credit">Photo: <a href="${escapeHtml(sample.photoCredit.source)}" target="_blank" rel="noopener">${escapeHtml(sample.photoCredit.author)}</a>, ${escapeHtml(sample.photoCredit.license)}</figcaption>`
      : '';
    const image = sample
      ? `<figure class="car-figure"><img class="category-photo" src="${escapeHtml(sample.photo)}" alt="${escapeHtml(sample.brand)} ${escapeHtml(sample.model)}" width="640" height="400" loading="lazy">${credit}</figure>`
      : '<div class="category-photo photo-missing"><span>No photo yet</span></div>';
    return `
      <article class="category-card">
        ${image}
        <h3>${label}</h3>
        <p class="muted">${escapeHtml(category.description)}</p>
        <p class="cat-price">from <b>${money.format(cat.minPrice)} ₸</b> a day · ${cat.count} car(s)</p>
        <a class="btn btn-yellow" href="/cars?category=${encodeURIComponent(category.name)}" aria-label="See ${label} cars">See cars</a>
      </article>`;
  }).join('');
}

// Cars page: filter, search, sort

function initCatalog() {
  const list = $('cars-list');
  const message = $('list-message');
  const categoryFilter = $('category-filter');
  const searchInput = $('search');
  const sortSelect = $('sort');
  const onlyAvailable = $('only-available');
  const pager = $('pager');
  const PAGE_SIZE = 9;
  let page = 1;
  let pagination = null;

  redraw = () => renderList();

  // Filter, search, sorting and pages all happen on the server; the page only shows the answer.
  function buildQuery() {
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
    if (categoryFilter.value) params.set('category', categoryFilter.value);
    if (searchInput.value.trim()) params.set('search', searchInput.value.trim());
    if (onlyAvailable.checked) params.set('available', 'true');
    if (sortSelect.value) {
      const [sort, order] = sortSelect.value.split('-');
      params.set('sort', sort);
      params.set('order', order);
    }
    return params;
  }

  function renderList() {
    if (cars.length === 0) {
      list.innerHTML = '<p class="empty">No cars match your filters. Try another category or clear the search.</p>';
      showMessage(message, '');
    } else {
      list.innerHTML = cars.map((car) => renderCar(car)).join('');
      const first = (pagination.page - 1) * pagination.limit + 1;
      showMessage(message, `Showing ${first}–${first + cars.length - 1} of ${pagination.totalItems} car(s).`);
    }
    renderPager();
  }

  // Previous / numbered pages / next; built with DOM methods, no HTML strings
  function renderPager() {
    pager.replaceChildren();
    if (!pagination || pagination.totalPages <= 1) return;
    const add = (label, target, { current = false, disabled = false, aria } = {}) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pager-btn' + (current ? ' current' : '');
      b.textContent = label;
      b.disabled = disabled;
      if (aria) b.setAttribute('aria-label', aria);
      if (current) b.setAttribute('aria-current', 'page');
      b.addEventListener('click', () => { page = target; loadCars(); list.scrollIntoView({ block: 'start' }); });
      pager.append(b);
    };
    add('‹', page - 1, { disabled: page === 1, aria: 'Previous page' });
    for (let p = 1; p <= pagination.totalPages; p++) add(String(p), p, { current: p === page, aria: `Page ${p}` });
    add('›', page + 1, { disabled: page === pagination.totalPages, aria: 'Next page' });
  }

  async function loadCars() {
    showMessage(message, 'Loading cars…');
    list.setAttribute('aria-busy', 'true');
    try {
      const result = await requestJson(`/api/cars?${buildQuery()}`);
      cars = result.data;
      pagination = result.pagination;
      renderList();
    } catch (err) {
      cars = [];
      list.innerHTML = '';
      pager.replaceChildren();
      showMessage(message, err.message || 'Could not reach the server.', 'error');
    } finally {
      list.removeAttribute('aria-busy');
    }
  }
  const reload = () => { page = 1; loadCars(); };

  // Links like /cars?category=suv (from the home page) open the page already filtered.
  async function start() {
    try {
      await fillCategories(categoryFilter, 'name');
      const fromUrl = new URLSearchParams(location.search).get('category');
      if ([...categoryFilter.options].some((o) => o.value === fromUrl)) categoryFilter.value = fromUrl;
    } catch { /* loadCars shows the error */ }
    loadCars();
  }
  categoryFilter.addEventListener('change', () => {
    const url = new URL(location.href);
    if (categoryFilter.value) url.searchParams.set('category', categoryFilter.value);
    else url.searchParams.delete('category');
    history.replaceState(null, '', url);
    reload();
  });
  // Search waits until typing pauses, so the server is not asked on every key
  let searchTimer;
  searchInput.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(reload, 300); });
  sortSelect.addEventListener('change', reload);
  onlyAvailable.addEventListener('change', reload);

  start();
}

// Rent dialog (home and cars pages)

function initRentDialog(listElement) {
  const dialog = $('rent-dialog');
  const rentCar = $('rent-car');
  const rentFrom = $('rent-from');
  const rentTo = $('rent-to');
  const rentDelivery = $('rent-delivery');
  const summary = $('rent-summary');
  let selected = null;

  // Local calendar date (toISOString would give the UTC date, a day off late in the evening)
  const isoDate = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const form = $('rent-form');
  const fields = $('rent-fields');
  const done = $('rent-done');
  const receipt = $('rent-receipt');
  const nameInput = $('rent-name');
  const phoneInput = $('rent-phone');
  const message = $('rent-message');
  const submit = $('rent-submit');
  const addDays = (date, days) => {
    const copy = new Date(date);
    copy.setDate(copy.getDate() + days);
    return copy;
  };

  function updateSummary() {
    if (!selected) return;
    rentTo.min = rentFrom.value;
    const days = Math.round((new Date(rentTo.value) - new Date(rentFrom.value)) / 86_400_000);

    if (!rentFrom.value || !rentTo.value || Number.isNaN(days)) {
      summary.innerHTML = '<p class="error">Choose pick-up and return dates.</p>';
      return;
    }
    if (days < 1) {
      summary.innerHTML = '<p class="error">Return date must be at least one day after pick-up.</p>';
      return;
    }

    const discount = days >= 30 ? 0.2 : days >= 7 ? 0.1 : 0;
    const base = days * selected.pricePerDay;
    const discountSum = Math.round(base * discount);
    const delivery = rentDelivery.checked ? DELIVERY_PRICE : 0;
    const total = base - discountSum + delivery;

    summary.innerHTML = `
      <dl>
        <dt>${days} day(s) × ${money.format(selected.pricePerDay)} ₸</dt><dd>${money.format(base)} ₸</dd>
        ${discount ? `<dt>Long-term discount −${discount * 100}%</dt><dd>−${money.format(discountSum)} ₸</dd>` : ''}
        ${delivery ? `<dt>Delivery</dt><dd>${money.format(delivery)} ₸</dd>` : ''}
        <dt class="total">Total</dt><dd class="total">${money.format(total)} ₸</dd>
      </dl>`;
  }

  // "Rent this car" morphs into a spinner, then a green "Booked" pill (motion from designbookmark.com "Loading to success").
  // Springs (stiffness/damping): width 300/22, label 400/30, spinner 300/28, done label 220/20, green 200/30, check 120/20.
  const morph = (() => {
    const { S, step, clamp, after } = Motion;
    const txt = submit.querySelector('.morph-txt');
    const spin = submit.querySelector('.morph-spin');
    const doneLabel = submit.querySelector('.morph-done');
    const tick = doneLabel.querySelector('path');
    const LEN = 22;
    tick.style.strokeDasharray = LEN;
    const W = S(0, 300, 22), T = S(1, 400, 30), P = S(0, 300, 28), D = S(0, 220, 20), G = S(0, 200, 30), K = S(0, 120, 20);
    let idleW = 0, doneW = 0, rot = 0, busy = false;

    function reset() {
      submit.style.width = '';
      submit.style.marginRight = '';
      idleW = submit.offsetWidth;
      // check (22) + gap (8) + label + 28px padding each side + the 2px border
      doneW = Math.ceil(22 + 8 + doneLabel.querySelector('b').offsetWidth + 56 + 4);
      for (const [s, v] of [[W, idleW], [T, 1], [P, 0], [D, 0], [G, 0], [K, 0]]) { s.x = s.t = v; s.v = 0; }
      busy = false;
      submit.removeAttribute('aria-busy');
    }
    Motion.register({
      frame(dt) {
        if (!dialog.open) return;
        rot += dt * 360 * 1.4;
        [W, T, P, D, G, K].forEach((s) => step(s, dt));
      },
      render() {
        if (!dialog.open || !idleW) return;
        submit.style.width = W.x.toFixed(2) + 'px';
        // the space the pill gives up stays empty, so Close next to it does not jump around
        submit.style.marginRight = Math.max(0, idleW - W.x).toFixed(2) + 'px';
        const g = clamp(G.x, 0, 1);
        submit.style.background = g > 0.01 ? `color-mix(in srgb, var(--ok-fill) ${(g * 100).toFixed(1)}%, var(--blue))` : '';
        txt.style.opacity = clamp(T.x, 0, 1).toFixed(3);
        txt.style.transform = `translateY(${((1 - T.x) * 14).toFixed(2)}px)`;
        spin.style.opacity = clamp(P.x, 0, 1).toFixed(3);
        spin.style.transform = `rotate(${rot % 360}deg) scale(${(0.6 + 0.4 * clamp(P.x, 0, 1.2)).toFixed(3)})`;
        doneLabel.style.opacity = clamp(D.x, 0, 1).toFixed(3);
        doneLabel.style.transform = `translateY(${((1 - D.x) * 12).toFixed(2)}px)`;
        tick.style.strokeDashoffset = (LEN * (1 - clamp(K.x, 0, 1))).toFixed(2);
      },
    });
    return {
      get busy() { return busy; },
      reset,
      load() {
        busy = true;
        submit.setAttribute('aria-busy', 'true');
        T.t = 0; W.t = submit.offsetHeight; P.t = 1;
      },
      success() {
        P.t = 0; W.t = doneW; G.t = 1; D.t = 1;
        after(0.15, () => { K.t = 1; });
      },
      fail() {
        P.t = 0; W.t = idleW;
        after(0.12, () => { T.t = 1; });
        busy = false;
        submit.removeAttribute('aria-busy');
      },
    };
  })();
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // A car changed on the server (rented or returned): keep the page's copy in step and draw again.
  function replaceCar(car) {
    cars = cars.map((c) => (c.id === car.id ? car : c));
    redraw();
  }

  listElement.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-rent]');
    if (!button) return;
    selected = cars.find((c) => String(c.id) === button.dataset.rent);
    if (!selected) return;
    const today = new Date();
    rentCar.textContent = `${selected.brand} ${selected.model}, ${selected.year} · ${money.format(selected.pricePerDay)} ₸ per day`;
    rentFrom.min = isoDate(today);
    rentFrom.value = isoDate(addDays(today, 1));
    rentTo.value = isoDate(addDays(today, 4));
    rentDelivery.checked = false;
    fields.hidden = false;
    done.hidden = true;
    showMessage(message, '');
    [nameInput, phoneInput].forEach((i) => i.removeAttribute('aria-invalid'));
    updateSummary();
    dialog.showModal();
    morph.reset(); // measured after showModal, when the button has a size
  });

  [rentFrom, rentTo, rentDelivery].forEach((el) => el.addEventListener('input', updateSummary));
  [nameInput, phoneInput].forEach((el) => el.addEventListener('input', () => el.removeAttribute('aria-invalid')));
  // Drop characters that can never be valid while typing; the server still checks everything.
  nameInput.addEventListener('input', () => {
    const clean = nameInput.value.replace(/[^\p{L}\s.'’-]/gu, '');
    if (clean !== nameInput.value) nameInput.value = clean;
  });
  phoneInput.addEventListener('input', () => {
    const clean = phoneInput.value.replace(/[^\d+()\s-]/g, '');
    if (clean !== phoneInput.value) phoneInput.value = clean;
  });

  // "Rent this car": the server checks everything, saves the booking and marks the car as rented.
  form.addEventListener('submit', async (event) => {
    if (event.submitter?.value !== 'rent') return; // Close / Done buttons just close the dialog
    event.preventDefault();
    if (!selected || morph.busy) return;
    morph.load();
    showMessage(message, 'Saving your booking…');
    const minimum = wait(650); // a reply in 20 ms would make the spinner flash; let it turn once
    try {
      const response = await fetch(`/api/cars/${encodeURIComponent(selected.id)}/rent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: rentFrom.value,
          to: rentTo.value,
          delivery: rentDelivery.checked,
          customerName: nameInput.value,
          phone: phoneInput.value,
        }),
      });
      const data = await response.json();
      await minimum;
      if (!response.ok) {
        morph.fail();
        // 400: wrong data, 409: somebody rented this car a moment ago
        const mark = (input, bad) => (bad ? input.setAttribute('aria-invalid', 'true') : input.removeAttribute('aria-invalid'));
        const fields = errorFields(data);
        mark(nameInput, fields.includes('customerName'));
        mark(phoneInput, fields.includes('phone'));
        showMessage(message, errorText(data, response.status), 'error');
        if (response.status === 409) {
          const fresh = await requestJson(`/api/cars/${encodeURIComponent(selected.id)}`);
          replaceCar(fresh);
        }
        return;
      }
      const { rental, car } = data;
      morph.success();
      showMessage(message, 'Booked. Your receipt is next.', 'success');
      replaceCar(car);
      await wait(1400); // let the check finish drawing before the receipt replaces the form
      receipt.innerHTML = `
        <dt>Car</dt><dd>${escapeHtml(rental.car)}</dd>
        <dt>Dates</dt><dd>${escapeHtml(formatDate(rental.from))} – ${escapeHtml(formatDate(rental.to))} (${rental.days} day(s))</dd>
        <dt>Name</dt><dd>${escapeHtml(rental.customerName)}</dd>
        <dt>Total</dt><dd><b>${money.format(rental.total)} ₸</b></dd>
        <dt>Booking no.</dt><dd>${escapeHtml(String(rental.id).padStart(6, '0'))}</dd>`;
      fields.hidden = true;
      done.hidden = false;
    } catch {
      await minimum;
      morph.fail();
      showMessage(message, 'Could not reach the server.', 'error');
    }
  });
  // Close the dialog when clicking on the dark backdrop
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}

// Car page: /cars/:id with every specification

const FUEL_LABELS = { petrol: 'Petrol', diesel: 'Diesel', hybrid: 'Hybrid', electric: 'Electric' };
const DRIVE_LABELS = { fwd: 'Front-wheel drive', rwd: 'Rear-wheel drive', awd: 'All-wheel drive', '4wd': '4×4 (four-wheel drive)' };
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

// [label, value] pairs; missing values are left out instead of showing "undefined"
function specList(car) {
  const rows = [
    ['Year', car.year],
    ['Category', car.categoryTitle],
    ['Transmission', car.transmission && cap(car.transmission)],
    ['Drive', car.drive && DRIVE_LABELS[car.drive]],
    ['Fuel', car.fuel && FUEL_LABELS[car.fuel]],
    ['Engine', car.engine != null ? `${car.engine.toFixed(1)} L` : null],
    ['Power', car.power != null ? `${car.power} hp` : null],
    ['Fuel use', car.consumption != null ? `${car.consumption} L / 100 km` : null],
    ['Seats', car.seats],
    ['Doors', car.doors],
    ['Boot', car.luggage != null ? `${car.luggage} L` : null],
    ['Colour', car.color && cap(car.color)],
  ];
  return rows.filter(([, v]) => v != null && v !== '');
}

async function initCarPage() {
  const id = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] ?? '');
  const message = $('car-message');

  async function load() {
    let car;
    try {
      car = await requestJson(`/api/cars/${encodeURIComponent(id)}`);
    } catch (err) {
      $('car-title').textContent = [400, 404].includes(err.status) ? 'Car not found' : 'Could not load the car';
      message.className = 'message error';
      message.replaceChildren(err.message + ' ', el('a', { href: '/cars', textContent: 'Back to all cars' }));
      return;
    }
    document.title = `${car.brand} ${car.model} · Astana Car Rental`;
    $('car-title').textContent = `${car.brand} ${car.model}`;
    $('car-category').textContent = car.categoryTitle;
    $('car-sub').textContent = [car.year, car.fuel && FUEL_LABELS[car.fuel], car.power && `${car.power} hp`, car.transmission && cap(car.transmission)]
      .filter(Boolean).join(' · ');

    const photo = $('car-photo');
    photo.hidden = !car.photo;
    $('car-no-photo').hidden = !!car.photo;
    if (car.photo) { photo.src = car.photo; photo.alt = `${car.brand} ${car.model}`; }
    const credit = $('car-credit');
    credit.hidden = !car.photoCredit;
    if (car.photoCredit) {
      credit.replaceChildren('Photo: ', el('a', { href: car.photoCredit.source, target: '_blank', rel: 'noopener', textContent: car.photoCredit.author }), `, ${car.photoCredit.license}`);
    }

    $('car-price').replaceChildren(`${money.format(car.pricePerDay)} ₸`, el('small', { textContent: ' / day' }));
    $('car-status').replaceChildren(el('span', {
      className: `badge ${car.available ? 'yes' : 'no'}`,
      textContent: car.available ? 'Available now' : car.rentedUntil ? `Rented until ${formatDate(car.rentedUntil)}` : 'Not available',
    }));
    const rent = $('car-rent');
    rent.dataset.rent = car.id;
    rent.disabled = !car.available;
    rent.textContent = car.available ? 'Rent this car' : 'Not available';
    $('car-deposit').textContent = car.category === 'luxury' ? '100 000 ₸' : '50 000 ₸';

    $('car-specs').replaceChildren(...specList(car).map(([k, v]) =>
      el('div', { className: 'spec' }, el('dt', { textContent: k }), el('dd', { textContent: String(v) }))));
    $('car-features').replaceChildren(...((car.features ?? []).length
      ? car.features.map((f) => el('li', { textContent: cap(f) }))
      : [el('li', { className: 'muted', textContent: 'No extra features listed.' })]));

    // Similar cars: same category, from the API, without this one
    let similar = [];
    try {
      const res = await requestJson(`/api/cars?category=${car.category}&sort=price&order=asc&limit=4`);
      similar = res.data.filter((c) => c.id !== car.id).slice(0, 3);
    } catch { /* the rest of the page still works */ }
    const list = $('similar-list');
    list.innerHTML = similar.length
      ? similar.map((c) => renderCar(c)).join('')
      : '<p class="empty">No other cars in this category yet.</p>';

    cars = [car, ...similar]; // the rent dialog looks cars up here
    $('car-main').hidden = false;
    $('car-details').hidden = false;
    showMessage(message, '');
  }

  redraw = load; // after renting, show the new status
  await load();
}

// Dashboard: manage cars (Assignment 2, Task 6)
// Everything here is built with createElement and textContent: user text never goes through innerHTML.

// el('td', { className: 'x' }, 'text', child) -> element
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  for (const child of children) if (child != null) node.append(child);
  return node;
}

// Dashboard charts from GET /api/cars/stats (motion from designbookmark.com "Stat card"). Springs (stiffness/damping):
// number and chip 160/22, curve points and bars 200/17 (30 ms apart), period pill 380/30.

const chartBody = (id) => $(id).querySelector('.chart-body');

function chartState(id, text, link) {
  const box = $(id).querySelector('.chart-body') ?? $(id);
  box.replaceChildren(el('p', { className: 'chart-state' }, text, link ? ' ' : null,
    link ? el('a', { href: link.href, textContent: link.text }) : null));
}

// The same numbers as a table, for screen readers and for anyone who prefers to read them
function chartTable(headers, rows) {
  return el('details', { className: 'chart-table' },
    el('summary', { textContent: 'Show as a table' }),
    el('div', { className: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {}, ...headers.map((h) => el('th', { scope: 'col', textContent: h })))),
      el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', { textContent: String(c) }))))))));
}

// One focusable mark; the tooltip reads data-tip on hover and on keyboard focus
function mark(className, tip) {
  const node = el('span', { className: `mark ${className}`, tabIndex: 0 });
  node.dataset.tip = tip;
  node.setAttribute('aria-label', tip);
  return node;
}

const shortDay = (iso) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso));
let chartsDrawn = false; // springs start from zero on the first draw only, not after every edit below

// Category bars: each bar's length is a spring
const barSprings = [];
let barsRegistered = false;
function registerBars() { // called on the first draw: Motion is declared further down this file
  if (barsRegistered) return;
  barsRegistered = true;
  Motion.register({
    frame(dt) { barSprings.forEach((b) => Motion.step(b.s, dt)); },
    render() { barSprings.forEach((b) => b.track.style.setProperty('--r', Math.max(0, b.s.x).toFixed(4))); },
  });
}

// Horizontal bar row: label, the bar (one or more segments), a value label at its end
function barRow(label, segments, max, valueText, index) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const bar = el('span', { className: 'hb-bar' }, ...segments.filter((s) => s.value > 0).map((s) => {
    const seg = mark(`seg ser-${s.series}`, s.tip);
    seg.style.flexGrow = String(s.value);
    return seg;
  }));
  const track = el('span', { className: 'hb-bar-track' }, bar, el('span', { className: 'hb-bar-value', textContent: valueText }));
  const target = total / max;
  const s = Motion.S(chartsDrawn ? target : 0, 200, 17);
  barSprings.push({ s, track });
  Motion.after(index * 0.03, () => { s.t = target; });
  track.style.setProperty('--r', String(s.x));
  return el('div', { className: 'hb-bar-row' },
    el('span', { className: 'hb-bar-label', textContent: label }),
    el('span', { className: 'hb-bar-area' }, track));
}

function drawFleetChart(byCategory, cars) {
  const id = 'chart-fleet';
  $('fleet-big').textContent = `${cars.available} of ${cars.total}`;
  if (!byCategory.length) return chartState(id, 'No cars yet.', { href: '#dash-add', text: 'Add the first car' });
  const cats = [...byCategory].sort((a, b) => b.count - a.count);
  const max = Math.max(...cats.map((c) => c.count));
  chartBody(id).replaceChildren(
    el('ul', { className: 'chart-legend' },
      el('li', {}, el('span', { className: 'key ser-1' }), 'Free now'),
      el('li', {}, el('span', { className: 'key ser-2' }), 'Rented')),
    el('div', { className: 'hb-bars' }, ...cats.map((c, i) => {
      const name = c.title;
      const rented = c.count - c.available;
      return barRow(name, [
        { value: c.available, series: 1, tip: `${name}: ${c.available} free now` },
        { value: rented, series: 2, tip: `${name}: ${rented} rented` },
      ], max, `${c.available} of ${c.count}`, i);
    })),
    chartTable(['Category', 'Cars', 'Free now', 'Rented'],
      cats.map((c) => [c.title, c.count, c.available, c.count - c.available])));
}

function drawPriceChart(byCategory, cars) {
  const id = 'chart-prices';
  $('prices-big').textContent = cars.averagePrice ? `${money.format(cars.averagePrice)} ₸` : '–';
  if (!byCategory.length) return chartState(id, 'No cars yet, so there are no prices to compare.');
  const cats = [...byCategory].sort((a, b) => a.averagePrice - b.averagePrice);
  const max = Math.max(...cats.map((c) => c.averagePrice));
  chartBody(id).replaceChildren(
    el('div', { className: 'hb-bars' }, ...cats.map((c, i) => {
      const name = c.title;
      const range = c.minPrice === c.maxPrice ? '' : ` (${money.format(c.minPrice)}–${money.format(c.maxPrice)})`;
      return barRow(name, [{ value: c.averagePrice, series: 1, tip: `${name}: ${money.format(c.averagePrice)} ₸ a day on average${range}` }],
        max, money.format(c.averagePrice), i);
    })),
    chartTable(['Category', 'Average ₸', 'Cheapest ₸', 'Most expensive ₸'],
      cats.map((c) => [c.title, money.format(c.averagePrice), money.format(c.minPrice), money.format(c.maxPrice)])));
}

function drawTopChart(topCars) {
  const id = 'chart-top';
  $('top-big').textContent = topCars.length ? topCars[0].car : '–';
  if (!topCars.length) return chartState(id, 'No car has been booked yet.', { href: '/cars', text: 'Open the catalog' });
  const max = topCars[0].times;
  chartBody(id).replaceChildren(
    el('div', { className: 'hb-bars hb-bars-names' }, ...topCars.map((t, i) =>
      barRow(t.car, [{ value: t.times, series: 1, tip: `${t.car}: booked ${t.times} ${t.times === 1 ? 'time' : 'times'}` }], max, String(t.times), i))),
    chartTable(['Car', 'Times booked'], topCars.map((t) => [t.car, t.times])));
}

// Trend cards
const PERIODS = [7, 14, 30];
const METRICS = [
  {
    key: 'revenue', label: 'Revenue', unit: '₸',
    point: (d) => d.revenue,
    total: (days) => days.reduce((s, d) => s + d.revenue, 0),
    show: (v) => `${money.format(Math.round(v))} ₸`,
    tip: (d) => `${shortDay(d.date)}: ${money.format(d.revenue)} ₸`,
  },
  {
    key: 'bookings', label: 'Bookings made', unit: '',
    point: (d) => d.bookings,
    total: (days) => days.reduce((s, d) => s + d.bookings, 0),
    show: (v) => String(Math.round(v)),
    tip: (d) => `${shortDay(d.date)}: ${d.bookings} ${d.bookings === 1 ? 'booking' : 'bookings'}`,
  },
  {
    key: 'average', label: 'Average booking', unit: '₸',
    point: (d) => (d.bookings ? d.revenue / d.bookings : 0),
    total: (days) => {
      const n = days.reduce((s, d) => s + d.bookings, 0);
      return n ? days.reduce((s, d) => s + d.revenue, 0) / n : 0;
    },
    show: (v) => `${money.format(Math.round(v))} ₸`,
    tip: (d) => `${shortDay(d.date)}: ${d.bookings ? `${money.format(Math.round(d.revenue / d.bookings))} ₸ a booking` : 'no bookings'}`,
  },
];
const trendCards = [];

function trendCard(metric) {
  const { S, step, clamp, after } = Motion;
  const N = 30; // one spring per day of the longest period
  const ys = Array.from({ length: N }, () => S(0, 200, 17));
  const xs = Array.from({ length: N }, (_, i) => S(i / (N - 1), 200, 17));
  const val = S(0, 160, 22), dv = S(0, 160, 22), px = S(0, 380, 30), pw = S(0, 380, 30);
  let days = [], period = 7, series = [], hover = -1, drawn = false;

  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('class', 'trend-svg');
  svg.setAttribute('aria-hidden', 'true');
  const gid = `trend-fill-${metric.key}`;
  svg.innerHTML = `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="trend-stop" stop-opacity=".3"/><stop offset="1" class="trend-stop" stop-opacity="0"/></linearGradient></defs>
    <line class="trend-cross" x1="0" x2="0" y1="0" y2="96" visibility="hidden"/>
    <path class="trend-area" fill="url(#${gid})"/><path class="trend-line"/>`;
  const [line, area, cross] = [svg.querySelector('.trend-line'), svg.querySelector('.trend-area'), svg.querySelector('.trend-cross')];
  const dot = el('span', { className: 'trend-dot' });
  const plot = el('div', { className: 'trend-plot', tabIndex: 0 }, svg, dot);
  const big = el('p', { className: 'trend-big', textContent: '–' });
  const chip = el('span', { className: 'trend-delta', hidden: true });
  const sub = el('p', { className: 'chart-sub' });
  const pill = el('span', { className: 'period-pill' });
  const buttons = PERIODS.map((p) => el('button', { type: 'button', textContent: `${p} days` }));
  const seg = el('div', { className: 'period', role: 'group' }, pill, ...buttons);
  seg.setAttribute('aria-label', `${metric.label}: period`);
  const tableBox = el('div');
  const card = el('article', { className: 'chart trend' },
    el('div', { className: 'trend-top' }, el('div', {}, el('h3', { className: 'trend-lab', textContent: metric.label }), big), chip),
    sub, plot, seg, tableBox);

  function pick(p) {
    period = p;
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(PERIODS[i] === p)));
    const now = days.slice(-p), before = days.slice(-2 * p, -p);
    series = now;
    const total = metric.total(now), prev = metric.total(before);
    val.t = total;
    // a change is shown only when the period before has data to compare with
    chip.hidden = !prev;
    if (prev) dv.t = ((total - prev) / prev) * 100;
    sub.textContent = prev ? `Last ${p} days, compared with the ${p} days before` : `Last ${p} days`;
    const max = Math.max(1, ...now.map(metric.point)) * 1.08;
    ys.forEach((s, i) => after(i * 0.03, () => {
      if (period !== p) return;
      s.t = metric.point(now[Math.min(i, p - 1)]) / max;
    }));
    // All points move sideways together, so the curve never turns back.
    xs.forEach((s, i) => { s.t = Math.min(i, p - 1) / (p - 1); });
    plot.setAttribute('aria-label', `${metric.label}, last ${p} days: ${metric.show(total)}. Use the arrow keys to read each day.`);
    tableBox.replaceChildren(chartTable(['Date', metric.label], now.map((d) => [shortDay(d.date), metric.tip(d).split(': ')[1]])));
    hover = -1;
  }
  buttons.forEach((b, i) => b.addEventListener('click', () => pick(PERIODS[i])));

  function pointAt(i) {
    const W = plot.clientWidth, H = 96;
    return [4 + clamp(xs[i].x, 0, 1) * (W - 8), 8 + (1 - clamp(ys[i].x, -0.05, 1.05)) * (H - 16)];
  }
  function showTip(i) {
    hover = i;
    const tip = $('chart-tip');
    const r = plot.getBoundingClientRect();
    const [x, y] = pointAt(i);
    tip.textContent = metric.tip(series[i]);
    tip.hidden = false;
    tip.style.left = `${Math.min(Math.max(8, r.left + x - tip.offsetWidth / 2), innerWidth - tip.offsetWidth - 8)}px`;
    tip.style.top = `${Math.max(8, r.top + y - tip.offsetHeight - 14)}px`;
  }
  function hideTip() { hover = -1; $('chart-tip').hidden = true; }
  plot.addEventListener('pointermove', (e) => {
    if (!series.length) return;
    const r = plot.getBoundingClientRect();
    const f = clamp((e.clientX - r.left - 4) / (r.width - 8), 0, 1);
    showTip(Math.round(f * (series.length - 1)));
  });
  plot.addEventListener('pointerleave', hideTip);
  plot.addEventListener('blur', hideTip);
  plot.addEventListener('focus', () => series.length && showTip(series.length - 1));
  plot.addEventListener('keydown', (e) => {
    if (!series.length) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const i = hover < 0 ? series.length - 1 : hover + (e.key === 'ArrowRight' ? 1 : -1);
      showTip(clamp(i, 0, series.length - 1));
    }
    if (e.key === 'Escape') hideTip();
  });

  Motion.register({
    frame(dt) {
      if (!drawn) return;
      ys.forEach((s) => step(s, dt));
      xs.forEach((s) => step(s, dt));
      [val, dv, px, pw].forEach((s) => step(s, dt));
    },
    render() {
      if (!drawn || !card.isConnected) return;
      const W = plot.clientWidth, H = 96;
      if (!W) return;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const xy = ys.map((_, i) => pointAt(i));
      let d = `M${xy[0][0].toFixed(2)} ${xy[0][1].toFixed(2)}`;
      for (let i = 0; i < N - 1; i++) {
        const p0 = xy[i - 1] || xy[i], p1 = xy[i], p2 = xy[i + 1], p3 = xy[i + 2] || p2;
        d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(2)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(2)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(2)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(2)} ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
      }
      line.setAttribute('d', d);
      area.setAttribute('d', `${d} L${xy[N - 1][0].toFixed(2)} ${H} L${xy[0][0].toFixed(2)} ${H} Z`);
      const [lx, ly] = hover >= 0 ? xy[hover] : xy[N - 1];
      dot.style.transform = `translate(${(lx - 4.5).toFixed(2)}px,${(ly - 4.5).toFixed(2)}px)`;
      cross.setAttribute('visibility', hover >= 0 ? 'visible' : 'hidden');
      if (hover >= 0) { cross.setAttribute('x1', lx.toFixed(2)); cross.setAttribute('x2', lx.toFixed(2)); }
      big.textContent = metric.show(Math.max(0, val.x));
      const up = dv.t >= 0;
      chip.textContent = `${up ? '▲' : '▼'} ${Math.abs(dv.x).toFixed(1)}%`;
      chip.classList.toggle('down', !up);
      const b = buttons[PERIODS.indexOf(period)];
      px.t = b.offsetLeft; pw.t = b.offsetWidth;
      if (!pw.x) { px.x = px.t; pw.x = pw.t; }
      pill.style.transform = `translateX(${px.x.toFixed(2)}px)`;
      pill.style.width = `${pw.x.toFixed(2)}px`;
    },
  });

  return {
    card,
    update(byDay) {
      days = byDay;
      drawn = true;
      pick(period);
    },
  };
}

function drawTrends(byDay) {
  const grid = $('trend-grid');
  if (!byDay.some((d) => d.bookings)) {
    grid.replaceChildren(el('p', { className: 'chart-state' }, 'No bookings in the last 60 days, so there is no trend yet. ',
      el('a', { href: '/cars', textContent: 'Open the catalog' }), ' to rent a car, or run ', el('code', { textContent: 'npm run seed:demo' }), ' for sample history.'));
    trendCards.length = 0;
    return;
  }
  if (!trendCards.length) {
    trendCards.push(...METRICS.map(trendCard));
    grid.replaceChildren(...trendCards.map((t) => t.card));
  }
  trendCards.forEach((t) => t.update(byDay));
}

function drawCharts(s) {
  registerBars();
  barSprings.length = 0;
  drawTrends(s.rentals.byDay);
  drawFleetChart(s.byCategory, s.cars);
  drawPriceChart(s.byCategory, s.cars);
  drawTopChart(s.rentals.topCars);
  chartsDrawn = true;
}

// Tooltip for the bar marks: follows the pointer, or sits above a mark focused with Tab
function initChartTip() {
  const tip = $('chart-tip');
  if (!tip) return;
  const place = (x, y) => {
    const w = tip.offsetWidth;
    tip.style.left = `${Math.min(Math.max(8, x - w / 2), innerWidth - w - 8)}px`;
    tip.style.top = `${Math.max(8, y - tip.offsetHeight - 12)}px`;
  };
  const show = (target, x, y) => {
    tip.textContent = target.dataset.tip;
    tip.hidden = false;
    place(x, y);
  };
  document.addEventListener('pointermove', (e) => {
    if (e.target.closest?.('.trend-plot')) return; // trend cards place their own tip
    const target = e.target.closest?.('.mark[data-tip]');
    if (!target) { if (!tip.hidden && !document.activeElement?.closest?.('.mark, .trend-plot')) tip.hidden = true; return; }
    show(target, e.clientX, e.clientY);
  });
  document.addEventListener('focusin', (e) => {
    const target = e.target.closest?.('.mark[data-tip]');
    if (!target) return;
    const r = target.getBoundingClientRect();
    show(target, r.left + r.width / 2, r.top);
  });
  document.addEventListener('focusout', (e) => { if (e.target.closest?.('.mark')) tip.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') tip.hidden = true; });
  addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
}

function initDashboard() {
  const rows = $('dash-rows');
  const message = $('dash-message');
  const pager = $('dash-pager');
  const statsBox = $('dash-stats');
  const controls = {
    search: $('dash-search'),
    category: $('dash-category'),
    available: $('dash-available'),
    sort: $('dash-sort'),
    limit: $('dash-limit'),
  };
  const carDialog = $('car-dialog');
  const carForm = $('car-dialog-form');
  const carErrors = $('car-dialog-errors');
  const viewDialog = $('view-dialog');
  const confirmDialog = $('confirm-dialog');
  let page = 1;
  let pagination = null;
  let shown = [];
  let editing = null; // the car being edited, or null when adding
  let newPhoto = null; // data URL of a photo chosen in the dialog, not sent yet

  const say = (text, type = '') => showMessage(message, text, type);
  initChartTip();

  async function loadStats() {
    try {
      const s = await requestJson('/api/cars/stats');
      const items = [
        ['Cars in the fleet', s.cars.total],
        ['Available now', s.cars.available],
        ['Not available', s.cars.unavailable],
        ['Active bookings', s.rentals.active],
        ['Bookings in total', s.rentals.total],
        ['Revenue from bookings', `${money.format(s.rentals.revenue)} ₸`],
        ['Average price a day', s.cars.averagePrice ? `${money.format(s.cars.averagePrice)} ₸` : '–'],
        ['Most rented', s.rentals.mostRented ? `${s.rentals.mostRented.car} (${s.rentals.mostRented.times})` : 'No bookings yet'],
      ];
      statsBox.replaceChildren(...items.map(([label, value]) =>
        el('div', { className: 'stat' }, el('span', { className: 'stat-value', textContent: String(value) }), el('span', { className: 'stat-label', textContent: label }))));
      drawCharts(s);
    } catch (err) {
      statsBox.replaceChildren(el('p', { className: 'message error', textContent: `Statistics: ${err.message}` }));
      for (const id of ['trend-grid', 'chart-fleet', 'chart-prices', 'chart-top']) chartState(id, `Could not load the chart: ${err.message}`);
    }
  }

  // List: every filter goes to the server as a query parameter
  function query() {
    const [sort, order] = controls.sort.value.split('-');
    const params = new URLSearchParams({ sort, order, page: String(page), limit: controls.limit.value });
    if (controls.search.value.trim()) params.set('search', controls.search.value.trim());
    if (controls.category.value) params.set('category', controls.category.value);
    if (controls.available.value) params.set('available', controls.available.value);
    return params;
  }

  function stateRow(text, className) {
    rows.replaceChildren(el('tr', {}, el('td', { colSpan: 6, className }, text)));
  }

  async function loadRows() {
    stateRow('Loading cars…', 'table-state');
    try {
      const result = await requestJson(`/api/cars?${query()}`);
      shown = result.data;
      pagination = result.pagination;
      if (shown.length === 0 && page > 1) { page -= 1; return loadRows(); } // the last item of a page was deleted
      if (shown.length === 0) {
        stateRow('No cars match these filters. Clear the search or choose another category.', 'table-state');
      } else {
        rows.replaceChildren(...shown.map(rowFor));
      }
      renderPager();
    } catch (err) {
      stateRow(`Could not load cars: ${err.message}`, 'table-state error');
      pager.replaceChildren();
    }
  }

  function actionButton(label, aria, onClick, className = 'link-button') {
    return el('button', { type: 'button', className, textContent: label, ariaLabel: aria, onclick: onClick });
  }

  function rowFor(car) {
    const name = `${car.brand} ${car.model}`;
    const thumb = car.photo
      ? el('img', { className: 'dash-thumb', src: car.photo, alt: '', width: 72, height: 45, loading: 'lazy' })
      : el('span', { className: 'dash-thumb photo-missing' });
    const status = el('span', {
      className: `badge ${car.available ? 'yes' : 'no'}`,
      textContent: car.available ? 'Available' : car.rentedUntil ? `Rented until ${formatDate(car.rentedUntil)}` : 'Not available',
    });
    const actions = el('div', { className: 'row-actions' },
      actionButton('View', `View ${name}`, () => openView(car.id)),
      actionButton('Edit', `Edit ${name}`, () => openEdit(car)),
      car.available ? null : actionButton('Return', `Mark ${name} as returned`, () => returnCar(car)),
      actionButton('Delete', `Delete ${name}`, () => askDelete(car), 'link-button danger'));
    return el('tr', {},
      el('td', {}, el('div', { className: 'dash-car' }, thumb, el('span', { textContent: name }))),
      el('td', { textContent: String(car.year) }),
      el('td', { textContent: car.categoryTitle }),
      el('td', { textContent: `${money.format(car.pricePerDay)} ₸` }),
      el('td', {}, status),
      el('td', {}, actions));
  }

  function renderPager() {
    pager.replaceChildren();
    if (!pagination || pagination.totalPages <= 1) {
      if (pagination) pager.append(el('span', { className: 'pager-info', textContent: `${pagination.totalItems} car(s)` }));
      return;
    }
    const go = (p) => { page = p; loadRows(); };
    const btn = (label, p, opts = {}) => el('button', {
      type: 'button', className: 'pager-btn' + (opts.current ? ' current' : ''), textContent: label,
      disabled: !!opts.disabled, ariaLabel: opts.aria ?? `Page ${label}`, onclick: () => go(p),
    });
    pager.append(btn('‹', page - 1, { disabled: page === 1, aria: 'Previous page' }));
    for (let p = 1; p <= pagination.totalPages; p++) {
      const b = btn(String(p), p, { current: p === page });
      if (p === page) b.setAttribute('aria-current', 'page');
      pager.append(b);
    }
    pager.append(btn('›', page + 1, { disabled: page === pagination.totalPages, aria: 'Next page' }));
    pager.append(el('span', { className: 'pager-info', textContent: `${pagination.totalItems} car(s)` }));
  }

  const refresh = () => Promise.all([loadRows(), loadStats()]);
  const reload = () => { page = 1; loadRows(); };
  let timer;
  controls.search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(reload, 300); });
  for (const c of [controls.category, controls.available, controls.sort, controls.limit]) c.addEventListener('change', reload);

  // View one car and its bookings
  async function openView(id) {
    try {
      const [car, rentals] = await Promise.all([
        requestJson(`/api/cars/${encodeURIComponent(id)}`),
        requestJson(`/api/rentals?carId=${encodeURIComponent(id)}`),
      ]);
      $('view-title').textContent = `${car.brand} ${car.model}`;
      const photo = $('view-photo');
      photo.hidden = !car.photo;
      if (car.photo) { photo.src = car.photo; photo.alt = `${car.brand} ${car.model}`; }
      const fields = [
        ['ID', car.id], ['Year', car.year], ['Number plate', car.plate ?? '–'], ['Category', car.categoryTitle], ['Transmission', car.transmission],
        ...specList(car).filter(([k]) => !['Year', 'Category', 'Transmission', 'Seats'].includes(k)),
        ['Seats', car.seats], ['Price a day', `${money.format(car.pricePerDay)} ₸`],
        ['Status', car.available ? 'Available' : car.rentedUntil ? `Rented until ${formatDate(car.rentedUntil)}` : 'Not available'],
        ['Features', (car.features ?? []).join(', ') || '–'], ['Added', formatDate(car.addedAt)],
        ['Photo', car.photoCredit ? `${car.photoCredit.author}, ${car.photoCredit.license}` : car.photo ? 'Own photo' : 'No photo'],
      ];
      $('view-fields').replaceChildren(...fields.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: String(v) })]));
      $('view-rentals').replaceChildren(...(rentals.length
        ? rentals.map((r) => el('li', { textContent: `${formatDate(r.from)} – ${formatDate(r.to)} · ${r.customerName} · ${money.format(r.total)} ₸ · ${r.status}` }))
        : [el('li', { className: 'muted', textContent: 'No bookings for this car yet.' })]));
      viewDialog.showModal();
    } catch (err) {
      say(err.message, 'error');
    }
  }

  // Add and edit
  const SPECS = ['fuel', 'drive', 'engine', 'power', 'consumption', 'luggage', 'doors', 'color'];
  const FIELDS = ['brand', 'model', 'year', 'categoryId', 'transmission', 'seats', 'pricePerDay', 'features', 'plate', 'available', ...SPECS];

  function fillForm(car) {
    const f = carForm.elements;
    f.brand.value = car?.brand ?? '';
    f.model.value = car?.model ?? '';
    f.year.value = car?.year ?? '';
    f.categoryId.value = car?.categoryId ?? '';
    f.transmission.value = car?.transmission ?? 'automatic';
    f.seats.value = car?.seats ?? '';
    f.pricePerDay.value = car?.pricePerDay ?? '';
    f.features.value = (car?.features ?? []).join(', ');
    f.plate.value = car?.plate ?? '';
    f.available.checked = car?.available ?? true;
    for (const n of SPECS) f[n].value = car?.[n] ?? '';
    FIELDS.forEach((n) => f[n].removeAttribute('aria-invalid'));
    carErrors.replaceChildren();
    clearPhoto();
  }

  const showErrors = (text) => carErrors.replaceChildren(...text.split('; ').map((m) => el('li', { textContent: m })));

  // Without a new photo the preview shows the photo the car already has.
  function showPhoto() {
    const src = newPhoto ?? editing?.photo;
    $('photo-preview').hidden = !src;
    $('photo-remove').hidden = !newPhoto;
    if (src) $('photo-preview-img').src = src;
    else $('photo-preview-img').removeAttribute('src');
  }
  function clearPhoto() {
    newPhoto = null;
    $('car-photo').value = '';
    showPhoto();
  }
  $('photo-remove').addEventListener('click', clearPhoto);
  $('car-photo').addEventListener('change', async () => {
    const file = $('car-photo').files[0];
    if (!file) return clearPhoto();
    try {
      newPhoto = await imageToDataUrl(file);
      carErrors.replaceChildren();
      showPhoto();
    } catch (err) {
      clearPhoto();
      showErrors(err.message);
    }
  });

  function readFormValues() {
    const f = carForm.elements;
    const num = (v) => (v === '' ? undefined : Number(v));
    return {
      brand: f.brand.value.trim(),
      model: f.model.value.trim(),
      year: num(f.year.value),
      categoryId: num(f.categoryId.value),
      transmission: f.transmission.value,
      seats: num(f.seats.value),
      pricePerDay: num(f.pricePerDay.value),
      features: f.features.value.split(',').map((s) => s.trim()).filter(Boolean),
      plate: f.plate.value.trim() || undefined,
      available: f.available.checked,
      fuel: f.fuel.value || undefined,
      drive: f.drive.value || undefined,
      engine: num(f.engine.value),
      power: num(f.power.value),
      consumption: num(f.consumption.value),
      luggage: num(f.luggage.value),
      doors: num(f.doors.value),
      color: f.color.value.trim() || undefined,
    };
  }

  // `car` is the car being edited; `draft` fills a new car with what is already known.
  async function openForm(title, car, draft = null) {
    let problem = '';
    try {
      await fillCategories(carForm.elements.categoryId, 'id');
    } catch (err) {
      problem = `Could not load categories: ${err.message}`;
    }
    editing = car;
    $('car-dialog-title').textContent = title;
    fillForm(car ?? draft);
    if (problem) showErrors(problem);
    carDialog.showModal();
  }
  const openAdd = (draft) => openForm('Add a car', null, draft);
  const openEdit = (car) => openForm(`Edit ${car.brand} ${car.model}`, car);

  $('dash-add').addEventListener('click', () => openAdd());

  // Find a model: data of the external API through our server
  $('finder-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.submitter;
    const note = $('finder-message');
    const box = $('finder-results');
    box.hidden = true;
    button.disabled = true;
    showMessage(note, 'Looking for models…');
    try {
      const { total, data } = await requestJson(`/api/external?${new URLSearchParams({ query: $('finder-query').value.trim() })}`);
      $('finder-rows').replaceChildren(...data.map((m) => el('tr', {},
        el('td', { textContent: m.make }),
        el('td', { textContent: m.model }),
        el('td', { textContent: String(m.modelId) }),
        el('td', {}, el('div', { className: 'row-actions' },
          actionButton('Add', `Add ${m.make} ${m.model}`, () => openAdd({ brand: m.make, model: m.model })))))));
      box.hidden = false;
      box.scrollTop = 0;
      showMessage(note, total > data.length ? `Showing ${data.length} of ${total} models. Write the brand in full to see fewer.` : `${total} model(s) found.`);
    } catch (err) {
      showMessage(note, err.status ? err.message : 'Could not reach the server.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  carForm.addEventListener('submit', async (event) => {
    if (event.submitter?.value !== 'save') return;
    event.preventDefault();
    const values = readFormValues();
    let url = '/api/cars';
    let method = 'POST';
    let body = newPhoto ? { ...values, photo: newPhoto } : values;
    if (editing) {
      // PATCH: send only what changed
      body = {};
      for (const [k, v] of Object.entries(values)) {
        if (v === undefined && editing[k] !== undefined) body[k] = null; // the field was emptied
        else if (v !== undefined && JSON.stringify(v) !== JSON.stringify(editing[k])) body[k] = v;
      }
      if (Object.keys(body).length === 0 && !newPhoto) { carDialog.close(); say('Nothing changed.'); return; }
      url = `/api/cars/${encodeURIComponent(editing.id)}`;
      method = 'PATCH';
    }
    const save = $('car-dialog-save');
    save.disabled = true;
    try {
      const send = (to, how, data) => requestJson(to, { method: how, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      let car = editing;
      if (Object.keys(body).length) car = await send(url, method, body);
      if (editing && newPhoto) {
        editing = car; // if the photo fails, a second Save does not repeat the PATCH
        car = await send(`${url}/photo`, 'POST', { photo: newPhoto });
      }
      carDialog.close();
      say(editing ? `${car.brand} ${car.model} was updated.` : `${car.brand} ${car.model} was added.`, 'success');
      await refresh();
    } catch (err) {
      // Validation errors: list them and mark the fields
      const f = carForm.elements;
      FIELDS.forEach((n) => (err.fields?.includes(n) ? f[n].setAttribute('aria-invalid', 'true') : f[n].removeAttribute('aria-invalid')));
      showErrors(err.message);
    } finally {
      save.disabled = false;
    }
  });

  // Delete with confirmation
  let deleting = null;
  function askDelete(car) {
    deleting = car;
    $('confirm-text').textContent = `${car.brand} ${car.model} (${car.year}) will be removed from the fleet. This cannot be undone.`;
    confirmDialog.showModal();
  }
  // The submit event tells which button was pressed; the dialog closes by itself afterwards
  confirmDialog.querySelector('form').addEventListener('submit', async (event) => {
    if (event.submitter?.value !== 'delete' || !deleting) { deleting = null; return; }
    const car = deleting;
    deleting = null;
    try {
      await requestJson(`/api/cars/${encodeURIComponent(car.id)}`, { method: 'DELETE' });
      say(`${car.brand} ${car.model} was deleted.`, 'success');
      await refresh();
    } catch (err) {
      say(err.message, 'error'); // 409 when the car is rented
    }
  });

  // Business operation: take a rented car back
  async function returnCar(car) {
    try {
      await requestJson(`/api/cars/${encodeURIComponent(car.id)}/return`, { method: 'POST' });
      say(`${car.brand} ${car.model} is available again.`, 'success');
      await refresh();
    } catch (err) {
      say(err.message, 'error');
    }
  }

  // Number fields: digits only
  carForm.querySelectorAll('input[type="number"]').forEach((input) => input.addEventListener('keydown', (e) => {
    // a decimal point is allowed only where the field takes decimals (engine, fuel use)
    const banned = input.step === '0.1' ? ['-', '+', 'e', 'E', ','] : ['-', '+', 'e', 'E', '.', ','];
    if (banned.includes(e.key)) e.preventDefault();
  }));
  carForm.elements.year.max = CURRENT_YEAR + 1;

  fillCategories(controls.category, 'name').catch(() => {}); // loadRows shows the error
  refresh();
}

// Springs, based on the motion.js engine from designbookmark.com
// A spring: position x, speed v, target t, stiffness k, damping c. Reduced motion makes it critically damped.

const Motion = (() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const S = (x, k = 400, c = 30) => ({ x, v: 0, t: x, k, c: reduce ? 2 * Math.sqrt(k) : c });
  const step = (s, dt) => {
    const a = -s.k * (s.x - s.t) - s.c * s.v;
    s.v += a * dt;
    s.x += s.v * dt;
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const timers = [];
  const after = (sec, fn) => timers.push({ t: sec, fn });

  const comps = [];
  let last = performance.now();
  function loop(now) {
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    for (let i = timers.length - 1; i >= 0; i--) {
      if ((timers[i].t -= dt) <= 0) timers.splice(i, 1)[0].fn();
    }
    const sub = 4; // four small steps per frame keep stiff springs stable
    for (let k = 0; k < sub; k++) comps.forEach((c) => c.frame(dt / sub));
    comps.forEach((c) => c.render());
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  return { S, step, clamp, after, reduce, register: (c) => comps.push(c) };
})();

// Navigation links play their move first, then open the page.
const NAV_DELAY = Motion.reduce ? 0.12 : 0.3;
const isPlainClick = (e) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
const isDesktop = () => matchMedia('(min-width: 1001px)').matches;
// offsetParent is always null for position: fixed, so check for a rendered box instead.
const isShown = (el) => el.getClientRects().length > 0;

// Desktop: sidebar that folds to an icon rail ("Sidebar collapse")

function initSidebar() {
  const side = $('side');
  if (!side) return;
  const { S, step, clamp, after } = Motion;
  const OPEN = 236, CLOSED = 72;
  const col = $('side-col');
  const hl = $('side-hl');
  const logo = side.querySelector('.side-logo');
  const items = [...side.querySelectorAll('.side-it')];
  // Each label has its own opacity spring, so the names come back one after another.
  const labels = [...side.querySelectorAll('.lb')].map((el) => ({ el, s: S(1, 300, 26) }));

  let open = document.documentElement.dataset.side !== 'collapsed';
  const W = S(open ? OPEN : CLOSED, 260, 24); // panel width
  const R = S(open ? 0 : 1, 300, 22); // 0 = open, 1 = folded: turns the arrow, fades the logo
  const Y = S(0, 380, 28); // highlight position
  labels.forEach((l) => { l.s.x = l.s.t = open ? 1 : 0; });

  let cur = items.findIndex((a) => a.hasAttribute('aria-current'));
  let placed = false;

  function setOpen(o) {
    open = o;
    if (o) delete document.documentElement.dataset.side;
    else document.documentElement.dataset.side = 'collapsed';
    localStorage.setItem('side', o ? 'open' : 'collapsed');
    col.setAttribute('aria-expanded', String(o));
    col.setAttribute('aria-label', o ? 'Collapse menu' : 'Expand menu');
    W.t = o ? OPEN : CLOSED;
    R.t = o ? 0 : 1;
    labels.forEach((l, i) => (o ? after(0.06 + i * 0.04, () => { if (open) l.s.t = 1; }) : (l.s.t = 0)));
  }
  col.setAttribute('aria-expanded', String(open));
  col.setAttribute('aria-label', open ? 'Collapse menu' : 'Expand menu');
  col.addEventListener('click', () => setOpen(!open));

  items.forEach((a, i) => a.addEventListener('click', (e) => {
    if (!isPlainClick(e) || i === cur) return;
    e.preventDefault();
    items[cur]?.removeAttribute('aria-current');
    a.setAttribute('aria-current', 'page');
    cur = i;
    // A real-time timer: the page opens on time even if the device draws few frames.
    setTimeout(() => { location.href = a.href; }, NAV_DELAY * 1000);
  }));

  Motion.register({
    frame(dt) {
      if (cur >= 0) Y.t = items[cur].offsetTop;
      if (!placed && cur >= 0 && isShown(side)) { Y.x = Y.t; placed = true; }
      [W, R, Y].forEach((s) => step(s, dt));
      labels.forEach((l) => step(l.s, dt));
    },
    render() {
      side.style.width = W.x.toFixed(2) + 'px';
      document.body.style.paddingLeft = isDesktop() ? W.x.toFixed(2) + 'px' : '';
      col.firstElementChild.style.transform = `rotate(${(180 * R.x).toFixed(2)}deg)`;
      // folded, the arrow takes the logo's place
      logo.style.opacity = clamp(1 - R.x * 2, 0, 1).toFixed(3);
      labels.forEach((l) => {
        const o = clamp(l.s.x, 0, 1);
        l.el.style.opacity = o.toFixed(3);
        l.el.style.transform = `translateX(${((1 - o) * -10).toFixed(2)}px)`;
      });
      hl.style.transform = `translateY(${Y.x.toFixed(2)}px)`;
      hl.style.visibility = cur >= 0 ? 'visible' : 'hidden';
    },
  });
}

// Phone: "More" button with FAQ and the admin entry

function initMoreSheet() {
  const button = $('bar-more');
  const sheet = $('more-sheet');
  if (!button || !sheet) return;

  const open = () => {
    // line the sheet up with the right end of the bar (the bar may be scaled on narrow phones)
    const r = $('bar').getBoundingClientRect();
    sheet.style.right = `${Math.max(12, innerWidth - r.right)}px`;
    sheet.style.bottom = `${innerHeight - r.top + 10}px`;
    sheet.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    sheet.querySelector('.more-it').focus();
  };
  const close = (returnFocus = true) => {
    if (sheet.hidden) return;
    sheet.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (returnFocus) button.focus();
  };

  button.addEventListener('click', () => (sheet.hidden ? open() : close()));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  document.addEventListener('pointerdown', (e) => {
    if (!sheet.contains(e.target) && !button.contains(e.target)) close(false);
  });
  addEventListener('resize', () => close(false));
}

// Phone: tab bar where the current tab shows its name ("Bottom bar")

function initBottomBar() {
  const bar = $('bar');
  if (!bar) return;
  const { S, step, clamp, after } = Motion;
  const hl = $('bar-hl');
  const tabs = [...bar.querySelectorAll('.bar-it')].map((el) => ({
    el,
    nm: el.querySelector('.nm'),
    svg: el.querySelector('svg'),
    full: 0,
    w: S(0, 300, 26), // label width
    p: S(1, 520, 14), // icon pop
  }));
  const X = S(0, 340, 28), Wd = S(0, 340, 28); // highlight position and width
  let cur = tabs.findIndex((t) => t.el.hasAttribute('aria-current'));
  let ready = false;

  // Label widths can only be measured while the bar is shown (phone width).
  function measure() {
    tabs.forEach((t) => {
      t.nm.style.width = 'auto';
      t.nm.style.paddingLeft = '0px';
      t.full = t.nm.offsetWidth + 8;
      t.nm.style.width = '0px';
    });
    // The current tab starts fully open, so the highlight is measured at its final width.
    tabs.forEach((t, k) => {
      const w = k === cur ? t.full : 0;
      t.w.x = t.w.t = w;
      t.nm.style.width = w + 'px';
      t.nm.style.paddingLeft = w ? '8px' : '0px';
      t.nm.style.opacity = w ? '1' : '0';
    });
    ready = true;
  }

  function pick(i) {
    tabs[cur]?.el.removeAttribute('aria-current');
    tabs[i].el.setAttribute('aria-current', 'page');
    cur = i;
    tabs.forEach((t, k) => { t.w.t = k === i ? t.full : 0; });
    tabs[i].p.x = 0.72; // the icon squashes, then pops back
    tabs[i].p.v = 6;
  }

  tabs.forEach((t, i) => t.el.addEventListener('click', (e) => {
    if (!isPlainClick(e) || i === cur) return;
    e.preventDefault();
    pick(i);
    setTimeout(() => { location.href = t.el.href; }, (NAV_DELAY + 0.05) * 1000);
  }));

  // Very narrow phones: shrink the whole bar a little instead of cutting it off.
  const fit = () => {
    const room = window.innerWidth - 24;
    const scale = Math.min(1, room / bar.offsetWidth);
    bar.style.transform = `translateX(-50%) scale(${scale.toFixed(4)})`;
  };

  let first = true;
  Motion.register({
    frame(dt) {
      if (!isShown(bar)) { ready = false; first = true; return; }
      if (!ready) measure();
      tabs.forEach((t) => { step(t.w, dt); step(t.p, dt); });
      if (cur < 0) return;
      X.t = tabs[cur].el.offsetLeft;
      Wd.t = tabs[cur].el.offsetWidth;
      if (first) { X.x = X.t; Wd.x = Wd.t; first = false; }
      step(X, dt);
      step(Wd, dt);
    },
    render() {
      if (!ready) return;
      tabs.forEach((t) => {
        const w = Math.max(0, t.w.x);
        const share = t.full ? w / t.full : 0;
        t.nm.style.width = w.toFixed(2) + 'px';
        t.nm.style.paddingLeft = clamp(share, 0, 1) * 8 + 'px';
        t.nm.style.opacity = clamp(share * 1.4 - 0.4, 0, 1).toFixed(3);
        t.svg.style.transform = `scale(${t.p.x.toFixed(4)})`;
      });
      hl.style.transform = `translateX(${X.x.toFixed(2)}px)`;
      hl.style.width = Wd.x.toFixed(2) + 'px';
      hl.style.visibility = cur >= 0 ? 'visible' : 'hidden';
      fit();
    },
  });
}

// Every page: the admin button. A visitor gets the code form, the admin gets a link to the panel or "Log out".

function initAdminAccess() {
  const buttons = [...document.querySelectorAll('[data-admin-button]')];
  if (!buttons.length) return;
  const onPanel = location.pathname === '/admin';
  let admin = onPanel; // the server sends /admin only to a logged-in admin
  const label = (text) => buttons.forEach((b) => {
    b.querySelector('[data-admin-label]').textContent = text;
    b.title = text;
  });
  if (onPanel) label('Log out');

  const code = el('input', { type: 'password', name: 'code', inputMode: 'numeric', autocomplete: 'off', maxLength: 64 });
  const message = el('p', { className: 'message', role: 'alert' });
  const enter = el('button', { type: 'submit', className: 'btn btn-primary', value: 'login', textContent: 'Log in' });
  const form = el('form', { method: 'dialog', className: 'dialog-form', noValidate: true },
    el('button', { type: 'button', className: 'dialog-close', textContent: '×', ariaLabel: 'Close', onclick: () => dialog.close() }),
    el('h2', { id: 'admin-title', textContent: 'Admin login' }),
    el('label', {}, 'Admin code ', code),
    message,
    el('div', { className: 'dialog-actions' }, enter));
  const dialog = el('dialog', { id: 'admin-dialog' }, form);
  dialog.setAttribute('aria-labelledby', 'admin-title');
  document.body.append(dialog);
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  function openLogin() {
    code.value = '';
    code.removeAttribute('aria-invalid');
    showMessage(message, '');
    dialog.showModal();
    code.focus();
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    enter.disabled = true;
    showMessage(message, 'Checking…');
    try {
      await requestJson('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.value }),
      });
      location.href = '/admin';
    } catch (err) {
      showMessage(message, err.status ? err.message : 'Could not reach the server.', 'error');
      code.setAttribute('aria-invalid', 'true');
      code.select();
      enter.disabled = false;
    }
  });

  buttons.forEach((b) => b.addEventListener('click', async () => {
    if (onPanel) {
      try {
        await requestJson('/api/admin/logout', { method: 'POST' });
        location.href = '/';
      } catch {
        label('Try again');
      }
    } else if (admin) {
      location.href = '/admin';
    } else {
      openLogin();
    }
  }));

  if (onPanel) return;
  requestJson('/api/admin/session').then((s) => {
    admin = s.admin;
    if (admin) label('Admin panel');
  }).catch(() => {}); // without an answer the button stays "Admin login"

  // The server sends a visitor who opens /admin here.
  const url = new URL(location.href);
  if (url.searchParams.get('admin') === 'login') {
    url.searchParams.delete('admin');
    history.replaceState(null, '', url);
    openLogin();
  }
}

// Every page: theme switch

function initThemeToggle() {
  const buttons = [...document.querySelectorAll('[data-theme-toggle]')];
  const show = () => {
    // The label names the action: it switches to the other theme.
    const label = document.documentElement.dataset.theme === 'dark' ? 'Light theme' : 'Dark theme';
    buttons.forEach((b) => { (b.querySelector('.lb') ?? b).textContent = label; });
  };
  // Each icon squashes and pops back on the same spring as the bottom bar icons (520 / 14).
  const pops = buttons.map((b) => ({ icon: b.querySelector('.theme-icon'), p: Motion.S(1, 520, 14) }));
  Motion.register({
    frame(dt) { pops.forEach((o) => Motion.step(o.p, dt)); },
    render() { pops.forEach((o) => { if (o.icon) o.icon.style.transform = `scale(${o.p.x.toFixed(4)})`; }); },
  });

  buttons.forEach((b, i) => b.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    const apply = () => {
      document.documentElement.dataset.theme = next;
      localStorage.setItem('theme', next);
      show();
    };
    pops[i].p.x = 0.7;
    pops[i].p.v = 6;

    // Without View Transitions (older browsers) or with reduced motion: switch at once.
    if (!document.startViewTransition || Motion.reduce) return apply();

    // The new theme grows as a circle from the middle of the button until it covers the screen.
    const r = b.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const transition = document.startViewTransition(apply);
    transition.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
        { duration: 700, easing: 'cubic-bezier(0.22, 0.8, 0.24, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    });
  }));
  show();
}

document.documentElement.classList.add('nav-js');
initThemeToggle();
initSidebar();
initBottomBar();
initMoreSheet();
initAdminAccess();
if ($('recent-list')) initHome();
if ($('cars-list')) initCatalog();
if ($('car-page')) initCarPage();
if ($('rent-dialog')) initRentDialog($('recent-list') ?? $('cars-list') ?? $('car-page'));
if ($('dash-rows')) initDashboard();
