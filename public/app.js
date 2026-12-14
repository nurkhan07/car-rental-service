const carsList = document.getElementById('cars-list');
const listMessage = document.getElementById('list-message');
const categoryFilter = document.getElementById('category-filter');
const searchInput = document.getElementById('search');
const sortSelect = document.getElementById('sort');
const onlyAvailable = document.getElementById('only-available');

const form = document.getElementById('car-form');
const formMessage = document.getElementById('form-message');

const rentDialog = document.getElementById('rent-dialog');
const rentCar = document.getElementById('rent-car');
const rentFrom = document.getElementById('rent-from');
const rentTo = document.getElementById('rent-to');
const rentDelivery = document.getElementById('rent-delivery');
const rentSummary = document.getElementById('rent-summary');

const money = new Intl.NumberFormat('ru-RU');
const DELIVERY_PRICE = 5000;
const CURRENT_YEAR = new Date().getFullYear();
const CATEGORY_LABELS = { economy: 'Economy', sedan: 'Sedan', suv: 'SUV', minivan: 'Minivan', luxury: 'Luxury' };

let cars = [];          // cars returned by the server for the current category
let selectedCar = null; // car opened in the rent dialog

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

/* ---------- Cars list ---------- */

function renderCar(car) {
  const tags = (car.features ?? []).map((f) => `<li>${escapeHtml(f)}</li>`).join('');
  return `
    <article class="card">
      <div class="card-top">
        <h3>${escapeHtml(car.brand)} ${escapeHtml(car.model)}</h3>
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
          aria-label="${car.available ? 'Rent' : 'Not available:'} ${escapeHtml(car.brand)} ${escapeHtml(car.model)}"
          ${car.available ? '' : 'disabled'}>
          ${car.available ? 'Rent' : 'Not available'}
        </button>
      </div>
    </article>`;
}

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
    carsList.innerHTML = '<p class="empty">No cars match your filters. Try another category or clear the search.</p>';
    showMessage(listMessage, '');
    return;
  }
  carsList.innerHTML = visible.map(renderCar).join('');
  showMessage(listMessage, `Showing ${visible.length} of ${cars.length} car(s).`);
}

// The category filter is sent to the server as a query parameter: /api/cars?category=suv
async function loadCars() {
  const category = categoryFilter.value;
  const url = category ? `/api/cars?category=${encodeURIComponent(category)}` : '/api/cars';
  showMessage(listMessage, 'Loading cars…');
  try {
    const response = await fetch(url);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? 'Could not load cars');
    cars = data;
    renderList();
  } catch (err) {
    cars = [];
    carsList.innerHTML = '';
    showMessage(listMessage, err.message || 'Could not reach the server.', 'error');
  }
}

async function loadStats() {
  try {
    const response = await fetch('/api/cars');
    if (!response.ok) return;
    const all = await response.json();
    document.getElementById('stat-total').textContent = all.length;
    document.getElementById('stat-available').textContent = all.filter((c) => c.available).length;
    const prices = all.map((c) => c.pricePerDay);
    document.getElementById('stat-min').textContent = prices.length ? money.format(Math.min(...prices)) : '–';
  } catch {
    // Stats are decorative; the list shows the real error.
  }
}

categoryFilter.addEventListener('change', loadCars);
searchInput.addEventListener('input', renderList);
sortSelect.addEventListener('change', renderList);
onlyAvailable.addEventListener('change', renderList);

/* ---------- Rent dialog ---------- */

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date, days) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function updateRentSummary() {
  if (!selectedCar) return;
  rentTo.min = rentFrom.value;

  const from = new Date(rentFrom.value);
  const to = new Date(rentTo.value);
  const days = Math.round((to - from) / 86_400_000);

  if (!rentFrom.value || !rentTo.value || Number.isNaN(days)) {
    rentSummary.innerHTML = '<p class="error">Choose pick-up and return dates.</p>';
    return;
  }
  if (days < 1) {
    rentSummary.innerHTML = '<p class="error">Return date must be at least one day after pick-up.</p>';
    return;
  }

  const discount = days >= 30 ? 0.2 : days >= 7 ? 0.1 : 0;
  const base = days * selectedCar.pricePerDay;
  const discountSum = Math.round(base * discount);
  const delivery = rentDelivery.checked ? DELIVERY_PRICE : 0;
  const total = base - discountSum + delivery;

  rentSummary.innerHTML = `
    <dl>
      <dt>${days} day(s) × ${money.format(selectedCar.pricePerDay)} ₸</dt><dd>${money.format(base)} ₸</dd>
      ${discount ? `<dt>Long-term discount −${discount * 100}%</dt><dd>−${money.format(discountSum)} ₸</dd>` : ''}
      ${delivery ? `<dt>Delivery</dt><dd>${money.format(delivery)} ₸</dd>` : ''}
      <dt class="total">Total</dt><dd class="total">${money.format(total)} ₸</dd>
    </dl>`;
}

function openRentDialog(car) {
  selectedCar = car;
  const today = new Date();
  rentCar.textContent = `${car.brand} ${car.model}, ${car.year} · ${money.format(car.pricePerDay)} ₸ per day`;
  rentFrom.min = isoDate(today);
  rentFrom.value = isoDate(addDays(today, 1));
  rentTo.value = isoDate(addDays(today, 4));
  rentDelivery.checked = false;
  updateRentSummary();
  rentDialog.showModal();
}

carsList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-rent]');
  if (!button) return;
  const car = cars.find((c) => c.id === button.dataset.rent);
  if (car) openRentDialog(car);
});

[rentFrom, rentTo, rentDelivery].forEach((el) => el.addEventListener('input', updateRentSummary));

// Close the dialog when clicking on the dark backdrop
rentDialog.addEventListener('click', (event) => {
  if (event.target === rentDialog) rentDialog.close();
});

/* ---------- Add car form ---------- */

const yearInput = form.elements.year;
yearInput.max = CURRENT_YEAR + 1;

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
  };
}

// Highlights the fields mentioned in the server's error message.
function markInvalidFields(message) {
  for (const name of ['brand', 'model', 'year', 'category', 'seats', 'pricePerDay']) {
    const field = form.elements[name];
    if (message.includes(name)) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  showMessage(formMessage, 'Saving…');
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
      showMessage(formMessage, data.error ?? 'Something went wrong', 'error');
      return;
    }
    markInvalidFields('');
    showMessage(formMessage, `${data.brand} ${data.model} was added to the fleet.`, 'success');
    form.reset();
    await Promise.all([loadCars(), loadStats()]);
  } catch {
    showMessage(formMessage, 'Could not reach the server.', 'error');
  } finally {
    button.disabled = false;
  }
});

/* ---------- Light / dark theme ---------- */

const themeToggle = document.getElementById('theme-toggle');

function showTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  // The label names the action: it switches to the other theme.
  themeToggle.textContent = dark ? 'Light theme' : 'Dark theme';
}

themeToggle.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('theme', next);
  showTheme();
});
showTheme();

/* ---------- Mobile menu ---------- */

const menuToggle = document.getElementById('menu-toggle');
const navLinks = document.getElementById('nav-links');
menuToggle.addEventListener('click', () => {
  const open = navLinks.classList.toggle('open');
  menuToggle.setAttribute('aria-expanded', String(open));
});
navLinks.addEventListener('click', (event) => {
  if (event.target.tagName === 'A') {
    navLinks.classList.remove('open');
    menuToggle.setAttribute('aria-expanded', 'false');
  }
});

loadCars();
loadStats();
