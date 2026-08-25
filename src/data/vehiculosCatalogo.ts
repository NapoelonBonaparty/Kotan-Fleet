/**
 * Catálogo de marcas y modelos comunes en el mercado mexicano, para que Marca/Modelo se
 * capturen con un selector en vez de texto libre (evita variantes como "Versa"/"Bersa" o
 * "Nissan"/"nisan"). No pretende ser exhaustivo — cubre las marcas más comunes en flotillas
 * mexicanas (autos, pickups y motos, ya que "Moto" es un tipoVehiculo válido). Para cualquier
 * caso no listado, tanto Marca como Modelo tienen una opción "Otra/Otro" que revela un campo de
 * texto libre — nunca bloquea el registro de un vehículo real por no estar en la lista.
 */

/** Sentinela para "la marca no está en la lista" — revela un campo de texto libre. */
export const MARCA_OTRA = "Otra marca (escribir)";
/** Sentinela para "el modelo no está en la lista" — revela un campo de texto libre. */
export const MODELO_OTRO = "Otro modelo (escribir)";

export const MODELOS_POR_MARCA: Record<string, string[]> = {
  Nissan: ["Versa", "Sentra", "Altima", "Kicks", "X-Trail", "Frontier", "NP300", "Urvan", "March", "V-Drive", "Note", "Pathfinder", "Murano"],
  Chevrolet: ["Aveo", "Onix", "Spark", "Beat", "Cavalier", "Sail", "Trax", "Tracker", "Equinox", "Blazer", "Suburban", "Tahoe", "Silverado", "Colorado", "S10"],
  Volkswagen: ["Jetta", "Vento", "Virtus", "Polo", "Gol", "Golf", "Tiguan", "T-Cross", "Taos", "Nivus", "Saveiro", "Amarok", "Crafter"],
  Toyota: ["Yaris", "Corolla", "Camry", "RAV4", "Hilux", "Tacoma", "4Runner", "Land Cruiser", "Sienna", "Avanza", "Raize", "C-HR", "Prius", "Highlander"],
  Kia: ["Rio", "Forte", "K3", "Sportage", "Seltos", "Sorento", "Soul", "Picanto", "Stonic", "Carnival"],
  Hyundai: ["Accent", "Elantra", "Tucson", "Santa Fe", "Creta", "Venue", "Grand i10", "Kona", "Palisade", "H1"],
  Honda: ["Civic", "Accord", "City", "HR-V", "CR-V", "Fit", "Pilot", "Odyssey", "BR-V", "CB190R", "CB125F", "XR150L", "Navi"],
  Ford: ["Figo", "Focus", "Explorer", "Escape", "Bronco Sport", "Bronco", "Ranger", "F-150", "Territory", "Maverick", "Edge", "Transit"],
  Mazda: ["Mazda2", "Mazda3", "CX-3", "CX-30", "CX-5", "CX-9", "CX-50", "BT-50"],
  Renault: ["Kwid", "Logan", "Sandero", "Stepway", "Duster", "Oroch", "Captur", "Koleos"],
  SEAT: ["Ibiza", "León", "Arona", "Ateca"],
  Suzuki: ["Swift", "Baleno", "Vitara", "S-Cross", "Ciaz", "Ignis", "GN125", "Gixxer"],
  Mitsubishi: ["Mirage", "Attrage", "ASX", "Outlander", "L200", "Eclipse Cross"],
  Fiat: ["Mobi", "Argo", "Cronos", "Pulse", "Strada", "500"],
  Jeep: ["Renegade", "Compass", "Cherokee", "Grand Cherokee", "Wrangler", "Gladiator"],
  RAM: ["700", "1500", "2500", "750", "ProMaster"],
  Dodge: ["Attitude", "Charger", "Durango", "Journey"],
  Chrysler: ["300", "Pacifica"],
  GMC: ["Sierra", "Yukon", "Terrain", "Acadia"],
  BMW: ["Serie 1", "Serie 2", "Serie 3", "Serie 5", "X1", "X3", "X5", "X6"],
  "Mercedes-Benz": ["Clase A", "Clase C", "Clase E", "GLA", "GLC", "GLE", "Sprinter"],
  Audi: ["A3", "A4", "Q3", "Q5", "Q7"],
  Peugeot: ["208", "2008", "3008", "5008", "Partner"],
  MG: ["MG3", "MG5", "ZS", "HS", "RX5"],
  JAC: ["JS2", "JS4", "JS6", "Sei4", "S2", "Sunray"],
  Changan: ["Alsvin", "CS15", "CS35 Plus", "CS55 Plus", "Hunter"],
  BAIC: ["X25", "X35", "X55", "Beijing X7"],
  Chirey: ["Tiggo 2", "Tiggo 3", "Tiggo 4", "Tiggo 7", "Tiggo 8", "Arrizo 5"],
  GWM: ["Haval H6", "Haval Jolion", "ORA 03", "Poer"],
  BYD: ["Song Plus", "Han", "Dolphin", "Seagull", "Yuan Plus", "Shark"],
  Volvo: ["XC40", "XC60", "XC90", "S60"],
  MINI: ["Cooper", "Countryman"],
  Subaru: ["Impreza", "Forester", "Outback", "XV"],
  Acura: ["ILX", "RDX", "MDX"],
  Lexus: ["UX", "NX", "RX"],
  Infiniti: ["Q50", "QX50", "QX60"],
  Isuzu: ["D-Max", "NPR", "ELF"],
  Buick: ["Encore", "Envision"],
  Cadillac: ["XT4", "XT5", "Escalade"],
  "Land Rover": ["Discovery", "Evoque", "Defender"],
  Porsche: ["Macan", "Cayenne"],
  Hino: ["300", "500", "700"],
  International: ["DuraStar", "WorkStar"],
  Freightliner: ["Cascadia", "M2"],
  Kenworth: ["T680", "T880"],
  Italika: ["FT125", "FT150", "DM150", "CS125", "Vitalia", "RT180"],
  Yamaha: ["FZ", "YBR125", "XTZ125", "Nmax", "MT-03"],
  Bajaj: ["Pulsar", "Dominar", "Discover"],
  Vento: ["Nitro", "Phantom"],
  Dinamo: ["Astro", "Roma", "Sport"],
  KTM: ["Duke 200", "Duke 390"],
  "Harley-Davidson": ["Iron 883", "Street Bob"],
};

/** Marcas ordenadas alfabéticamente, tomadas de las llaves del catálogo de arriba. */
export const MARCAS_VEHICULO: string[] = Object.keys(MODELOS_POR_MARCA).sort((a, b) => a.localeCompare(b, "es"));
