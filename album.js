import { url, publishableKey } from "./config.js";
import { invitationToken } from "./invitation.js";

export const demo = (!url && !publishableKey) || location.hash === "#demo";
const fragment = invitationToken(location.hash);
const memoryKey = "yims-family:access";
// 개인 프로필은 별도 키에 둡니다. 공용 비밀번호 자동 입장(memoryKey)과 섞지 않습니다.
const profileKey = "yims-family:profile";
const profileOkKey = "family-profile-ok";
export const invite = fragment || sessionStorage.getItem("family-invite") || localStorage.getItem(memoryKey);
export function enterAlbum(token, remember) {
  sessionStorage.setItem("family-invite", token);
  if (remember) sessionStorage.setItem("remember-family", "yes");
  else sessionStorage.removeItem("remember-family");
  location.reload();
}
export async function lockAlbum() {
  const device = readDevice();
  localStorage.removeItem(memoryKey);
  localStorage.removeItem(profileKey);
  sessionStorage.removeItem(profileOkKey);
  sessionStorage.removeItem("remember-family");
  sessionStorage.removeItem("family-invite");
  try {
    if (device && client) await client.rpc("family_forget_device", { secret: device.secret });
    await client?.auth.signOut({ scope: "local" });
  } finally {
    location.reload();
  }
}
window.addEventListener("storage", (event) => {
  if (event.key === memoryKey && !event.newValue && !demo && invite) lockAlbum();
});
if (fragment) {
  // 초대 키만 주소에서 지우고, 사진 링크(?p=)는 남겨 둡니다.
  history.replaceState(null, "", location.pathname + location.search);
  sessionStorage.setItem("family-invite", fragment);
}
let db, bucket, client;
export let admin = false;
// { profile } 활성 · { pending } 승인 대기 · { needsProfile } 아직 없음 · { askContinue } 기억 안 함으로 들어온 같은 기기
export let me = {};
export const profiles = new Map();
const unwrap = ({ data, error }) => {
  if (error) throw error;
  return data;
};

// ---------- 기기 키 ----------
function readDevice() {
  try {
    const value = JSON.parse(localStorage.getItem(profileKey) || "null");
    return value && /^[a-f0-9]{64}$/.test(value.secret) ? value : null;
  } catch {
    return null;
  }
}
function newSecret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
}
function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android"
    : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "기기";
  const app = /KAKAOTALK/i.test(ua) ? "카카오톡" : /SamsungBrowser/.test(ua) ? "삼성 인터넷" : /CriOS|Chrome/.test(ua) ? "Chrome"
    : /Safari/.test(ua) ? "Safari" : /Firefox/.test(ua) ? "Firefox" : "브라우저";
  return os + " · " + app;
}

async function openLocal() {
  const { samples } = await import("./sample.js?v=posts1");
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
  me = { demo: true };
  return [
    ...items.map((p) => ({
      ...p,
      src: URL.createObjectURL(p.preview),
      images: (p.images || []).map((im) => ({ ...im, src: URL.createObjectURL(im.preview) })),
    })),
    ...samples,
  ];
}

async function pageAll(build) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const batch = unwrap(await build().range(offset, offset + 499));
    rows.push(...batch);
    if (batch.length < 500) return rows;
  }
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
  await resumeProfile();
  // 관리자, 또는 내가 지운 게시물의 남은 파일이 있으면 정리합니다.
  if (admin || me.profile) cleanupDeletions().catch(() => {});
  const [items, people, extra] = await Promise.all([
    pageAll(() => db.from("family_photos").select("*").order("created_at", { ascending: false }).order("id")),
    pageAll(() => db.from("family_profiles").select("id, name, household, active").order("id")),
    pageAll(() => db.from("family_photo_images").select("photo_id, position, image_id, ext, ratio").order("photo_id").order("position")),
  ]);
  profiles.clear();
  for (const p of people) profiles.set(p.id, p);
  // 한 게시물의 2장째부터: { id, ext, ratio } (파일 경로는 표지와 같은 규칙)
  const byPost = new Map();
  for (const im of extra) (byPost.get(im.photo_id) ?? byPost.set(im.photo_id, []).get(im.photo_id)).push({ id: im.image_id, ext: im.ext, ratio: im.ratio });
  for (const p of items) p.images = byPost.get(p.id) || [];
  return items;
}

