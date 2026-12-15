// The verifier lives only in Supabase. Do not ship an offline PIN check.
export async function unlock(value) {
  const pin = value.trim();
  if (!/^[0-9]{6}$/.test(pin)) return null;
  const encoder = new TextEncoder();
  const input = await crypto.subtle.importKey(
    "raw", encoder.encode(pin), "PBKDF2", false, ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits({
    name: "PBKDF2", hash: "SHA-256", iterations: 600000,
    salt: encoder.encode("fbf4c8bf0e7199ca8681a879d268c818")
  }, input, 256);
  return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, "0")).join("");
}
