export const NOT_AVAILABLE = "Not available";

export function isUnavailable(value?: string): boolean {
  return /^(?:n\s*\/?\s*a\.?|n\.\s*a\.?|not\s+(?:available|applicable))$/i.test(value?.trim() ?? "");
}

export function normalizeUnavailable(value: string): string {
  return isUnavailable(value) ? NOT_AVAILABLE : value;
}