// ---------- 프로필 ----------
async function resumeProfile() {
  const device = readDevice();
  if (!device) return (me = { needsProfile: true });
  const state = unwrap(await db.rpc("family_resume_device", { secret: device.secret }));
  if (state.device === false) {
    localStorage.removeItem(profileKey);
    return (me = { needsProfile: true });
  }
  me = { profile: state.profile ?? null, pending: state.pending ?? null };
  if (me.profile && !device.remember && !sessionStorage.getItem(profileOkKey)) me.askContinue = true;
}
export const canWrite = () => !!(me.demo || me.profile);
export const profileName = (id) => (id ? profiles.get(id)?.name ?? null : null);
// 게시물의 사진들: 표지(게시물 자신) + 추가 사진. 각 항목은 id·ext·ratio 를 갖습니다.
export const imagesOf = (p) => [p, ...(p.images || [])];

export async function getRoster(household) {
  return unwrap(await db.rpc("family_roster", { target_household: household }));
}

function remember(secret, keep) {
  localStorage.setItem(profileKey, JSON.stringify({ secret, remember: keep }));
  sessionStorage.setItem(profileOkKey, "yes");
}
// kind: "create" (새 이름) · "claim" (처음이에요에서 명단 고르기) · "request" (이미 프로필이 있어요)
export async function chooseProfile(kind, target, keep) {
  const secret = newSecret();
  const label = deviceLabel();
  const call =
    kind === "create"
      ? db.rpc("family_create_profile", { target_household: target.household, profile_name: target.name, secret, device_label: label })
      : db.rpc(kind === "claim" ? "family_claim_profile" : "family_request_profile", { target: target.id, secret, device_label: label });
  const { data, error } = await call;
  if (error) {
    if (/profile_exists/.test(error.message)) throw Object.assign(Error("이미 있어요. 목록에서 골라 주세요."), { exists: true });
    if (/name_invalid/.test(error.message)) throw Error("이름을 1~20자로 적어 주세요.");
    throw Error("저장하지 못했어요. 다시 시도해 주세요.");
  }
  remember(secret, keep);
  return data;
}
export function continueAsMe() {
  sessionStorage.setItem(profileOkKey, "yes");
}
export async function confirmCode(code) {
  const device = readDevice();
  const { data, error } = await db.rpc("family_confirm_device", { secret: device?.secret, code });
  if (error) throw Error(/code_expired/.test(error.message) ? "코드가 만료됐거나 아직 발급되지 않았어요. 관리자에게 다시 받아 주세요." : "확인하지 못했어요. 다시 시도해 주세요.");
  if (data.error) throw Error("코드가 맞지 않아요." + (data.left ? " (" + data.left + "번 더 시도할 수 있어요)" : " 관리자에게 새 코드를 받아 주세요."));
  return data;
}
export async function forgetProfile() {
  const device = readDevice();
  localStorage.removeItem(profileKey);
  sessionStorage.removeItem(profileOkKey);
  if (device) await db.rpc("family_forget_device", { secret: device.secret });
}

// ---------- 하트 ----------
export async function loadLikes() {
  const rows = await pageAll(() => db.from("family_likes").select("photo_id, profile_id").order("photo_id").order("profile_id"));
  const counts = new Map(), mine = new Set(), who = new Map();
  for (const r of rows) {
    counts.set(r.photo_id, (counts.get(r.photo_id) || 0) + 1);
    (who.get(r.photo_id) ?? who.set(r.photo_id, []).get(r.photo_id)).push(r.profile_id);
    if (r.profile_id === me.profile?.id) mine.add(r.photo_id);
  }
  return { counts, mine, who };
}
export async function setLike(photoId, on) {
  if (!me.profile) throw Error("profile_required");
  if (on) unwrap(await db.from("family_likes").insert({ photo_id: photoId, profile_id: me.profile.id }));
  else unwrap(await db.from("family_likes").delete().eq("photo_id", photoId).eq("profile_id", me.profile.id));
}

