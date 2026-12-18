// Frontend for every page. Each part starts only if its elements exist on the current page.

const $ = (id) => document.getElementById(id);
const money = new Intl.NumberFormat('ru-RU');
const CURRENT_YEAR = new Date().getFullYear();
const DELIVERY_PRICE = 5000;
const CATEGORY_LABELS = { economy: 'Economy', sedan: 'Sedan', suv: 'SUV', minivan: 'Minivan', luxury: 'Luxury' };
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

// fetch() + JSON; throws an Error with the server's own message when the status is not 2xx.
async function requestJson(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? `Request failed with status ${response.status}`);
  return data;
}

/* ---------- Photos: the browser makes the image smaller before sending it ---------- */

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

/* ---------- Car cards ---------- */

function renderCar(car, { allowPhotoUpload = false } = {}) {
  const name = `${escapeHtml(car.brand)} ${escapeHtml(car.model)}`;
  const tags = (car.features ?? []).map((f) => `<li>${escapeHtml(f)}</li>`).join('');
  // Photos taken from Wikimedia Commons carry their author and licence, which the licence requires us to show.
  const credit = car.photoCredit
    ? `<figcaption class="photo-credit">Photo: <a href="${escapeHtml(car.photoCredit.source)}" target="_blank" rel="noopener">${escapeHtml(car.photoCredit.author)}</a>, ${escapeHtml(car.photoCredit.license)}</figcaption>`
    : '';
  const photo = car.photo
    ? `<figure class="car-figure"><img class="car-photo" src="${escapeHtml(car.photo)}" alt="${name}" width="640" height="400" loading="lazy">${credit}</figure>`
    : `<div class="car-photo photo-missing">
        <span>No photo yet</span>
        ${allowPhotoUpload ? `<button type="button" class="btn btn-secondary btn-small" data-photo="${escapeHtml(car.id)}" aria-label="Add photo: ${name}">Add photo</button>` : ''}
      </div>`;
  return `
    <article class="card">
      ${photo}
      <div class="card-body">
        <div class="card-top">
          <h3>${name}</h3>
          <span class="badge ${car.available ? 'yes' : 'no'}">${car.available ? 'Available' : 'Rented'}</span>
        </div>
        <p class="meta">
          ${escapeHtml(car.year)} · ${escapeHtml(CATEGORY_LABELS[car.category] ?? car.category)} ·
          ${escapeHtml(car.transmission)} · ${escapeHtml(car.seats)} seats
        </p>
        ${tags ? `<ul class="tags">${tags}</ul>` : ''}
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
          <button type="button" class="link-button" data-return="${escapeHtml(car.id)}" aria-label="Mark ${name} as returned">Mark as returned (staff)</button>
        </div>`}
      </div>
    </article>`;
}

/* ---------- Home page: fleet numbers and recently added cars ---------- */

async function initHome() {
  const list = $('recent-list');
  const message = $('list-message');
  try {
    const all = await requestJson('/api/cars');
    $('stat-total').textContent = all.length;
    $('stat-available').textContent = all.filter((c) => c.available).length;
    const prices = all.map((c) => c.pricePerDay);
    $('stat-min').textContent = prices.length ? money.format(Math.min(...prices)) : '–';

    renderCategories(all);
    redraw = initHome; // after a rent the numbers above change too, so the whole block reloads

    cars = [...all].sort((a, b) => String(b.addedAt).localeCompare(String(a.addedAt))).slice(0, 3);
    if (cars.length === 0) {
      list.innerHTML = '<p class="empty">No cars yet. Staff can add the first one on the <a href="/add-car">Add a car</a> page.</p>';
      return;
    }
    list.innerHTML = cars.map((car) => renderCar(car)).join('');
  } catch (err) {
    showMessage(message, err.message || 'Could not reach the server.', 'error');
  }
}

// One card per category, with the lowest real price and a photo of a car from that category.
const CATEGORY_TEXT = {
  economy: 'Small and cheap to run, easy to park in the city.',
  sedan: 'Comfortable for daily trips and business meetings.',
  suv: 'High clearance and all-wheel drive for winter roads.',
  minivan: 'Room for up to nine people and their luggage.',
  luxury: 'Premium cars for special occasions and guests.',
};

function renderCategories(all) {
  const box = $('category-list');
  if (!box) return;
  box.innerHTML = Object.keys(CATEGORY_LABELS).map((key) => {
    const inCat = all.filter((c) => c.category === key);
    if (inCat.length === 0) return '';
    const label = CATEGORY_LABELS[key];
    const minPrice = Math.min(...inCat.map((c) => c.pricePerDay));
    const withPhoto = inCat.find((c) => c.photo);
    const credit = withPhoto?.photoCredit
      ? `<figcaption class="photo-credit">Photo: <a href="${escapeHtml(withPhoto.photoCredit.source)}" target="_blank" rel="noopener">${escapeHtml(withPhoto.photoCredit.author)}</a>, ${escapeHtml(withPhoto.photoCredit.license)}</figcaption>`
      : '';
    const image = withPhoto
      ? `<figure class="car-figure"><img class="category-photo" src="${escapeHtml(withPhoto.photo)}" alt="${escapeHtml(withPhoto.brand)} ${escapeHtml(withPhoto.model)}" width="640" height="400" loading="lazy">${credit}</figure>`
      : '<div class="category-photo photo-missing"><span>No photo yet</span></div>';
    return `
      <article class="category-card">
        ${image}
        <h3>${label}</h3>
        <p class="muted">${CATEGORY_TEXT[key]}</p>
        <p class="cat-price">from <b>${money.format(minPrice)} ₸</b> a day · ${inCat.length} car(s)</p>
        <a class="btn btn-yellow" href="/cars?category=${key}" aria-label="See ${label} cars">See cars</a>
      </article>`;
  }).join('');
}

/* ---------- Cars page: filter, search, sort, photo upload ---------- */

function initCatalog() {
  const list = $('cars-list');
  const message = $('list-message');
  const categoryFilter = $('category-filter');
  const searchInput = $('search');
  const sortSelect = $('sort');
  const onlyAvailable = $('only-available');
  const photoInput = $('photo-input');

  redraw = () => renderList();

  // Search, "only available" and sorting work on the list already received from the server.
  function renderList() {
    const query = searchInput.value.trim().toLowerCase();
    let visible = cars.filter((car) =>
      `${car.brand} ${car.model}`.toLowerCase().includes(query) && (!onlyAvailable.checked || car.available)
    );
    const sorters = {
      'price-asc': (a, b) => a.pricePerDay - b.pricePerDay,
      'price-desc': (a, b) => b.pricePerDay - a.pricePerDay,
      'year-desc': (a, b) => b.year - a.year,
    };
    if (sorters[sortSelect.value]) visible = [...visible].sort(sorters[sortSelect.value]);

    if (visible.length === 0) {
      list.innerHTML = '<p class="empty">No cars match your filters. Try another category or clear the search.</p>';
      showMessage(message, '');
      return;
    }
    list.innerHTML = visible.map((car) => renderCar(car, { allowPhotoUpload: true })).join('');
    showMessage(message, `Showing ${visible.length} of ${cars.length} car(s).`);
  }

  // The category filter is sent to the server as a query parameter: /api/cars?category=suv
  async function loadCars() {
    const category = categoryFilter.value;
    const url = category ? `/api/cars?category=${encodeURIComponent(category)}` : '/api/cars';
    showMessage(message, 'Loading cars…');
    try {
      cars = await requestJson(url);
      renderList();
    } catch (err) {
      cars = [];
      list.innerHTML = '';
      showMessage(message, err.message || 'Could not reach the server.', 'error');
    }
  }

  // Links like /cars?category=suv (from the home page) open the page already filtered.
  const fromUrl = new URLSearchParams(location.search).get('category');
  if (fromUrl && CATEGORY_LABELS[fromUrl]) categoryFilter.value = fromUrl;
  categoryFilter.addEventListener('change', () => {
    const url = new URL(location.href);
    if (categoryFilter.value) url.searchParams.set('category', categoryFilter.value);
    else url.searchParams.delete('category');
    history.replaceState(null, '', url);
    loadCars();
  });
  searchInput.addEventListener('input', renderList);
  sortSelect.addEventListener('change', renderList);
  onlyAvailable.addEventListener('change', renderList);

  // "Add photo" opens the file picker; the chosen file is sent to POST /api/cars/:id/photo.
  list.addEventListener('click', (event) => {
    const button = event.target.closest('[data-photo]');
    if (!button) return;
    photoInput.dataset.carId = button.dataset.photo;
    photoInput.value = '';
    photoInput.click();
  });

  photoInput.addEventListener('change', async () => {
    const file = photoInput.files[0];
    const id = photoInput.dataset.carId;
    if (!file || !id) return;
    showMessage(message, 'Uploading photo…');
    try {
      const photo = await imageToDataUrl(file);
      const car = await requestJson(`/api/cars/${encodeURIComponent(id)}/photo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photo }),
      });
      cars = cars.map((c) => (c.id === car.id ? car : c));
      renderList();
      showMessage(message, `Photo added to ${car.brand} ${car.model}.`, 'success');
    } catch (err) {
      showMessage(message, err.message || 'Could not upload the photo.', 'error');
    }
  });

  loadCars();
}

