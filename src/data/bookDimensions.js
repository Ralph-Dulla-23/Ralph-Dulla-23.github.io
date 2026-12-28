// Researched physical book dimensions (mm) for realistic bookshelf scaling.
// Pure JS (no Vite asset imports) so both Vite app and Node test suites can import it directly.

// True 1:1 isotropic physical scale (same px/mm for height & thickness) so real book spine
// photos keep their natural publisher proportions without horizontal stretching.
export const SPINE_PX_PER_MM = 0.76;
export const SPINE_HEIGHT_PX_PER_MM = SPINE_PX_PER_MM;
export const SPINE_THICKNESS_PX_PER_MM = SPINE_PX_PER_MM;
export const MIN_SPINE_WIDTH_PX = 18;
export const MAX_SPINE_WIDTH_PX = 48;
export const MIN_SPINE_HEIGHT_PX = 136;
export const MAX_SPINE_HEIGHT_PX = 192;

export const BINDING_LABELS = Object.freeze({
  hardcover: 'Hardcover',
  'trade-paperback': 'Trade Paperback',
  'b-format-paperback': 'UK B-Format Paperback',
  'mass-market': 'Mass Market Paperback',
});

export function formatBindingLabel(binding) {
  return BINDING_LABELS[binding] || 'Paperback';
}

