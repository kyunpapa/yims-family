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
export let admin = false;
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
  const session = unwrap(await db.auth.getSession()).session;
  if (!session) unwrap(await db.auth.signInAnonymously());
  const joined = unwrap(await db.rpc("join_family", { invitation: invite }));
  if (!joined && session && !session.user.is_anonymous) {
    // 관리자 세션으로 입장이 안 되면 관리자 모드만 끄고 다시 엽니다.
    await db.auth.signOut({ scope: "local" });
    return openAlbum();
  }
  if (!joined) {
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
  admin = !!session && !session.user.is_anonymous && (await checkAdmin());
  if (admin) cleanupDeletions().catch(() => {});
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
  return unwrap(await db.from("family_comments").select("id, author, body, created_at").eq("photo_id", photoId).order("created_at").order("id"));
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

async function checkAdmin() {
  const { data, error } = await db.rpc("family_is_admin");
  return !error && data === true;
}

// 관리자: 이메일 계정으로 로그인합니다. 관리자로 지정된 계정이 아니면 다시 로그아웃합니다.
export async function adminLogin(email, password) {
  if (demo) throw Error("미리보기에서는 관리자 로그인을 쓸 수 없어요.");
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error)
    throw Error(
      /confirm/i.test(error.message)
        ? "이메일 인증이 아직 안 된 계정이에요."
        : "이메일 또는 비밀번호가 맞지 않아요.",
    );
  // 관리자도 가족 구성원이어야 하므로 같은 가족 비밀번호로 먼저 입장합니다.
  const joined = await db.rpc("join_family", { invitation: invite });
  if (joined.error || !joined.data || !(await checkAdmin())) {
    await db.auth.signOut({ scope: "local" });
    throw Error("관리자로 지정된 계정이 아니에요.");
  }
  location.reload();
}

export async function adminLogout() {
  try { await db.auth.signOut({ scope: "local" }); }
  finally { location.reload(); }
}

const editable = ["title", "category", "taken", "place", "people"];
export async function updatePhoto(id, fields) {
  const changes = Object.fromEntries(editable.filter((k) => k in fields).map((k) => [k, fields[k]]));
  const rows = unwrap(await db.from("family_photos").update(changes).eq("id", id).select());
  if (!rows.length) throw Error("수정 권한이 없어요.");
  return rows[0];
}

// DB 함수가 사진과 댓글을 지우고 삭제 목록에 남깁니다. 파일은 그 목록을 보고 정리합니다.
export async function deletePhoto(photo) {
  unwrap(await db.rpc("family_delete_photo", { target: photo.id }));
  await removeFiles(photo.id, photo.ext).catch(() => {});
}

async function removeFiles(id, ext) {
  unwrap(await bucket.remove([id + "/original." + ext, id + "/preview.jpg"]));
  unwrap(await db.from("family_photo_deletions").delete().eq("photo_id", id));
}

// 이전에 파일 정리가 중간에 끊긴 사진이 있으면 관리자 입장 때 마저 지웁니다.
async function cleanupDeletions() {
  const pending = unwrap(await db.from("family_photo_deletions").select("photo_id, ext"));
  for (const item of pending) await removeFiles(item.photo_id, item.ext);
}

export async function deleteComment(id) {
  const rows = unwrap(await db.from("family_comments").delete().eq("id", id).select("id"));
  if (!rows.length) throw Error("삭제 권한이 없어요.");
}