// ---------- 파일·댓글·사진 ----------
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
  return unwrap(await db.from("family_comments").select("id, author, body, created_at, profile_id").eq("photo_id", photoId).order("created_at").order("id"));
}

export async function saveComment(photoId, author, body) {
  if (demo) {
    const comments = JSON.parse(localStorage.getItem("demo-comments") || "{}");
    (comments[photoId] ??= []).push({ author, body, created_at: new Date().toISOString() });
    localStorage.setItem("demo-comments", JSON.stringify(comments));
    return;
  }
  // 작성자 이름과 profile_id는 서버가 현재 프로필로 다시 채웁니다.
  unwrap(await db.from("family_comments").insert({ photo_id: photoId, author: me.profile?.name ?? author, body, profile_id: me.profile?.id ?? null }));
}

// 여러 장을 한 게시물로 저장합니다. items: [{ file, preview, ratio, ext }] (첫 장이 표지)
export async function savePost(meta, items, onProgress = () => {}) {
  if (!items.length || items.length > 20) throw Error("한 번에 1~20장까지 올릴 수 있어요.");
  const postId = crypto.randomUUID();
  const images = items.map((it, i) => ({ ...it, id: i === 0 ? postId : crypto.randomUUID() }));
  const post = {
    ...meta,
    id: postId,
    ratio: images[0].ratio,
    ext: images[0].ext,
    created_at: new Date().toISOString(),
  };
  if (demo) {
    await new Promise((resolve, reject) => {
      const tx = db.transaction("photos", "readwrite");
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      tx.objectStore("photos").add({
        ...post,
        original: images[0].file,
        preview: images[0].preview,
        images: images.slice(1).map((im) => ({ id: im.id, ext: im.ext, ratio: im.ratio, original: im.file, preview: im.preview })),
      });
    });
    return;
  }
  // 파일을 먼저 모두 올리고, 그다음 게시물과 추가 사진 목록을 저장합니다.
  for (const [i, im] of images.entries()) {
    onProgress(i + 1, images.length);
    unwrap(await bucket.upload(im.id + "/original." + im.ext, im.file));
    unwrap(await bucket.upload(im.id + "/preview.jpg", im.preview));
  }
  // uploaded_by 는 서버 트리거가 현재 프로필로 덮어씁니다(남의 id를 넣어도 무시됨).
  unwrap(await db.from("family_photos").insert({ ...post, uploaded_by: me.profile?.id ?? null }));
  if (images.length > 1)
    unwrap(await db.from("family_photo_images").insert(
      images.slice(1).map((im, i) => ({ photo_id: postId, position: i + 1, image_id: im.id, ext: im.ext, ratio: im.ratio })),
    ));
}

// ---------- 관리자 ----------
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

const editable = ["title", "category", "households", "taken", "place", "people"];
export async function updatePhoto(id, fields) {
  const changes = Object.fromEntries(editable.filter((k) => k in fields).map((k) => [k, fields[k]]));
  const rows = unwrap(await db.from("family_photos").update(changes).eq("id", id).select());
  if (!rows.length) throw Error("수정 권한이 없어요.");
  return rows[0];
}

// DB 함수가 사진과 댓글·하트를 지우고 삭제 목록에 남깁니다. 파일은 그 목록을 보고 정리합니다.
export async function deletePhoto(photo) {
  unwrap(await db.rpc("family_delete_photo", { target: photo.id }));
  await cleanupDeletions().catch(() => {});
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

export const adminOverview = async () => unwrap(await db.rpc("family_admin_overview"));
export const adminApprove = async (device) => unwrap(await db.rpc("family_admin_approve", { target_device: device }));
export const adminReject = async (device) => unwrap(await db.rpc("family_admin_reject", { target_device: device }));
export const adminDisconnect = async (device) => unwrap(await db.rpc("family_admin_disconnect", { target_device: device }));
export const adminSetActive = async (profile, enabled) =>
  unwrap(await db.rpc("family_admin_set_profile_active", { target: profile, enabled }));
