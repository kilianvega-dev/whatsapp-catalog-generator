// Pure helpers: no file system or browser access, so they can be unit tested.

export const escapeHtml = s =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// api.whatsapp.com/send works on desktop, Android and iOS PDF viewers;
// wa.me and whatsapp:// links failed in some of them during real-client testing.
export function whatsappLink(phone, text) {
  if (!/^\d{8,15}$/.test(phone)) throw new Error(`Invalid WhatsApp number "${phone}": use digits only, with country code`);
  return `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(text)}`;
}

export const fill = (template, product) => template.replace(/\{(\w+)\}/g, (m, key) => product[key] ?? m);

export const slug = s =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Returns a list of human-readable problems; an empty list means the config is usable. */
export function validateConfig(cfg, photoExists = () => true) {
  const errors = [];
  for (const key of ["brand", "whatsapp", "whatsappDisplay", "message", "cover", "sections"])
    if (cfg[key] == null) errors.push(`Missing "${key}"`);
  if (errors.length) return errors;
  if (!/^\d{8,15}$/.test(cfg.whatsapp)) errors.push(`"whatsapp" must be digits only with country code, got "${cfg.whatsapp}"`);
  if (!Array.isArray(cfg.sections) || !cfg.sections.length) errors.push(`"sections" must be a non-empty array`);
  const codes = new Set();
  const checkPhoto = (id, where) => { if (!photoExists(id)) errors.push(`${where}: photo "${id}" not found`); };
  checkPhoto(cfg.cover, "cover");
  for (const [i, sec] of (cfg.sections || []).entries()) {
    if (!sec.name) errors.push(`sections[${i}]: missing "name"`);
    if (sec.cover) checkPhoto(sec.cover, `section "${sec.name}"`);
    for (const p of sec.products || []) {
      if (!p.code || !p.name) errors.push(`section "${sec.name}": every product needs "code" and "name"`);
      if (codes.has(p.code)) errors.push(`duplicate product code "${p.code}"`);
      codes.add(p.code);
      if (!p.photos?.length) errors.push(`product "${p.code}": no photos`);
      for (const id of p.photos || []) checkPhoto(id, `product "${p.code}"`);
    }
  }
  return errors;
}

/**
 * Assigns page numbers. Layout: cover, table of contents, then for each section
 * an optional divider page followed by one page per product, and a back cover.
 * Products with fewer than `minPhotos` photos are skipped (a client rule: no lonely photos).
 */
export function planPages(cfg) {
  const minPhotos = cfg.minPhotos ?? 1;
  let page = 3;
  const sections = [];
  for (const sec of cfg.sections) {
    const products = sec.products.filter(p => p.photos.length >= minPhotos);
    if (!products.length) continue;
    const divider = sec.cover ? page++ : null;
    sections.push({ ...sec, id: slug(sec.name), divider, products: products.map(p => ({ ...p, page: page++ })) });
  }
  return { sections, backCover: page, total: page };
}

// Default visible texts (Spanish) for catalogs made from the web form.
export const DEFAULT_TEXTS = {
  catalog: "Catálogo",
  toc: "Tabla de <br>contenido",
  page: "Pág",
  contact: "Contactar un asesor",
  tip: "Toca el globito verde en cualquier foto y escríbenos por WhatsApp",
  noticeTitle: "¿Tienes alguna duda?",
  notice: "Toca el globito verde que aparece en cada foto y te llevará directo a nuestro WhatsApp con un mensaje sobre ese producto.",
  cta: "Consulta medidas, colores y precio por WhatsApp",
  photoTitle: "Escribir por WhatsApp sobre {name}",
  mainPhoto: "foto principal",
  photo: "foto",
  generalMessage: "Hola, vi el catálogo de {brand} y quisiera más información.",
  closing: "¿Te gustó algún producto?<br>Escríbenos y te asesoramos.",
};

/** "+57 300 123 4567" -> { whatsapp: "573001234567", whatsappDisplay: "+57 300 123 4567" } */
export function normalizePhone(raw) {
  let d = String(raw || "").replace(/\D/g, "");
  // shortcut: a bare 10-digit number is assumed Colombian; other countries must type their code
  if (d.length === 10) d = "57" + d;
  const local = d.slice(-10);
  const display = `+${d.slice(0, -10)} ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  return { whatsapp: d, whatsappDisplay: d.length > 10 ? display : `+${d}` };
}

/**
 * Turns the web form's state into a catalog config.
 * form: { brand, subtitle, phone, theme, instagram, location, sections: [{ name, products: [{ name, description, photos: [id] }] }] }
 * Product codes are the section initial plus a running number (S01, S02, C03...), so they are always unique.
 */
export function formToConfig(form) {
  let n = 0;
  const sections = (form.sections || [])
    .map(s => ({
      name: (s.name || "").trim() || "Productos",
      products: (s.products || []).filter(p => (p.name || "").trim() && p.photos?.length).map(p => ({
        code: (slug(s.name || "P")[0] || "p").toUpperCase() + String(++n).padStart(2, "0"),
        name: p.name.trim(),
        ...((p.description || "").trim() && { description: p.description.trim() }),
        photos: p.photos,
      })),
    }))
    .filter(s => s.products.length);
  // A divider page per section only makes sense when there is more than one section.
  if (sections.length > 1) for (const s of sections) s.cover = s.products[0].photos[0];
  const ig = (form.instagram || "").trim().replace(/^@/, "");
  const socials = [
    ...(ig ? [{ type: "instagram", label: "Instagram", text: "@" + ig, url: `https://instagram.com/${ig}` }] : []),
    ...((form.location || "").trim() ? [{ type: "location", text: "Ver ubicación", url: form.location.trim() }] : []),
  ];
  return {
    brand: (form.brand || "").trim(),
    subtitle: (form.subtitle || "").trim(),
    lang: "es",
    theme: form.theme || "graphite",
    ...normalizePhone(form.phone),
    message: "Hola, vi el producto {name} ({code}) en el catálogo y quisiera más información.",
    minPhotos: 1,
    cover: sections[0]?.products[0].photos[0],
    socials,
    sections,
    texts: DEFAULT_TEXTS,
  };
}