export function normalizeDimensionKey(raw = '') {
  return String(raw)
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\([^)]*\)/g, ' ')
    .replace(/:.*$/, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeIsbn(raw = '') {
  return String(raw).replace(/[^0-9X]/gi, '').toUpperCase();
}

export const BOOK_DIMENSIONS = Object.freeze([
  {
    "id": "7990753",
    "title": "Caraval",
    "isbns": [
      "9781250095268"
    ],
    "binding": "trade-paperback",
    "heightMm": 208.3,
    "widthMm": 137.2,
    "thicknessMm": 30.5,
    "confidence": "verified-isbn",
    "editionNote": "Flatiron Books US trade paperback (2018); ~8.2 x 5.4 x 1.2 in / 208–210 x 137 x 29–33 mm across retailer listings."
  },
  {
    "id": "9242465",
    "title": "Legendary",
    "isbns": [
      "9781250095329"
    ],
    "binding": "trade-paperback",
    "heightMm": 208.3,
    "widthMm": 134.6,
    "thicknessMm": 38.1,
    "confidence": "verified-isbn",
    "editionNote": "Flatiron Books US trade paperback; 8.2 x 5.3 x 1.5 in (Target / BookDelivery: 208 x 135 x 38 mm)."
  },
  {
    "id": "8802288",
    "title": "Finale",
    "isbns": [
      "9781250157683"
    ],
    "binding": "trade-paperback",
    "heightMm": 208.3,
    "widthMm": 137.2,
    "thicknessMm": 33,
    "confidence": "verified-isbn",
    "editionNote": "Flatiron Books US trade paperback (May 2020); 8.2 x 5.4 x 1.3 in (Bookstores.com / Target / Blackwell's ~210 x 137 x 33 mm)."
  },
  {
    "id": "15155801",
    "title": "Spectacular",
    "isbns": [
      "9781250893406"
    ],
    "binding": "hardcover",
    "heightMm": 241.3,
    "widthMm": 162.6,
    "thicknessMm": 25.4,
    "confidence": "verified-isbn",
    "editionNote": "Flatiron Books US illustrated hardcover (Oct 2024); 9.5 x 6.4 x 1.0 in (Books-A-Million; Scifier: 241 x 163 x 25 mm)."
  },
  {
    "id": "15174244",
    "title": "Once Upon a Broken Heart",
    "isbns": [
      "9781399633871"
    ],
    "binding": "b-format-paperback",
    "heightMm": 196,
    "widthMm": 128,
    "thicknessMm": 32,
    "confidence": "verified-isbn",
    "editionNote": "Gollancz (Orion / Hachette UK) B-format paperback (Aug 2025); 196 x 128 x 32 mm (Blackwell's / Topping Books / PaperPlus)."
  },
  {
    "id": "15089716",
    "title": "The Ballad of Never After",
    "isbns": [
      "9781399633888"
    ],
    "binding": "b-format-paperback",
    "heightMm": 198,
    "widthMm": 128,
    "thicknessMm": 29,
    "confidence": "verified-isbn",
    "editionNote": "Gollancz (Orion / Hachette UK) B-format paperback (Aug 2025); 198 x 128 x 29 mm (Blackwell's / Booktopia)."
  },
  {
    "id": "15089644",
    "title": "A Curse for True Love",
    "isbns": [
      "9781399633895"
    ],
    "binding": "b-format-paperback",
    "heightMm": 198,
    "widthMm": 130,
    "thicknessMm": 29,
    "confidence": "verified-isbn",
    "editionNote": "Gollancz (Orion / Hachette UK) B-format paperback; 198 x 130 x 29 mm (Blackwell's, height/width orientation verified)."
  },
  {
    "id": "13268161",
    "title": "Divine Rivals",
    "isbns": [
      "9781250857439"
    ],
    "binding": "hardcover",
    "heightMm": 242.6,
    "widthMm": 165.1,
    "thicknessMm": 29.2,
    "confidence": "verified-isbn",
    "editionNote": "Wednesday Books / St. Martin's Press US Hardcover (9.55 x 6.50 x 1.15 in)"
  },
  {
    "id": "14572083",
    "title": "Ruthless Vows",
    "isbns": [
      "9781250857453"
    ],
    "binding": "hardcover",
    "heightMm": 241.3,
    "widthMm": 167.6,
    "thicknessMm": 34.3,
    "confidence": "verified-isbn",
    "editionNote": "Wednesday Books / St. Martin's Press US Hardcover (9.5 x 6.6 x 1.35 in)"
  },
  {
    "id": "12638430",
    "title": "A River Enchanted",
    "isbns": [
      "9780063055988"
    ],
    "binding": "hardcover",
    "heightMm": 235,
    "widthMm": 158.8,
    "thicknessMm": 38.1,
    "confidence": "verified-isbn",
    "editionNote": "Harper Voyager US Hardcover (9.25 x 6.25 x 1.50 in)"
  },
  {
    "id": "13533959",
    "title": "A Fire Endless",
    "isbns": [
      "9780008514709"
    ],
    "binding": "hardcover",
    "heightMm": 240,
    "widthMm": 159,
    "thicknessMm": 43,
    "confidence": "verified-isbn",
    "editionNote": "HarperVoyager UK Hardcover (240 x 159 x 43 mm)"
  },
  {
    "id": "8361789",
    "title": "The Cruel Prince",
    "isbns": [
      "9780316310277"
    ],
    "binding": "hardcover",
    "heightMm": 231.1,
    "widthMm": 160,
    "thicknessMm": 38.1,
    "confidence": "verified-isbn",
    "editionNote": "Little, Brown Books for Young Readers US Hardcover (9.1 x 6.3 x 1.5 in)"
  },
  {
    "id": "8361788",
    "title": "The Wicked King",
    "isbns": [
      "9780316310338",
      "9780316310352"
    ],
    "binding": "hardcover",
    "heightMm": 231.1,
    "widthMm": 157.5,
    "thicknessMm": 30.5,
    "confidence": "verified-standard-edition",
    "editionNote": "Input ISBN 9780316310338 is eBook; researched matching Little, Brown Books for Young Readers US Hardcover ISBN 9780316310352 (9.1 x 6.2 x 1.2 in)"
  },
  {
    "id": "9146990",
    "title": "The Queen of Nothing",
    "isbns": [
      "9780316310406",
      "9780316310420"
    ],
    "binding": "hardcover",
    "heightMm": 236.2,
    "widthMm": 157.5,
    "thicknessMm": 27.9,
    "confidence": "verified-standard-edition",
    "editionNote": "Input ISBN 9780316310406 is eBook; researched matching Little, Brown Books for Young Readers US Hardcover ISBN 9780316310420 (9.3 x 6.2 x 1.1 in)"
  },
  {
    "id": "12905843",
    "title": "Belladonna",
    "isbns": [
      "9780316158237"
    ],
    "binding": "hardcover",
    "heightMm": 214.9,
    "widthMm": 146.8,
    "thicknessMm": 33.8,
    "confidence": "verified-isbn",
    "editionNote": "Little, Brown Books for Young Readers US hardcover (ISBN 9780316158237); Books-A-Million lists 8.46 x 5.78 x 1.33 in (215 x 147 x 34 mm on TheNile)."
  },
  {
    "id": "14374844",
    "title": "Foxglove",
    "isbns": [
      "9780316565257"
    ],
    "binding": "hardcover",
    "heightMm": 218.2,
    "widthMm": 148.8,
    "thicknessMm": 39.9,
    "confidence": "verified-standard-edition",
    "editionNote": "Provided ISBN 9780316565257 is the Barnes & Noble Exclusive hardcover (retailers list approximate ranges ~8.25-8.55 x 5.5-6.6 x 1.5 in); exact 3D dimensions taken from the sibling standard Little, Brown US hardcover ISBN 9780316162500 (8.59 x 5.86 x 1.57 in on Biblio)."
  },
  {
    "id": "14680501",
    "title": "Wisteria",
    "isbns": [
      "9780316569385"
    ],
    "binding": "hardcover",
    "heightMm": 223.5,
    "widthMm": 162.6,
    "thicknessMm": 40.6,
    "confidence": "verified-isbn",
    "editionNote": "Little, Brown Books for Young Readers US hardcover (ISBN 9780316569385); Books-A-Million & Biblio list 8.8 x 6.4 x 1.6 in (22.35 x 16.26 x 4.06 cm), with some retailers listing ~8.55 x 5.95 x 1.4 in."
  },
  {
    "id": "13131596",
    "title": "Emily Wilde's Encyclopaedia of Faeries",
    "isbns": [
      "9780593500132"
    ],
    "binding": "hardcover",
    "heightMm": 213.4,
    "widthMm": 144.8,
    "thicknessMm": 27.9,
    "confidence": "verified-isbn",
    "editionNote": "Del Rey / Penguin Random House US hardcover (ISBN 9780593500132); Books-A-Million lists 8.4 x 5.7 x 1.1 in (TheNile lists 217 x 144 x 29 mm; PRH trim size 5.5 x 8.25 in)."
  },
  {
    "id": "14562407",
    "title": "Emily Wilde's Map of the Otherlands",
    "isbns": [
      "9780593500200",
      "9780593500194"
    ],
    "binding": "hardcover",
    "heightMm": 210.8,
    "widthMm": 139.7,
    "thicknessMm": 30.5,
    "confidence": "verified-standard-edition",
    "editionNote": "Provided ISBN 9780593500200 is the Del Rey EPUB eBook; researched sibling Del Rey US hardcover ISBN 9780593500194 (Books-A-Million: 8.3 x 5.5 x 1.2 in; PRH trim 5.5 x 8.25 in)."
  },
  {
    "id": "14845203",
    "title": "Emily Wilde's Compendium of Lost Tales",
    "isbns": [
      "9780356519197"
    ],
    "binding": "hardcover",
    "heightMm": 238,
    "widthMm": 162,
    "thicknessMm": 36,
    "confidence": "verified-isbn",
    "editionNote": "Orbit / Little, Brown Book Group UK Royal hardcover (ISBN 9780356519197); Portobello Bookshop & TheNile list 238 x 162 x 36 mm (Blackwell's lists 242 x 162 x 36 mm)."
  },
  {
    "id": "12431959",
    "title": "One Dark Window",
    "isbns": [
      "9780316312486"
    ],
    "binding": "trade-paperback",
    "heightMm": 209.6,
    "widthMm": 139.7,
    "thicknessMm": 28.7,
    "confidence": "verified-isbn",
    "editionNote": "Orbit (Hachette Book Group USA) trade paperback, 432 pp; listed at ~8.25 x 5.5 x 1.13 in (some retailers list up to 8.3 x 5.57 x 1.35 in)."
  },
  {
    "id": "15166099",
    "title": "Two Twisted Crowns",
    "isbns": [
      "9780356519500"
    ],
    "binding": "b-format-paperback",
    "heightMm": 198,
    "widthMm": 126,
    "thicknessMm": 30,
    "confidence": "verified-isbn",
    "editionNote": "Orbit UK (Little, Brown Book Group / Hachette UK) B-format paperback, 437 pp; Blackwell's lists 198 x 126 x 30 mm."
  },
  {
    "id": "15115321",
    "title": "Heartless Hunter",
    "isbns": [
      "9781250866905"
    ],
    "binding": "hardcover",
    "heightMm": 212.1,
    "widthMm": 142,
    "thicknessMm": 38.1,
    "confidence": "verified-isbn",
    "editionNote": "Wednesday Books (St. Martin's Publishing Group / Macmillan) US hardcover, 406 pp; listed at 8.35 x 5.59 x 1.5 in (21.2 x 14.2 x 3.8 cm)."
  },
  {
    "id": "15166152",
    "title": "Rebel Witch",
    "isbns": [
      "9781250866929"
    ],
    "binding": "hardcover",
    "heightMm": 218.4,
    "widthMm": 151.1,
    "thicknessMm": 35.6,
    "confidence": "verified-standard-edition",
    "editionNote": "Wednesday Books (St. Martin's Publishing Group / Macmillan) US hardcover matching sibling Heartless Hunter, ~458-464 pp; Macmillan distributor specs list 8.6 x 5.95 x 1.4 in (retailers also list ~8.5 x 5.3 x 1.7 in)."
  },
  {
    "id": "14813307",
    "title": "Six of Crows",
    "isbns": [
      "9781627792127"
    ],
    "binding": "hardcover",
    "heightMm": 236.2,
    "widthMm": 165.1,
    "thicknessMm": 40.6,
    "confidence": "verified-isbn",
    "editionNote": "Henry Holt and Co. (Macmillan) US hardcover, 465 pp; listed at ~9.3 x 6.5 x 1.6 in (alternate distributor listing 9.48 x 6.66 x 1.52 in)."
  },
  {
    "id": "12667428",
    "title": "Crooked Kingdom",
    "isbns": [
      "9781627792134"
    ],
    "binding": "hardcover",
    "heightMm": 236.2,
    "widthMm": 165.1,
    "thicknessMm": 48.3,
    "confidence": "verified-standard-edition",
    "editionNote": "Henry Holt and Co. (Macmillan) US hardcover matching sibling Six of Crows, 561 pp; listed at 9.3 x 6.5 x 1.9 in."
  },
  {
    "id": "15137810",
    "title": "Alchemised",
    "isbns": [
      "9780593972700"
    ],
    "binding": "hardcover",
    "heightMm": 238.8,
    "widthMm": 165.1,
    "thicknessMm": 55.9,
    "confidence": "verified-isbn",
    "editionNote": "Del Rey / Penguin Random House US Hardcover (ISBN 9780593972700, 1030 pp; 9.4 x 6.5 x 2.2 in)"
  },
  {
    "id": "the-sword-of-kaigen",
    "title": "The Sword of Kaigen",
    "isbns": [
      "9781720193869"
    ],
    "binding": "trade-paperback",
    "heightMm": 203.2,
    "widthMm": 133.4,
    "thicknessMm": 41.4,
    "confidence": "verified-standard-edition",
    "editionNote": "Input ISBN was NONE; researched primary standard self-published trade paperback (ISBN 9781720193869, ~651 pp; 8.0 x 5.25 x 1.63 in)"
  },
  {
    "id": "15234911",
    "title": "The Sun and the Starmaker",
    "isbns": [
      "9781464261367"
    ],
    "binding": "trade-paperback",
    "heightMm": 208,
    "widthMm": 139,
    "thicknessMm": 30,
    "confidence": "verified-isbn",
    "editionNote": "Sourcebooks Fire Paperback edition (ISBN 9781464261367, 400 pp; 208 x 139 x 30 mm)"
  },
  {
    "id": "10641293",
    "title": "So This Is Love",
    "isbns": [
      "9781094194271",
      "9781368013826"
    ],
    "binding": "hardcover",
    "heightMm": 210.8,
    "widthMm": 139.7,
    "thicknessMm": 38.1,
    "confidence": "verified-standard-edition",
    "editionNote": "Provided ISBN 9781094194271 is an Audio CD (Blackstone/Disney); researched standard Disney Press Hardcover (ISBN 9781368013826, ~416 pp; 8.3 x 5.5 x 1.5 in)"
  },
  {
    "id": "12954164",
    "title": "If You Could See the Sun",
    "isbns": [
      "9781335915849"
    ],
    "binding": "hardcover",
    "heightMm": 214.4,
    "widthMm": 147.8,
    "thicknessMm": 28.2,
    "confidence": "verified-isbn",
    "editionNote": "Inkyard Press / HarperCollins Hardcover (ISBN 9781335915849, 346 pp; 8.44 x 5.82 x 1.11 in)"
  },
  {
    "id": "14391695",
    "title": "Better Than the Movies",
    "isbns": [
      "9781534467620"
    ],
    "binding": "hardcover",
    "heightMm": 209.6,
    "widthMm": 139.7,
    "thicknessMm": 33,
    "confidence": "verified-isbn",
    "editionNote": "Simon & Schuster Books for Young Readers US hardcover (8.25 x 5.5 x 1.3 in; 21.0 x 14.7 x 3.3 cm listed on Biblio/Strand Books)."
  },
  {
    "id": "15150672",
    "title": "Nothing Like the Movies",
    "isbns": [
      "9781665947138"
    ],
    "binding": "hardcover",
    "heightMm": 209.6,
    "widthMm": 139.7,
    "thicknessMm": 38.1,
    "confidence": "verified-isbn",
    "editionNote": "Simon & Schuster Books for Young Readers US hardcover (8.25 x 5.5 in trim per Target/Simon & Schuster; 1.5 in spine per Books-A-Million for 442-448 pp)."
  },
  {
    "id": "15139935",
    "title": "Fake Skating",
    "isbns": [
      "9781398537866"
    ],
    "binding": "b-format-paperback",
    "heightMm": 198,
    "widthMm": 130,
    "thicknessMm": 26,
    "confidence": "verified-isbn",
    "editionNote": "Simon & Schuster Children's UK B-format paperback (198 x 130 x 26 mm per Booktopia/BookHero/BookExpedition; Blackwell's lists 32 mm spine)."
  },
  {
    "id": "13773782",
    "title": "Betting on You",
    "isbns": [
      "9781665921237"
    ],
    "binding": "hardcover",
    "heightMm": 209.6,
    "widthMm": 139.7,
    "thicknessMm": 38.1,
    "confidence": "verified-isbn",
    "editionNote": "Simon & Schuster Books for Young Readers US hardcover (8.25 x 5.5 x 1.5 in per Bookstores.com/BulkBookstore/Lazada)."
  },
  {
    "id": "8074552",
    "title": "Love & Gelato",
    "isbns": [
      "9781529516968"
    ],
    "binding": "b-format-paperback",
    "heightMm": 198,
    "widthMm": 129,
    "thicknessMm": 19,
    "confidence": "verified-isbn",
    "editionNote": "Walker Books UK B-format paperback (19.8 x 12.9 x 1.9 cm per BookXcess/BookmartME)."
  },
  {
    "id": "9227891",
    "title": "Love & Luck",
    "isbns": [
      "9781534401013"
    ],
    "binding": "trade-paperback",
    "heightMm": 208.3,
    "widthMm": 139.7,
    "thicknessMm": 25.4,
    "confidence": "verified-standard-edition",
    "editionNote": "Input ISBN was NONE; researched Simon Pulse / Simon & Schuster US trade paperback ISBN 9781534401013 (8.2 x 5.5 x 1.0 in per Target/BookXcess/The Nile; Walker Books UK did not publish a matching edition)."
  },
  {
    "id": "13220855",
    "title": "Practice Makes Perfect",
    "isbns": [
      "9780593500804"
    ],
    "binding": "trade-paperback",
    "heightMm": 201.2,
    "widthMm": 130,
    "thicknessMm": 18.5,
    "confidence": "verified-isbn",
    "editionNote": "Dell / Penguin Random House US trade paperback (ISBN 9780593500804); Target/retail specs 7.92 x 5.12 x 0.73 in (PRH trim 5-3/16 x 8 in)."
  },
  {
    "id": "14840894",
    "title": "Beg, Borrow, or Steal",
    "isbns": [
      "9780593723692"
    ],
    "binding": "trade-paperback",
    "heightMm": 203.7,
    "widthMm": 135.1,
    "thicknessMm": 21.1,
    "confidence": "verified-isbn",
    "editionNote": "Dell / Penguin Random House US trade paperback (ISBN 9780593723692); Biblio/retail specs 8.02 x 5.32 x 0.83 in (PRH trim 5-3/16 x 8 in)."
  },
  {
    "id": "12366237",
    "title": "In Your Dreams",
    "isbns": [
      "9780593723722",
      "9780593723715"
    ],
    "binding": "trade-paperback",
    "heightMm": 203.2,
    "widthMm": 131.8,
    "thicknessMm": 19.8,
    "confidence": "verified-standard-edition",
    "editionNote": "Provided ISBN 9780593723722 is an eBook edition; researched standard physical Dell / Penguin Random House US trade paperback ISBN 9780593723715 (Target specs 8.0 x 5.19 x 0.78 in; PRH trim 5-3/16 x 8 in)."
  },
  {
    "id": "10601402",
    "title": "The Love Hypothesis",
    "isbns": [
      "9780593336823"
    ],
    "binding": "trade-paperback",
    "heightMm": 209,
    "widthMm": 141,
    "thicknessMm": 26.9,
    "confidence": "verified-isbn",
    "editionNote": "Berkley / Penguin Random House US trade paperback (ISBN 9780593336823); retail specs 8.23 x 5.55 x 1.06 in (PRH trim 5-1/2 x 8-1/4 in)."
  },
  {
    "id": "13264824",
    "title": "Love, Theoretically",
    "isbns": [
      "9781408725795"
    ],
    "binding": "b-format-paperback",
    "heightMm": 198,
    "widthMm": 127,
    "thicknessMm": 25,
    "confidence": "verified-isbn",
    "editionNote": "Sphere / Little, Brown Book Group UK B-format paperback (ISBN 9781408725795); Blackwell's specs 198 x 127 x 25 mm."
  },
  {
    "id": "13186198",
    "title": "Yours Truly",
    "isbns": [
      "9781538704394"
    ],
    "binding": "trade-paperback",
    "heightMm": 204,
    "widthMm": 134.6,
    "thicknessMm": 27.4,
    "confidence": "verified-isbn",
    "editionNote": "Forever (Grand Central Publishing / Hachette) US trade paperback, ISBN 9781538704394; listed at 8.03 x 5.3 x 1.08 in (204.0 x 134.6 x 27.4 mm)."
  },
  {
    "id": "9335238",
    "title": "You Deserve Each Other",
    "isbns": [
      "9780593085424"
    ],
    "binding": "trade-paperback",
    "heightMm": 207,
    "widthMm": 139,
    "thicknessMm": 24,
    "confidence": "verified-standard-edition",
    "editionNote": "G.P. Putnam's Sons (Penguin Random House) primary US trade paperback edition, ISBN 9780593085424; listed at 20.7 x 13.9 x 2.4 cm (approx. 8.1 x 5.4 x 1.0 in)."
  },
  {
    "id": "15098632",
    "title": "The Seven Year Slip",
    "isbns": [
      "9780593336502"
    ],
    "binding": "trade-paperback",
    "heightMm": 208,
    "widthMm": 137.9,
    "thicknessMm": 25.9,
    "confidence": "verified-isbn",
    "editionNote": "Berkley (Penguin Random House) US trade paperback, ISBN 9780593336502; listed at 8.19 x 5.43 x 1.02 in (208.0 x 137.9 x 25.9 mm)."
  },
  {
    "id": "15100497",
    "title": "Love and Other Words",
    "isbns": [
      "9781501190537"
    ],
    "binding": "hardcover",
    "heightMm": 235,
    "widthMm": 157,
    "thicknessMm": 37,
    "confidence": "verified-isbn",
    "editionNote": "Gallery Books (Simon & Schuster) Hardcover / Library Edition, ISBN 9781501190537 (432 pp.); listed at 235 x 157 x 37 mm (9.25 x 6.18 x 1.46 in)."
  },
  {
    "id": "14625690",
    "title": "Funny Story",
    "isbns": [
      "9780593441282"
    ],
    "binding": "hardcover",
    "heightMm": 233.7,
    "widthMm": 157.5,
    "thicknessMm": 33,
    "confidence": "verified-standard-edition",
    "editionNote": "Berkley (Penguin Random House) primary US hardcover edition, ISBN 9780593441282; listed at 9.2 x 6.2 x 1.3 in (233.7 x 157.5 x 33.0 mm)."
  },
  {
    "id": "8841085",
    "title": "Holding Up the Universe",
    "isbns": [
      "9781432851323",
      "9780385755924"
    ],
    "binding": "hardcover",
    "heightMm": 213.4,
    "widthMm": 142.2,
    "thicknessMm": 38.1,
    "confidence": "verified-standard-edition",
    "editionNote": "Input ISBN 9781432851323 is a Thorndike Press large-print library edition; researched standard primary US hardcover edition (Knopf Books for Young Readers, 2016, 400 pp, 8.4 x 5.6 x 1.5 in)."
  },
  {
    "id": "15107508",
    "title": "Picking Daisies on Sundays",
    "isbns": [
      "9781538779255"
    ],
    "binding": "trade-paperback",
    "heightMm": 200.7,
    "widthMm": 132.1,
    "thicknessMm": 25.4,
    "confidence": "verified-standard-edition",
    "editionNote": "Standard US trade paperback edition published by Forever / Hachette Book Group (Feb 2026, 336 pp, 7.9 x 5.2 x 1.0 in; replaces earlier 2023 indie KDP paperback ISBN 9798396490833)."
  },
  {
    "id": "don't-be-in-love",
    "title": "Don't Be In Love",
    "isbns": [
      "9798335570060"
    ],
    "binding": "trade-paperback",
    "heightMm": 215.9,
    "widthMm": 139.7,
    "thicknessMm": 21.8,
    "confidence": "verified-standard-edition",
    "editionNote": "Currently published standard indie KDP trade paperback edition (351-352 pp, 8.5 x 5.5 x 0.86 in); Forever trade paperback ISBN 9781538789636 is scheduled for Feb 2027."
  },
  {
    "id": "10326208",
    "title": "Luna and the Lie",
    "isbns": [
      "9780990429289"
    ],
    "binding": "trade-paperback",
    "heightMm": 203.2,
    "widthMm": 127,
    "thicknessMm": 39.9,
    "confidence": "verified-standard-edition",
    "editionNote": "Standard US indie trade paperback edition (ZapataInk, Jan 2019, 626 pp, 8.00 x 5.00 x 1.57 in; UK Headline Eternal B-format paperback ISBN 9781035432677 is 198 x 129 x 39 mm)."
  }
]);

const DIMENSIONS_BY_ID = new Map();
const DIMENSIONS_BY_ISBN = new Map();
const DIMENSIONS_BY_TITLE = new Map();

for (const entry of BOOK_DIMENSIONS) {
  if (entry.id) DIMENSIONS_BY_ID.set(String(entry.id).trim().toLowerCase(), entry);
  for (const isbn of entry.isbns || []) {
    const clean = normalizeIsbn(isbn);
    if (clean) DIMENSIONS_BY_ISBN.set(clean, entry);
  }
  const titleKey = normalizeDimensionKey(entry.title);
  if (titleKey) DIMENSIONS_BY_TITLE.set(titleKey, entry);
}

/**
 * Deterministic physical fallback for newly added books not in the researched catalog.
 * Uses real publisher trim standards (208mm US trade paperback / 235mm epic hardcover)
 * and linear paper-bulk thickness (~0.058 mm/page + cover boards) rather than random hashes.
 */
export function estimateBookDimensions(book = {}) {
  const pages = Math.max(0, Number(book?.pages) || 0);
  const genres = Array.isArray(book?.genres) ? book.genres.map((g) => String(g).toLowerCase()) : [];
  const isEpicOrLong = pages >= 550 || genres.some((g) => g.includes('epic fantasy') || g.includes('high fantasy'));

  const binding = isEpicOrLong ? 'hardcover' : 'trade-paperback';
  const heightMm = isEpicOrLong ? 235 : 208;
  const widthMm = isEpicOrLong ? 158 : 138;
  const rawThickness = pages > 0 ? 5 + pages * 0.058 : 28;
  const thicknessMm = Math.round(Math.max(14, Math.min(64, rawThickness)) * 10) / 10;

  return {
    binding,
    heightMm,
    widthMm,
    thicknessMm,
    isEstimated: true,
    confidence: 'estimated',
    editionNote: pages > 0 ? `Estimated from ${pages} pages` : 'Standard trade paperback estimate',
  };
}

/**
 * Resolves physical book dimensions (mm) in priority order:
 * 1. Explicit per-book override (book.dimensions)
 * 2. Researched catalog match by id, ISBN, or normalized title
 * 3. Deterministic physical estimate from page count & format
 */
export function resolveBookDimensions(book) {
  if (!book || typeof book !== 'object') {
    return estimateBookDimensions({});
  }

  const custom = book.dimensions;
  if (
    custom &&
    typeof custom === 'object' &&
    Number(custom.heightMm) > 0 &&
    Number(custom.thicknessMm) > 0
  ) {
    return {
      binding: custom.binding || 'trade-paperback',
      heightMm: Number(custom.heightMm),
      widthMm: Number(custom.widthMm) || Math.round(Number(custom.heightMm) * 0.66),
      thicknessMm: Number(custom.thicknessMm),
      isEstimated: false,
      confidence: 'custom',
      editionNote: custom.editionNote || 'Custom physical dimensions',
    };
  }

  const idKey = String(book.id || '').trim().toLowerCase();
  const isbnKey = normalizeIsbn(book.isbn || '');
  const titleKey = normalizeDimensionKey(book.title || '');

  const match =
    (idKey && DIMENSIONS_BY_ID.get(idKey)) ||
    (isbnKey && DIMENSIONS_BY_ISBN.get(isbnKey)) ||
    (titleKey && DIMENSIONS_BY_TITLE.get(titleKey)) ||
    null;

  if (match) {
    return {
      binding: match.binding,
      heightMm: match.heightMm,
      widthMm: match.widthMm,
      thicknessMm: match.thicknessMm,
      isEstimated: false,
      confidence: match.confidence,
      editionNote: match.editionNote,
    };
  }

  return estimateBookDimensions(book);
}

export function dimensionsToSpinePixels(dimensions) {
  const heightMm = Number(dimensions?.heightMm) || 208;
  const thicknessMm = Number(dimensions?.thicknessMm) || 28;
  const height = Math.max(
    MIN_SPINE_HEIGHT_PX,
    Math.min(MAX_SPINE_HEIGHT_PX, Math.round(heightMm * SPINE_HEIGHT_PX_PER_MM)),
  );
  const width = Math.max(
    MIN_SPINE_WIDTH_PX,
    Math.min(MAX_SPINE_WIDTH_PX, Math.round(thicknessMm * SPINE_THICKNESS_PX_PER_MM)),
  );
  return { width, height };
}