/* ---------- Rent dialog (home and cars pages) ---------- */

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

  // A car changed on the server (rented or returned): keep the page's copy in step and draw again.
  function replaceCar(car) {
    cars = cars.map((c) => (c.id === car.id ? car : c));
    redraw();
  }

  listElement.addEventListener('click', async (event) => {
    const returnButton = event.target.closest('[data-return]');
    if (returnButton) {
      returnButton.disabled = true;
      try {
        const result = await requestJson(`/api/cars/${encodeURIComponent(returnButton.dataset.return)}/return`, { method: 'POST' });
        replaceCar(result.car);
      } catch (err) {
        returnButton.disabled = false;
        returnButton.textContent = err.message;
      }
      return;
    }

    const button = event.target.closest('[data-rent]');
    if (!button) return;
    selected = cars.find((c) => c.id === button.dataset.rent);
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
  });

  [rentFrom, rentTo, rentDelivery].forEach((el) => el.addEventListener('input', updateSummary));
  [nameInput, phoneInput].forEach((el) => el.addEventListener('input', () => el.removeAttribute('aria-invalid')));

  // "Rent this car": the server checks everything, saves the booking and marks the car as rented.
  form.addEventListener('submit', async (event) => {
    if (event.submitter?.value !== 'rent') return; // Close / Done buttons just close the dialog
    event.preventDefault();
    if (!selected) return;
    submit.disabled = true;
    showMessage(message, 'Saving your booking…');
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
      if (!response.ok) {
        // 400: wrong data, 409: somebody rented this car a moment ago
        const mark = (input, bad) => (bad ? input.setAttribute('aria-invalid', 'true') : input.removeAttribute('aria-invalid'));
        mark(nameInput, /customerName/.test(data.error ?? ''));
        mark(phoneInput, /phone/.test(data.error ?? ''));
        showMessage(message, data.error ?? 'Something went wrong', 'error');
        if (response.status === 409) {
          const fresh = await requestJson(`/api/cars/${encodeURIComponent(selected.id)}`);
          replaceCar(fresh);
        }
        return;
      }
      const { rental, car } = data;
      receipt.innerHTML = `
        <dt>Car</dt><dd>${escapeHtml(rental.car)}</dd>
        <dt>Dates</dt><dd>${escapeHtml(formatDate(rental.from))} – ${escapeHtml(formatDate(rental.to))} (${rental.days} day(s))</dd>
        <dt>Name</dt><dd>${escapeHtml(rental.customerName)}</dd>
        <dt>Total</dt><dd><b>${money.format(rental.total)} ₸</b></dd>
        <dt>Booking no.</dt><dd>${escapeHtml(rental.id.slice(0, 8).toUpperCase())}</dd>`;
      fields.hidden = true;
      done.hidden = false;
      replaceCar(car);
    } catch {
      showMessage(message, 'Could not reach the server.', 'error');
    } finally {
      submit.disabled = false;
    }
  });
  // Close the dialog when clicking on the dark backdrop
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}

