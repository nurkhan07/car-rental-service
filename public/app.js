// Frontend for every page. Each part starts only if its elements exist on the current page.

const $ = (id) => document.getElementById(id);
const money = new Intl.NumberFormat('ru-RU');
const CURRENT_YEAR = new Date().getFullYear();
const DELIVERY_PRICE = 5000;
const CATEGORY_LABELS = { economy: 'Economy', sedan: 'Sedan', suv: 'SUV', minivan: 'Minivan', luxury: 'Luxury' };
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

let cars = []; // cars shown on the current page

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

/* ---------- Cars page: filter, search, sort, photo upload ---------- */

function initCatalog() {
  const list = $('cars-list');
  const message = $('list-message');
  const categoryFilter = $('category-filter');
  const searchInput = $('search');
  const sortSelect = $('sort');
  const onlyAvailable = $('only-available');
  const photoInput = $('photo-input');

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

  categoryFilter.addEventListener('change', loadCars);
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

  const isoDate = (date) => date.toISOString().slice(0, 10);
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

  listElement.addEventListener('click', (event) => {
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
    updateSummary();
    dialog.showModal();
  });

  [rentFrom, rentTo, rentDelivery].forEach((el) => el.addEventListener('input', updateSummary));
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

/* ---------- Every page: theme and mobile menu ---------- */

function initThemeToggle() {
  const toggle = $('theme-toggle');
  const show = () => {
    // The label names the action: it switches to the other theme.
    toggle.textContent = document.documentElement.dataset.theme === 'dark' ? 'Light theme' : 'Dark theme';
  };
  toggle.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('theme', next);
    show();
  });
  show();
}

function initMenu() {
  const menuToggle = $('menu-toggle');
  const navLinks = $('nav-links');
  menuToggle.addEventListener('click', () => {
    const open = navLinks.classList.toggle('open');
    menuToggle.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && navLinks.classList.contains('open')) {
      navLinks.classList.remove('open');
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.focus();
    }
  });
}

initThemeToggle();
initMenu();
if ($('recent-list')) initHome();
if ($('cars-list')) initCatalog();
if ($('rent-dialog')) initRentDialog($('recent-list') ?? $('cars-list'));
if ($('car-form')) initAddForm();
