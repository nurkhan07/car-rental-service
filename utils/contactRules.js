// Rules for the renter's name and phone. Each check returns { error } or { value } (the cleaned value).

// Letters of any alphabet (Kazakh, Russian, Latin...), plus space, hyphen, apostrophe and dot between them.
const NAME_CHARS = /^[\p{L}][\p{L}\s.'’-]*$/u;

export function checkName(raw) {
  if (typeof raw !== 'string') return { error: 'customerName is required' };
  const name = raw.trim().replace(/\s+/g, ' ');
  if (name === '') return { error: 'customerName is required' };
  if (name.length > 60) return { error: 'customerName must be at most 60 characters' };
  if (!NAME_CHARS.test(name)) {
    return { error: 'customerName must start with a letter and contain only letters, spaces, hyphens, apostrophes or dots' };
  }
  const letters = (name.match(/\p{L}/gu) ?? []).length;
  if (letters < 2) return { error: 'customerName must contain at least 2 letters' };
  if (/[\s.'’-]{2,}/u.test(name.replace(/\. /g, '.'))) {
    return { error: 'customerName cannot have several signs in a row' };
  }
  return { value: name };
}

// Codes that exist in Kazakhstan after +7: mobile operators and city lines (Astana is 7172).
const KZ_CODE = /^7(0[0-8]|1\d|2\d|47|5[01]|6[0-4]|7[1-8])/;

// The digits must not be a "fake" number: all the same, or a straight run like 1234567.
function looksFake(local) {
  const subscriber = local.slice(3); // the 7 digits after the operator code
  if (/^(\d)\1+$/.test(local) || /^(\d)\1+$/.test(subscriber)) return true;
  const runs = ['0123456789', '9876543210'];
  return runs.some((r) => r.includes(subscriber));
}

export function checkPhone(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return { error: 'phone is required' };
  const phone = raw.trim();
  // Only digits, spaces, dashes, one leading +, and at most one pair of brackets around the code.
  if (!/^\+?[\d\s()-]+$/.test(phone)) return { error: 'phone can contain only digits, spaces, dashes, brackets and a leading +' };
  const open = (phone.match(/\(/g) ?? []).length;
  const close = (phone.match(/\)/g) ?? []).length;
  if (open > 1 || open !== close || (open === 1 && !/\(\d{3,4}\)/.test(phone))) {
    return { error: 'phone brackets must hold the code, for example +7 (701) 482-19-36' };
  }

  let digits = phone.replace(/\D/g, '');
  if (phone.startsWith('+')) {
    if (!digits.startsWith('7')) return { error: 'phone must be a Kazakhstan number starting with +7' };
  } else if (digits.startsWith('8') && digits.length === 11) {
    digits = '7' + digits.slice(1); // 8 701 ... is the same as +7 701 ...
  }
  if (digits.length !== 11 || !digits.startsWith('7')) {
    return { error: 'phone must have 11 digits: +7 and 10 more, for example +7 (701) 482-19-36' };
  }
  const local = digits.slice(1);
  if (!KZ_CODE.test(local)) return { error: `phone code ${local.slice(0, 3)} does not exist in Kazakhstan` };
  if (looksFake(local)) return { error: 'phone looks made up; please enter your real number' };

  // One format in the data file: mobile +7 (701) 482-19-36, city line +7 (7172) 55-12-34
  // City codes like 7172 (Astana) or 7212 (Karaganda) have 4 digits; Almaty 727 and mobile codes have 3
  const value = /^(71|72[1-6])/.test(local)
    ? `+7 (${local.slice(0, 4)}) ${local.slice(4, 6)}-${local.slice(6, 8)}-${local.slice(8)}`
    : `+7 (${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6, 8)}-${local.slice(8)}`;
  return { value };
}