/* ---------- Add a car page ---------- */

function initAddForm() {
  const form = $('car-form');
  const message = $('form-message');
  const photoInput = $('car-photo');
  const preview = $('photo-preview');
  const previewImg = $('photo-preview-img');
  let photoDataUrl = null;

  form.elements.year.max = CURRENT_YEAR + 1;

  // Number fields accept digits only: no minus, plus, exponent or decimal point.
  form.querySelectorAll('input[type="number"]').forEach((input) => {
    input.addEventListener('keydown', (event) => {
      if (['-', '+', 'e', 'E', '.', ','].includes(event.key)) event.preventDefault();
    });
    input.addEventListener('input', () => {
      input.removeAttribute('aria-invalid');
      if (input.value.startsWith('-')) input.value = input.value.replace('-', '');
    });
  });

  function clearPhoto() {
    photoDataUrl = null;
    photoInput.value = '';
    preview.hidden = true;
    previewImg.removeAttribute('src');
  }

  photoInput.addEventListener('change', async () => {
    const file = photoInput.files[0];
    if (!file) return clearPhoto();
    try {
      photoDataUrl = await imageToDataUrl(file);
      previewImg.src = photoDataUrl;
      preview.hidden = false;
      showMessage(message, '');
    } catch (err) {
      clearPhoto();
      showMessage(message, err.message, 'error');
    }
  });
  $('photo-remove').addEventListener('click', clearPhoto);

  function readForm() {
    const fd = new FormData(form);
    const toNumber = (v) => (v === '' ? undefined : Number(v));
    return {
      brand: fd.get('brand').trim(),
      model: fd.get('model').trim(),
      year: toNumber(fd.get('year')),
      category: fd.get('category') || undefined,
      transmission: fd.get('transmission'),
      seats: toNumber(fd.get('seats')),
      pricePerDay: toNumber(fd.get('pricePerDay')),
      available: fd.get('available') === 'on',
      features: fd.get('features').split(',').map((f) => f.trim()).filter(Boolean),
      ...(photoDataUrl ? { photo: photoDataUrl } : {}),
    };
  }

  // Highlights the fields mentioned in the server's error message.
  function markInvalidFields(text) {
    for (const name of ['brand', 'model', 'year', 'category', 'seats', 'pricePerDay']) {
      const field = form.elements[name];
      if (text.includes(name)) field.setAttribute('aria-invalid', 'true');
      else field.removeAttribute('aria-invalid');
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    showMessage(message, 'Saving…');
    try {
      const response = await fetch('/api/cars', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(readForm()),
      });
      const data = await response.json();
      if (!response.ok) {
        // Show the error message from the server (400)
        markInvalidFields(data.error ?? '');
        showMessage(message, data.error ?? 'Something went wrong', 'error');
        return;
      }
      markInvalidFields('');
      form.reset();
      clearPhoto();
      message.className = 'message success';
      message.innerHTML = `${escapeHtml(data.brand)} ${escapeHtml(data.model)} was added. <a href="/cars">Open the Cars page</a>`;
    } catch {
      showMessage(message, 'Could not reach the server.', 'error');
    } finally {
      button.disabled = false;
    }
  });
}

/* ---------- Springs (ported from the designbookmark motion.js) ---------- */
// A spring has a position x, a speed v, a target t, a stiffness k and a damping c.
// With "reduce motion" on, every spring is critically damped: it arrives without bouncing.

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

/* ---------- Desktop: sidebar that folds to an icon rail ("Sidebar collapse") ---------- */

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

/* ---------- Phone: tab bar where the current tab shows its name ("Bottom bar") ---------- */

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

/* ---------- Every page: theme switch ---------- */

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
if ($('recent-list')) initHome();
if ($('cars-list')) initCatalog();
if ($('rent-dialog')) initRentDialog($('recent-list') ?? $('cars-list'));
if ($('car-form')) initAddForm();
