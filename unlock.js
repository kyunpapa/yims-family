// Only an authenticated ciphertext is shipped to the public site.
const sealed = "V2IJp6JnmhP4vbKH9TfRlhxwepEBdOt0KLs8P0RkKErjVMoUdulDpBpBHBTmLqMAg0eZYyXrVYSvMasIBxCU799G2yFpThJxTVB2TNn9HnAUd4kVbu5ExP7VM4vXFBIn8kZnQCCKJWd+dvSh";
export async function unlock(password) {
  const data = Uint8Array.from(atob(sealed), c => c.charCodeAt(0));
  const normalized = password.trim().toLowerCase().replace(/[\s-]/g, "");
  if (!/^[a-z2-9]{16}$/.test(normalized)) return null;
  const input = await crypto.subtle.importKey("raw",
    new TextEncoder().encode(normalized), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({
    name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: data.slice(0,16)
  }, input, {name: "AES-GCM", length: 256}, false, ["decrypt"]);
  try {
    const plain = await crypto.subtle.decrypt(
      {name: "AES-GCM", iv: data.slice(16,28)}, key, data.slice(28));
    return new TextDecoder().decode(plain);
  } catch { return null; }
}
