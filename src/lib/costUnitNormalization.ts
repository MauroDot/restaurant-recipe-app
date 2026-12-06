/** Convert only documented same-dimension units. "oz" is weight, not "fl oz". */
const units = new Map<string, [dimension: string, factor: number]>();
function register(dimension: string, factor: number, aliases: string) {
  for (const alias of aliases.split("|")) units.set(alias, [dimension, factor]);
}
register("mass", 1, "g|gram|grams");
register("mass", 1000, "kg|kilogram|kilograms");
register("mass", 28.349523125, "oz|ounce|ounces");
register("mass", 453.59237, "lb|lbs|pound|pounds");
register("volume", 1, "ml|milliliter|milliliters");
register("volume", 1000, "l|liter|liters");
register("volume", 4.92892159375, "tsp|teaspoon|teaspoons");
register("volume", 14.78676478125, "tbsp|tablespoon|tablespoons");
register("volume", 29.5735295625, "fl oz|fluid ounce|fluid ounces");
register("volume", 236.5882365, "cup|cups");
register("volume", 473.176473, "pt|pint|pints");
register("volume", 946.352946, "qt|quart|quarts");
register("volume", 3785.411784, "gal|gallon|gallons");
register("count", 1, "each|ea");
register("count", 12, "dozen|dozens");

export function quantityInCatalogUnit(quantity: number, from: string, to: string): number | null {
  if (!Number.isFinite(quantity) || quantity <= 0 || typeof from !== "string" || typeof to !== "string") return null;
  const normalize = (unit: string) => unit.trim().toLowerCase().replace(/\./g, "").replace(/\s+/g, " ");
  const a = normalize(from);
  const b = normalize(to);
  if (!a || !b) return null;
  if (a === b) return quantity;
  const source = units.get(a);
  const target = units.get(b);
  if (!source || !target || source[0] !== target[0]) return null;
  const converted = quantity * (source[1] / target[1]);
  return Number.isFinite(converted) && converted > 0 ? converted : null;
}
