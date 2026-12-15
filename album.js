import { url, publishableKey } from "./config.js";
import { invitationToken } from "./invitation.js";

export const demo = (!url && !publishableKey) || location.hash === "#demo";
const fragment = invitationToken(location.hash);
const memoryKey = "yims-family:access";
export const invite = fragment || sessionStorage.getItem("family-invite") || localStorage.getItem(memoryKey);
export function enterAlbum(token, remember) {
  sessionStorage.setItem("family-invite", token);
  if (remember) sessionStorage.setItem("remember-family", "yes");
  else sessionStorage.removeItem("remember-family");
  location.reload();
}
export async function lockAlbum() {
  localStorage.removeItem(memoryKey);
  sessionStorage.removeItem("remember-family");
  sessionStorage.removeItem("family-invite");
  try { await client?.auth.signOut({scope: "local"}); }
  finally { location.reload(); }
}
window.addEventListener("storage", event => {
  if (event.key === memoryKey && !event.newValue && !demo && invite) lockAlbum();
});
if (fragment) {
  history.replaceState(null, "", location.pathname);
  sessionStorage.setItem("family-invite", fragment);
}
let db, bucket, client;
const unwrap = ({ data, error }) => {
  if (error) throw error;
  return data;
};

async function openLocal() {
  const { samples } = await import("./sample.js");
  const open = indexedDB.open("im-sample", 1);
  open.onupgradeneeded = () =>
    open.result.createObjectStore("photos", { keyPath: "id" });
  db = await new Promise((resolve, reject) => {
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  const items = await new Promise((resolve, reject) => {
    const all = db.transaction("photos").objectStore("photos").getAll();
    all.onsuccess = () => resolve(all.result);
    all.onerror = () => reject(all.error);
  });
  return [
    ...items.map((p) => ({ ...p, src: URL.createObjectURL(p.preview) })),
    ...samples,
  ];
}

export async function openAlbum() {
  if (demo) return openLocal();
  if (!invite || !/^[a-f0-9]{64}$/.test(invite)) return null;
  const { createClient } = await import("./supabase.js");
  db = client ??= createClient(url, publishableKey, {
    auth: { detectSessionInUrl: false, storage: sessionStorage },
  });
  if (!unwrap(await db.auth.getSession()).session)
    unwrap(await db.auth.signInAnonymously());
  if (!unwrap(await db.rpc("join_family", { invitation: invite }))) {
    if (localStorage.getItem(memoryKey) === invite) localStorage.removeItem(memoryKey);
    sessionStorage.removeItem("family-invite");
    sessionStorage.removeItem("remember-family");
    return null;
  }
  sessionStorage.setItem("family-invite", invite);
  if (fragment || sessionStorage.getItem("remember-family") === "yes") {
    localStorage.setItem(memoryKey, invite);
    sessionStorage.removeItem("remember-family");
  }
  bucket = db.storage.from("family-photos");
  const items = [];
  for (let offset = 0; ; offset += 500) {
    const batch = unwrap(
      await db
        .from("family_photos")
        .select("*")
        .order("created_at", { ascending: false })
        .order("id")
        .range(offset, offset + 499),
    );
    items.push(...batch);
    if (batch.length < 500) break;
  }
  return items;
}

export async function getFile(photo, original = false) {
  if (demo) {
    if (original && photo.original) return photo.original;
    return (await fetch(photo.src)).blob();
  }
  const path =
    photo.id + (original ? "/original." + photo.ext : "/preview.jpg");
  return unwrap(await bucket.download(path));
}

export async function getComments(photoId) {
  if (demo) return JSON.parse(localStorage.getItem("demo-comments") || "{}")[photoId] || [];
  return unwrap(await db.from("family_comments").select("author, body, created_at").eq("photo_id", photoId).order("created_at").order("id"));
}

export async function saveComment(photoId, author, body) {
  if (demo) {
    const comments = JSON.parse(localStorage.getItem("demo-comments") || "{}");
    (comments[photoId] ??= []).push({ author, body, created_at: new Date().toISOString() });
    localStorage.setItem("demo-comments", JSON.stringify(comments));
    return;
  }
  unwrap(await db.from("family_comments").insert({ photo_id: photoId, author, body }));
}

export async function savePhoto(meta, file, preview) {
  const photo = {
    ...meta,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
  };
  if (demo) {
    await new Promise((resolve, reject) => {
      const tx = db.transaction("photos", "readwrite");
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      tx.objectStore("photos").add({ ...photo, original: file, preview });
    });
    return;
  }
  unwrap(await bucket.upload(photo.id + "/original." + photo.ext, file));
  unwrap(await bucket.upload(photo.id + "/preview.jpg", preview));
  unwrap(await db.from("family_photos").insert(photo));
}
