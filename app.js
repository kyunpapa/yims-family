import { invitationName, invitationToken } from "./invitation.js";
import { categories, drawing } from "./art.js";
import { unlock } from "./unlock.js?v=family3";
import { enterAlbum, lockAlbum, openAlbum, savePost, getFile, imagesOf, getComments, saveComment, demo, invite, admin, adminLogin, adminLogout, updatePhoto, deletePhoto, deleteComment, me, canWrite, profileName, getRoster, chooseProfile, continueAsMe, checkApproval, forgetProfile, loadLikes, setLike, adminOverview, adminApprove, adminReject, adminDisconnect, adminSetActive } from "./album.js?v=appr1";

const $ = (s) => document.querySelector(s);
const icon = (n) =>
  '<svg class="icon" aria-hidden="true"><use href="./icons.svg?v=show2#' +
  n +
  '"/></svg>';
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (m) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        m
      ],
  );
const dateLabel = (p) =>
  p.taken
    ? p.taken.length === 4
      ? p.taken + "년"
      : p.taken.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, "$1년 $2월 $3일")
    : "";
const validDate = (date) =>
  !date ||
  /^[1-9]\d{3}$/.test(date) ||
  (/^[1-9]\d{3}-\d\d-\d\d$/.test(date) &&
    !isNaN(Date.parse(date)) &&
    new Date(date).toISOString().startsWith(date));
// 하트: 예시 모드는 이 브라우저에만(demo-hearts), 실제 모드는 서버 family_likes 에서 불러옵니다.
const hearts = { mine: new Set(), counts: new Map(), who: new Map() };
if (demo)
  JSON.parse(localStorage.getItem("demo-hearts") ?? '["sample-2","sample-8","sample-12"]').forEach((id) => hearts.mine.add(id));
const loved = (p) => hearts.mine.has(p.id);
// 예시 모드는 이 브라우저의 하트만 있으니 내가 눌렀으면 1개로 셉니다.
const heartCount = (p) => (demo ? Number(loved(p)) : hearts.counts.get(p.id) || 0);
// 사진 상세의 '좋아요 N개' (인스타그램처럼 숫자를 누르면 누른 사람이 펼쳐집니다)
function likesLine(p) {
  const n = heartCount(p);
  if (!n) return '<p class="like-empty">가장 먼저 좋아요를 눌러 보세요</p>';
  if (demo) return '<p class="like-total">좋아요 <b>' + n + "</b>개</p>";
  const names = (hearts.who.get(p.id) || []).map((id) => profileName(id)).filter(Boolean);
  return '<button type="button" class="like-total" aria-expanded="false">좋아요 <b>' + n + "</b>개</button>" +
    '<p class="like-names" hidden>' + esc(names.join(", ")) + "</p>";
}
function bindLikes() {
  const btn = modal.querySelector(".likes .like-total[aria-expanded]");
  if (!btn) return;
  btn.onclick = () => {
    const open = btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", open);
    modal.querySelector(".likes .like-names").hidden = !open;
  };
}
// 1~4: 가구, 5: 할머니. 화면에는 할머니를 맨 위에 보여 줍니다.
const households = ["첫째네", "둘째네", "셋째네", "넷째네", "할머니", "온가족"];
const householdOrder = [5, 1, 2, 3, 4]; // 프로필 고르기·관리자 목록
const photoGroupOrder = [6, 5, 1, 2, 3, 4]; // 사진의 가족 구분(온가족은 사진에만)
// 사진의 '가족' 구분(올린 사람의 프로필 가구와는 별개로, 사진마다 고릅니다)
const groupsOf = (p) => (Array.isArray(p.households) ? p.households : []);
const householdLabel = (p) => photoGroupOrder.filter((n) => groupsOf(p).includes(n)).map((n) => households[n - 1]).join(", ");
// 사진의 가족 구분은 여러 개 고를 수 있어요. 온가족은 다른 구분과 같이 고르지 않습니다.
const householdPicker = (selected) =>
  '<fieldset class="group-picker"><legend>가족 <small>여러 개 고를 수 있어요</small></legend><div class="chips">' +
  photoGroupOrder.map((n) => '<label class="chip"><input type="checkbox" name="households" value="' + n + '"' + (selected.includes(n) ? " checked" : "") + "><span>" + households[n - 1] + "</span></label>").join("") +
  "</div></fieldset>";
const pickedGroups = (form) => [...form.querySelectorAll("[name=households]:checked")].map((el) => Number(el.value));
function exclusiveAll(form) {
  const boxes = [...form.querySelectorAll("[name=households]")];
  for (const box of boxes)
    box.addEventListener("change", () => {
      if (!box.checked) return;
      for (const other of boxes) if (other !== box && (box.value === "6" || other.value === "6")) other.checked = false;
    });
}
const lockedMessage = () =>
  me.pending
    ? "‘" + me.pending.name + "’ 프로필 승인을 기다리는 중이에요. 관리자가 승인하면 바로 쓸 수 있어요."
    : "프로필을 고른 뒤에 쓸 수 있어요.";
const nameKey = (v) => String(v || "").normalize("NFKC").replace(/[\s\u200B-\u200D\uFEFF]+/g, "").toLowerCase();
const sorts = ["최신순", "촬영일 최신순", "촬영일 오래된순"];
const modal = $("#modal"),
  search = $("#search"),
  board = $("#board"),
  empty = $("#empty");
let slideTo = () => false,
  slideAt = () => 0;
let photos = [],
  shown = [],
  category = 0,
  liked = false,
  sort = 0,
  filters = {},
  cols = 0,
  tab = "photos", // 모바일 아래 탭: photos · liked · search
  timer,
  detail = 0,
  cleanup = () => {},
  busy = false;
const notify = (message) => {
  const toast = $("#toast");
  const hide = () => {
    if (toast.matches(":popover-open")) toast.hidePopover();
    toast.hidden = true;
  };
  clearTimeout(timer);
  if (toast.showPopover) hide();
  toast.textContent = message;
  toast.hidden = false;
  // 사진 창이나 슬라이드쇼가 열려 있어도 그 위에 보이게 해요(지원하지 않는 옛 브라우저는 예전처럼).
  toast.showPopover?.();
  timer = setTimeout(toast.showPopover ? hide : () => (toast.hidden = true), Math.max(2600, message.length * 110));
};
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
// 관리자는 모든 게시물을, 활성 프로필은 자기가 올린 게시물·댓글을 고치고 지울 수 있어요(서버 권한과 같은 규칙).
const mineId = () => (!demo && !me.pending && me.profile?.id) || null;
const canManage = (p) => admin || (!!mineId() && p.uploaded_by === mineId());
const canRemoveComment = (c) => c.id != null && (admin || (!!mineId() && c.profile_id === mineId()));
// ---------- 움직임 ----------
// 휴대폰 '동작 줄이기'를 켠 분께는 움직임 없이 바로 보여요.
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const nativeClose = HTMLDialogElement.prototype.close;
// 창을 닫을 때 짧게 사라지는 모습을 보여 준 뒤 실제로 닫아요.
function softClose(dlg, ms = 160, before) {
  if (!dlg.open || dlg.closeTimer) return;
  if (calm()) return nativeClose.call(dlg);
  before?.();
  dlg.classList.add("closing");
  dlg.closeTimer = setTimeout(() => {
    dlg.closeTimer = null;
    dlg.classList.remove("closing");
    nativeClose.call(dlg);
  }, ms);
}
// 창을 열 때 첫 버튼이 저절로 선택돼 테두리가 생기지 않게, 창 자체에 초점을 둡니다(키보드 Tab 은 그대로 동작).
function openDialog(dlg) {
  dlg.showModal();
  dlg.tabIndex = -1;
  dlg.focus({ preventScroll: true });
}
function cancelClose(dlg) {
  if (!dlg.closeTimer) return;
  clearTimeout(dlg.closeTimer);
  dlg.closeTimer = null;
  dlg.classList.remove("closing");
}

// ---------- 사진 한 장 크게 보기 (두 손가락 확대·축소, 두 번 톡 확대, 아래로 쓸어 닫기) ----------
const zoom = $("#zoom");
let zoomByBack = false,
  zoomFrom = null;
const ease = "transform .3s cubic-bezier(.2,.8,.2,1)";
// 눌렀던 사진 자리(rect)와 화면 가득한 사진 사이의 변환 값
function heroTransform(img, rect) {
  const w = img.offsetWidth, h = img.offsetHeight;
  if (!rect || !w || !h) return null;
  const k = Math.max(rect.width / w, rect.height / h);
  const dx = rect.left + rect.width / 2 - innerWidth / 2;
  const dy = rect.top + rect.height / 2 - innerHeight / 2;
  return "translate(" + dx + "px," + dy + "px) scale(" + k + ")";
}
function openZoom(src, full, alt, fromEl) {
  cancelClose(zoom);
  zoomFrom = fromEl || null;
  zoom.innerHTML =
    '<img alt="" draggable="false"><button type="button" class="close zoom-close" aria-label="크게 보기 닫기">' +
    icon("x") +
    '</button><p class="zoom-hint">두 손가락으로 벌리면 확대돼요 · 두 번 톡 치면 확대/원래대로</p>';
  const img = zoom.querySelector("img");
  img.src = src;
  img.alt = alt || "";
  Promise.resolve(full).then((url) => { if (url && zoom.open) img.src = url; });
  let s = 1, x = 0, y = 0, lastTap = 0, lastTapAt = null, moved = 0, drop = 0;
  const pts = new Map();
  let start = null, trail = [];
  const center = () => ({ x: innerWidth / 2, y: innerHeight / 2 });
  const limits = (sc) => ({
    x: Math.max(0, (img.offsetWidth * sc - innerWidth) / 2),
    y: Math.max(0, (img.offsetHeight * sc - innerHeight) / 2),
  });
  // 끝을 넘으면 고무줄처럼 덜 따라오게
  const rubber = (v, max) => (Math.abs(v) <= max ? v : Math.sign(v) * (max + (Math.abs(v) - max) / 3));
  function paint(animate) {
    img.style.transition = animate && !calm() ? ease : "none";
    img.style.transform = "translate(" + x + "px," + (y + drop) + "px) scale(" + s * (1 - Math.min(drop, 400) / 1600) + ")";
    zoom.style.setProperty("--dim", String(1 - Math.min(Math.max(drop, 0), 300) / 400));
    zoom.classList.toggle("zoomed", s > 1);
  }
  // 손을 뗐을 때: 1~5배, 사진이 화면 밖으로 빠지지 않는 자리로 부드럽게 돌아가요.
  function settle(animate = true) {
    s = Math.min(5, Math.max(1, s));
    const m = limits(s);
    x = Math.min(m.x, Math.max(-m.x, x));
    y = Math.min(m.y, Math.max(-m.y, y));
    if (s === 1) x = y = 0;
    paint(animate);
  }
  function live() {
    const m = limits(s);
    x = rubber(x, m.x);
    y = rubber(y, m.y);
    paint(false);
  }
  function zoomAt(px, py, s2, animate) {
    const c = center();
    const r = s2 / s;
    x = px - c.x - (px - c.x - x) * r;
    y = py - c.y - (py - c.y - y) * r;
    s = s2;
    settle(animate);
  }
  function begin() {
    const [a, b] = [...pts.values()];
    start = b
      ? { s, x, y, d: Math.hypot(a.x - b.x, a.y - b.y), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
      : { s, x, y, p: { ...a } };
    trail = [];
  }
  zoom.onpointerdown = (e) => {
    if (e.target.closest(".zoom-close") || zoom.closeTimer) return;
    zoom.setPointerCapture?.(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) moved = 0;
    zoom.querySelector(".zoom-hint")?.remove();
    begin();
  };
  zoom.onpointermove = (e) => {
    if (!pts.has(e.pointerId) || !start) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [a, b] = [...pts.values()];
    if (b && start.d) {
      const c = center();
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      let s2 = (start.s * Math.hypot(a.x - b.x, a.y - b.y)) / start.d;
      // 1배보다 작게, 5배보다 크게 벌리면 살짝만 따라와요(놓으면 튕겨 돌아감).
      if (s2 < 1) s2 = 1 - (1 - s2) / 3;
      if (s2 > 5) s2 = 5 + (s2 - 5) / 3;
      const r = s2 / start.s;
      s = s2;
      x = m.x - c.x - (start.m.x - c.x - start.x) * r;
      y = m.y - c.y - (start.m.y - c.y - start.y) * r;
      drop = 0;
      moved = 99;
      live();
    } else if (!b && start.p) {
      const dx = a.x - start.p.x, dy = a.y - start.p.y;
      moved = Math.max(moved, Math.hypot(dx, dy));
      trail.push({ y: a.y, t: e.timeStamp });
      if (trail.length > 6) trail.shift();
      if (start.s > 1) {
        x = start.x + dx;
        y = start.y + dy;
        live();
      } else if (moved > 10 && dy > 0 && Math.abs(dy) > Math.abs(dx)) {
        // 원래 크기에서 아래로 쓸면 사진이 따라 내려오고, 충분히 내리면 닫혀요.
        drop = dy;
        x = dx / 2;
        paint(false);
      }
    }
  };
  zoom.onpointerup = zoom.onpointercancel = (e) => {
    if (!pts.has(e.pointerId)) return;
    const p = pts.get(e.pointerId);
    pts.delete(e.pointerId);
    if (pts.size) return begin();
    start = null;
    if (drop) {
      const first = trail[0], last = trail[trail.length - 1];
      const speed = first && last && last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
      if (drop > 110 || speed > 0.6) return zoom.close();
      drop = 0;
      x = 0;
      return settle(true);
    }
    if (e.type === "pointercancel" || moved > 10) return settle(true);
    const now = Date.now();
    if (now - lastTap < 320 && lastTapAt && Math.hypot(p.x - lastTapAt.x, p.y - lastTapAt.y) < 40) {
      if (s > 1) { s = 1; settle(true); } else zoomAt(p.x, p.y, 2.5, true);
      lastTap = 0;
    } else {
      lastTap = now;
      lastTapAt = p;
    }
  };
  zoom.onwheel = (e) => {
    e.preventDefault();
    zoomAt(e.clientX, e.clientY, Math.min(5, Math.max(1, s * Math.exp(-e.deltaY * 0.002))), false);
  };
  zoom.querySelector(".zoom-close").onclick = () => zoom.close();
  openDialog(zoom);
  history.pushState({ yimsZoom: true }, "");
  // 눌렀던 사진 자리에서 화면 가득으로 커지며 열려요.
  const intro = () => {
    const from = !calm() && heroTransform(img, zoomFrom?.getBoundingClientRect());
    if (!from) return zoom.classList.add("shown");
    img.style.transition = "none";
    img.style.transform = from;
    img.getBoundingClientRect();
    zoom.classList.add("shown");
    paint(true);
  };
  if (img.complete && img.naturalWidth) intro();
  else img.addEventListener("load", intro, { once: true });
  img.addEventListener("load", () => zoom.open && !pts.size && s > 1 && settle(false));
  zoom.leave = () => {
    // 닫힐 때는 원래 사진 자리로 줄어들며 사라져요(자리가 화면에 없으면 그대로 흐려짐).
    const to = zoomFrom?.isConnected && heroTransform(img, zoomFrom.getBoundingClientRect());
    img.style.transition = ease + ", opacity .25s";
    if (to) img.style.transform = to;
    else img.style.opacity = "0";
    zoom.classList.remove("shown");
  };
  setTimeout(() => zoom.querySelector(".zoom-hint")?.classList.add("fade"), 2200);
}
zoom.close = () => softClose(zoom, 280, () => zoom.leave?.());
zoom.oncancel = (e) => {
  e.preventDefault();
  zoom.close();
};
zoom.onclose = () => {
  const byBack = zoomByBack;
  zoomByBack = false;
  zoom.replaceChildren();
  zoom.className = "";
  zoom.leave = null;
  zoomFrom = null;
  // 닫기 버튼·Esc·쓸어내리기로 닫았으면 열 때 남긴 기록을 되돌려요(뒤로 가기로 닫은 경우는 이미 돌아감).
  if (!byBack && history.state?.yimsZoom) {
    backPending = true;
    history.back();
  }
};
// ---------- 슬라이드쇼 (할머니용: 모든 사진이 저절로 넘어가요) ----------
const show = $("#show");
let showByBack = false;
const SHOW_MS = 5000;
function slideshow(first) {
  // 지금 보이는 목록(분류·검색·정렬 그대로)의 모든 사진, 여러 장 게시물은 한 장씩 모두
  const list = shown.flatMap((p) => imagesOf(p).map((im, k) => ({ p, im, k, src: k ? im.src : p.src })));
  if (!list.length) return notify("보여 줄 사진이 없어요");
  const begin = Math.max(0, list.findIndex((item) => item.p === first));
  show.innerHTML =
    '<div class="show-stage"><img class="show-img" alt=""><img class="show-img" alt=""></div>' +
    '<p class="show-caption"></p>' +
    '<div class="show-bar"><div class="show-progress"></div></div>' +
    '<div class="show-controls">' +
    '<button type="button" class="round show-close" data-s="close" aria-label="슬라이드쇼 닫기">' + icon("x") + "<span>닫기</span></button>" +
    '<button type="button" class="round show-prev" data-s="prev" aria-label="이전 사진">' + icon("chevron-left") + "</button>" +
    '<button type="button" class="round show-toggle" data-s="toggle" aria-label="잠시 멈춤">' + icon("pause") + "</button>" +
    '<button type="button" class="round show-next" data-s="next" aria-label="다음 사진">' + icon("chevron-right") + "</button>" +
    "</div>";
  const layers = [...show.querySelectorAll(".show-img")];
  const caption = show.querySelector(".show-caption");
  const progress = show.querySelector(".show-progress");
  const toggleBtn = show.querySelector(".show-toggle");
  const cache = new Map(); // 순번 → 사진 주소(blob)
  let at = 0, front = 0, playing = true, timer = 0, hideTimer = 0, lock = null, token = 0;
  const made = [];
  const keep = (blob) => {
    const u = URL.createObjectURL(blob);
    made.push(u);
    return u;
  };
  // 미리보기는 바로, 원본(더 선명)은 뒤에서 받아 와서 바꿔 끼워요.
  function load(n) {
    n = (n + list.length) % list.length;
    if (cache.has(n)) return cache.get(n);
    const item = list[n];
    const task = (async () => {
      let url = item.src || (await getFile(item.k ? item.im : item.p).then(keep).catch(() => ""));
      getFile(item.k ? item.im : item.p, true)
        .then((b) => { if (show.open) task.full = keep(b); })
        .catch(() => {});
      return url;
    })();
    cache.set(n, task);
    return task;
  }
  async function go(n, instant) {
    at = (n + list.length) % list.length;
    const mine = ++token;
    const task = load(at);
    const url = (await task) || "";
    if (mine !== token || !show.open) return;
    const next = layers[1 - front];
    const prev = layers[front];
    next.src = task.full || url;
    next.alt = list[at].p.title;
    try { await next.decode(); } catch {}
    if (mine !== token || !show.open) return;
    // 번갈아 다른 방향으로 천천히 다가가요(사진이 살아 있는 느낌, 폰 부담은 거의 없음).
    next.classList.remove("on", "drift-a", "drift-b");
    void next.offsetWidth;
    next.classList.add("on", at % 2 ? "drift-b" : "drift-a");
    prev.classList.remove("on");
    if (instant) prev.classList.add("cut");
    setTimeout(() => prev.classList.remove("cut"), 50);
    front = 1 - front;
    const p = list[at].p;
    caption.textContent = [p.title, dateLabel(p), p.place].filter(Boolean).join(" · ") + "  ·  " + (at + 1) + " / " + list.length;
    // 원본이 늦게 오면 보이는 중에 조용히 바꿔요.
    if (!task.full) {
      const shownLayer = next;
      const wait = setInterval(() => {
        if (mine !== token || !show.open) return clearInterval(wait);
        if (task.full) {
          shownLayer.src = task.full;
          clearInterval(wait);
        }
      }, 500);
    }
    load(at + 1);
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    progress.style.transition = "none";
    progress.style.transform = "scaleX(0)";
    if (!playing) return;
    void progress.offsetWidth;
    progress.style.transition = "transform " + SHOW_MS + "ms linear";
    progress.style.transform = "scaleX(1)";
    timer = setTimeout(() => go(at + 1), SHOW_MS);
  }
  function setPlaying(on) {
    playing = on;
    show.classList.toggle("paused", !on);
    toggleBtn.innerHTML = icon(on ? "pause" : "play");
    toggleBtn.setAttribute("aria-label", on ? "잠시 멈춤" : "다시 재생");
    schedule();
  }
  // 손대면 조작 버튼이 3초 동안 보였다가 사라져요.
  function peek() {
    show.classList.add("controls");
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => playing && show.classList.remove("controls"), 3000);
  }
  async function awake() {
    try { lock = await navigator.wakeLock?.request("screen"); } catch {}
  }
  const onVisible = () => { if (!document.hidden && show.open) awake(); };
  let downX = null;
  show.onpointerdown = (e) => (downX = e.target.closest("button") ? null : e.clientX);
  show.onpointerup = (e) => {
    if (downX === null) return;
    const dx = e.clientX - downX;
    downX = null;
    if (Math.abs(dx) > 50) return go(at + (dx < 0 ? 1 : -1), true), peek();
    if (show.classList.contains("controls")) show.classList.remove("controls");
    else peek();
  };
  show.onclick = (e) => {
    const b = e.target.closest("[data-s]");
    if (!b) return;
    peek();
    if (b.dataset.s === "close") show.close();
    if (b.dataset.s === "toggle") setPlaying(!playing);
    if (b.dataset.s === "prev") go(at - 1, true);
    if (b.dataset.s === "next") go(at + 1, true);
  };
  show.onkeydown = (e) => {
    if (e.key === " ") { e.preventDefault(); setPlaying(!playing); peek(); }
    if (e.key === "ArrowRight") { go(at + 1, true); peek(); }
    if (e.key === "ArrowLeft") { go(at - 1, true); peek(); }
  };
  show.cleanup = () => {
    token++;
    clearTimeout(timer);
    clearTimeout(hideTimer);
    lock?.release?.().catch(() => {});
    document.removeEventListener("visibilitychange", onVisible);
    setTimeout(() => made.forEach((u) => URL.revokeObjectURL(u)), 1000);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  };
  openDialog(show);
  history.pushState({ yimsShow: true }, "");
  // 컴퓨터·안드로이드는 전체 화면으로(아이폰은 지원하지 않아 그대로), 화면이 꺼지지 않게
  if (!matchMedia("(pointer: coarse)").matches || !/iP(hone|ad|od)/.test(navigator.userAgent)) document.documentElement.requestFullscreen?.().catch(() => {});
  awake();
  document.addEventListener("visibilitychange", onVisible);
  peek();
  go(begin, true);
}
show.oncancel = (e) => {
  e.preventDefault();
  show.close();
};
show.onclose = () => {
  const byBack = showByBack;
  showByBack = false;
  show.cleanup?.();
  show.cleanup = null;
  show.replaceChildren();
  show.className = "";
  if (!byBack && history.state?.yimsShow) {
    backPending = true;
    history.back();
  }
};

const commentName = () => (demo ? "나" : me.profile?.name || "");
function popup(title, body, kind = "") {
  cleanup();
  cleanup = () => {};
  modal.className = title ? kind : "viewer";
  const close =
    '<button type="button" class="close" aria-label="닫기">' +
    icon("x") +
    "<span>닫기</span></button>";
  modal.innerHTML = title
    ? '<div class="modal-head"><h2>' + title + "</h2>" + close + '</div><div class="sheet-body">' + body + "</div>"
    : body.replace("<!--close-->", close);
  modal.setAttribute("aria-label", title || "사진 크게 보기");
  cancelClose(modal);
  modal.querySelector(".close").onclick = () => {
    if (!busy && !askBeforeClose()) modal.close();
  };
  if (!modal.open) {
    openDialog(modal);
    holdBack(() => modal.close(), () => busy || askBeforeClose());
  }
}
// 적던 글이나 고른 사진이 있으면 바로 닫지 않고 창 아래에서 한 번 물어봐요. 물어봐야 하면 true.
function hasDraft() {
  return [...modal.querySelectorAll("form[data-draft]")].some((form) =>
    form.querySelector(".thumbs") ||
    [...form.elements].some((el) =>
      el.type === "checkbox" ? el.checked !== el.defaultChecked
      : el.tagName === "SELECT" ? [...el.options].some((o) => o.selected !== o.defaultSelected)
      : el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && el.type !== "file") ? el.value.trim() !== el.defaultValue.trim()
      : false));
}
function askBeforeClose() {
  if (modal.closeTimer || !hasDraft()) return false;
  let ask = modal.querySelector(".keep-ask");
  if (!ask) {
    ask = document.createElement("div");
    ask.className = "keep-ask";
    ask.setAttribute("role", "alertdialog");
    ask.setAttribute("aria-label", "닫기 전 확인");
    ask.innerHTML = '<p>아직 저장하지 않았어요. 닫으면 적거나 고른 내용이 사라져요.</p><div class="row actions-row"><button type="button" class="secondary">지우고 닫기</button><button type="button" class="primary">계속 쓰기</button></div>';
    // 창 안쪽 여백만큼 밖으로 늘려 창 바닥에 꼭 붙게 해요.
    const pad = getComputedStyle(modal);
    ask.style.setProperty("--pb", pad.paddingBottom);
    ask.style.setProperty("--pl", pad.paddingLeft);
    modal.append(ask);
    ask.querySelector(".secondary").onclick = () => modal.close();
    ask.querySelector(".primary").onclick = () => {
      ask.remove();
      modal.focus({ preventScroll: true });
    };
  }
  ask.querySelector(".primary").focus({ preventScroll: true });
  return true;
}
// 휴대폰 '뒤로 가기'로 열린 창만 닫히게, 창을 열 때 기록을 하나 남겨 둡니다.
let backClose = null,
  backBusy = () => false,
  backPending = false,
  releaseTimer = 0;
function holdBack(close, isBusy = () => false) {
  // 창을 닫자마자 다른 창을 여는 경우(메뉴 → 가족 초대)에는 기록을 그대로 다시 씁니다.
  clearTimeout(releaseTimer);
  if (!history.state?.yimsLayer) history.pushState({ yimsLayer: true }, "");
  backClose = close;
  backBusy = isBusy;
}
function releaseBack() {
  backClose = null;
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => {
    if (backClose || !history.state?.yimsLayer) return;
    backPending = true;
    history.back();
  });
}
// 새로고침으로 떠나는 중이면 되돌리기를 하지 않아요(새로고침이 끊기지 않게).
addEventListener("beforeunload", (e) => {
  clearTimeout(releaseTimer);
  // 사진을 올리거나 저장하는 중에는 실수로 페이지를 떠나지 않게 브라우저가 한 번 물어봐요.
  if (busy) e.preventDefault();
});
addEventListener("popstate", () => {
  if (backPending) {
    backPending = false;
    // 되돌아가는 사이에 새 창이 열렸으면 기록을 다시 남겨요.
    if (backClose && !zoom.open && !show.open) history.pushState({ yimsLayer: true }, "");
    return;
  }
  if (show.open) {
    showByBack = true;
    show.close();
    return;
  }
  if (zoom.open) {
    // 뒤로 가기로 닫을 때는 기록이 이미 돌아갔으니 되돌리지 않아요.
    zoomByBack = true;
    if (zoom.closeTimer || calm()) zoom.close();
    else softClose(zoom, 280, () => zoom.leave?.());
    return;
  }
  if (!backClose) return;
  if (backBusy()) return void history.pushState({ yimsLayer: true }, "");
  const close = backClose;
  backClose = null;
  close();
});
modal.close = () => softClose(modal);
modal.oncancel = (e) => {
  e.preventDefault();
  if (!busy && !askBeforeClose()) modal.close();
};
modal.onclose = () => {
  releaseBack();
  cleanup();
  cleanup = () => {};
  modal.replaceChildren();
};
modal.onclick = (e) => {
  if (e.target !== modal || busy) return;
  const r = modal.getBoundingClientRect();
  if (
    e.clientX < r.left ||
    e.clientX > r.right ||
    e.clientY < r.top ||
    e.clientY > r.bottom
  ) {
    if (!askBeforeClose()) modal.close();
  }
};
const observer = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const img = entry.target,
        p = photos.find((item) => item.id === img.dataset.id);
      observer.unobserve(img);
      if (!p) continue;
      p.loading ??= getFile(p).then(
        (blob) => (p.src = URL.createObjectURL(blob)),
      );
      p.loading
        .then((src) => (img.src = src))
        .catch(() => {
          p.loading = null;
          img.alt = "사진을 불러오지 못했습니다";
        });
    }
  },
  { rootMargin: "400px" },
);
function masonry() {
  observer.disconnect();
  cols = Number(getComputedStyle(board).getPropertyValue("--cols"));
  const heights = Array(cols).fill(0),
    html = Array(cols).fill("");
  const width =
    (board.clientWidth - parseFloat(getComputedStyle(board).gap) * (cols - 1)) /
    cols;
  for (const [i, p] of shown.entries()) {
    const col = heights.indexOf(Math.min(...heights));
    heights[col] += width * p.ratio + 80;
    html[col] +=
      '<article class="photo"><button class="view" data-open="' +
      i +
      '" aria-label="' +
      esc(p.title) +
      ' 크게 보기" style="aspect-ratio:1/' +
      p.ratio +
      '"><img alt="' +
      esc(p.title) +
      '" ' +
      (p.src
        ? 'loading="lazy" src="' + esc(p.src) + '"'
        : 'data-id="' + esc(p.id) + '"') +
      "></button>" +
      (p.images?.length
        ? '<span class="multi" aria-label="사진 ' + (p.images.length + 1) + '장">' + icon("images") + (p.images.length + 1) + "</span>"
        : "") +
      '<button class="love" data-love="' +
      i +
      '" aria-label="' +
      esc(p.title) +
      ' 좋아요" aria-pressed="' +
      loved(p) +
      '">' +
      icon("heart") +
      "</button>" +
      '<div class="caption"><span>' +
      esc(p.title) +
      "</span></div>" +
      // 날짜가 없으면 그 칸을 빼고, 날짜·장소가 모두 없으면 줄 자체를 그리지 않아요.
      (p.taken || p.place
        ? '<div class="meta">' +
          (p.taken ? "<time>" + esc(dateLabel(p)) + "</time>" : "") +
          (p.place ? "<span>" + esc(p.place) + "</span>" : "") +
          "</div>"
        : "") +
      "</article>";
  }
  board.innerHTML = html.map((column) => "<div>" + column + "</div>").join("");
  board
    .querySelectorAll("img[data-id]")
    .forEach((img) => observer.observe(img));
}
// ---------- 모바일 탭 ----------
function setTab(next) {
  if (next === tab && next === "photos" && !category && scrollY > 0)
    return scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" });
  tab = next;
  search.value = "";
  category = 0;
  filters = {};
  sort = 0;
  liked = next === "liked";
  render();
  scrollTo(0, 0);
}
// 화면 크기: 기본(두 줄, 보통 글씨) · 크게(한 줄에 한 장, 큰 글씨). 이 휴대폰에 기억해 둡니다.
const root = document.documentElement;
try { root.classList.toggle("big", localStorage.getItem("yims-family:size") === "big"); } catch {}
// ---------- 좌우로 밀어 탭 넘기기 ----------
const tabOrder = ["photos", "liked", "search"];
const phone = matchMedia("(max-width: 760px)");
// 탭을 바꾸며 새 화면이 넘어간 방향에서 들어오게 해요. from: 손을 뗀 순간 화면이 밀려 있던 거리(px)
async function goTab(next, from = 0) {
  const main = document.querySelector("main");
  const dir = Math.sign(tabOrder.indexOf(next) - tabOrder.indexOf(tab));
  if (!dir || calm() || !phone.matches) return setTab(next);
  $("#tabs").style.setProperty("--pos", tabOrder.indexOf(next));
  if (from)
    await main
      .animate([{ transform: "translateX(" + from + "px)" }, { transform: "translateX(" + -dir * innerWidth * 0.7 + "px)", opacity: 0 }], { duration: 130, easing: "ease-in", fill: "forwards" })
      .finished.then((a) => a.cancel(), () => {});
  main.style.transform = "";
  setTab(next);
  main.animate([{ transform: "translateX(" + dir * 34 + "%)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 280, easing: "cubic-bezier(.2, .8, .3, 1)" });
}
function swipeTabs() {
  const main = document.querySelector("main"),
    bar = $("#tabs");
  let start = null, // { id, x, y, t, bar }
    moving = false,
    blockClick = 0,
    dx = 0;
  const setPos = (v) => bar.style.setProperty("--pos", v);
  const at = () => tabOrder.indexOf(tab);
  const seg = () => (bar.clientWidth - 10) / 3;
  function down(e) {
    if (start || !e.isPrimary || !phone.matches || e.button > 0) return;
    const onBar = e.currentTarget === bar;
    // 분류 줄은 원래 좌우로 넘기는 곳이고, 화면 맨 가장자리는 사파리 '뒤로 가기' 자리라 비켜 줘요.
    if (!onBar && (e.pointerType === "mouse" || e.target.closest("#categories, input, select, textarea") || e.clientX < 22 || e.clientX > innerWidth - 22)) return;
    start = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), bar: onBar };
    moving = false;
    dx = 0;
  }
  function move(e) {
    if (!start || e.pointerId !== start.id) return;
    dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!moving) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.3) return void (start = null); // 위아래로 내리는 중
      moving = true;
      bar.classList.add("dragging");
      try { e.currentTarget.setPointerCapture(start.id); } catch {}
    }
    const i = at();
    if (start.bar) {
      setPos(Math.min(2, Math.max(0, i + dx / seg())));
      return;
    }
    const wall = (i === 0 && dx > 0) || (i === 2 && dx < 0); // 더 넘길 화면이 없으면 살짝만 끌려와요
    const pull = wall ? dx * 0.18 : dx;
    if (!calm()) main.style.transform = "translateX(" + pull + "px)";
    setPos(Math.min(2.08, Math.max(-0.08, i - pull / innerWidth)));
  }
  function up(e) {
    if (!start || e.pointerId !== start.id) return;
    const s = start,
      was = moving;
    start = null;
    moving = false;
    if (!was) return;
    bar.classList.remove("dragging");
    blockClick = performance.now();
    const i = at();
    let to = i;
    if (e.type === "pointerup") {
      const fast = Math.abs(dx) / Math.max(1, performance.now() - s.t) > 0.45 && Math.abs(dx) > 28;
      if (s.bar) {
        to = Math.round(i + dx / seg());
        if (to === i && fast) to = i + Math.sign(dx);
      } else if (fast || Math.abs(dx) > innerWidth * 0.28) to = i - Math.sign(dx);
    }
    to = Math.min(2, Math.max(0, to));
    if (to !== i) return void goTab(tabOrder[to], s.bar ? 0 : dx);
    setPos(i);
    const back = main.style.transform;
    main.style.transform = "";
    if (back && !calm()) main.animate([{ transform: back }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(.2, .8, .3, 1)" });
  }
  for (const el of [main, bar]) {
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    // 밀고 난 손가락이 사진이나 버튼을 누른 것으로 처리되지 않게 해요.
    el.addEventListener("click", (e) => {
      if (performance.now() - blockClick > 350) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }
}
function paintSize() {
  const now = root.classList.contains("big") ? "big" : "normal";
  document.querySelectorAll("[data-size]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.size === now));
}
// 오늘의 사진: 날짜에 따라 하루 한 장, 넓게 봐도 얼굴이 잘리지 않게 가로 사진부터 골라요.
function todayPhoto() {
  const wide = photos.filter((p) => p.ratio <= 1.05);
  const pool = wide.length ? wide : photos;
  const now = new Date();
  return pool[Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5) % pool.length];
}
function paintTabs() {
  document.body.dataset.tab = tab;
  $("#tabs").style.setProperty("--pos", tabOrder.indexOf(tab));
  document.querySelectorAll("#tabs [data-tab]").forEach((b) => {
    if (b.dataset.tab === tab) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  $("#tabTitle").textContent = { photos: "가족 사진", liked: "좋아요", search: "찾기" }[tab];
  $("#listTitle").textContent = tab === "photos" ? (category ? categories[category] : "최근 올린 사진") : shown.length + "장";
  $("#families").innerHTML = photoGroupOrder
    .map((n) => '<button data-family="' + n + '" aria-pressed="' + (filters.household === String(n)) + '">' + households[n - 1] + "</button>")
    .join("");
  const p = tab === "photos" && !category ? todayPhoto() : null;
  $("#today").hidden = !p;
  if (!p) return;
  // 칸 높이를 사진 비율에 맞춰 얼굴이 잘리지 않게 해요(너무 길거나 납작해지지만 않게).
  $("#today").style.aspectRatio = 1 / Math.min(root.classList.contains("big") ? 1.05 : 0.8, Math.max(0.66, p.ratio));
  const img = $("#today img");
  if (img.dataset.id !== p.id) {
    img.dataset.id = p.id;
    if (p.src) img.src = p.src;
  }
  if (!p.src) observer.observe(img);
  $("#today small").textContent = [p.title, dateLabel(p)].filter(Boolean).join(" · ");
}
function reset() {
  if (tab === "liked") tab = "photos";
  search.value = "";
  category = 0;
  liked = false;
  filters = {};
  sort = 0;
  $("#categories").scrollLeft = 0;
  render();
}
// 분류 버튼이 화면 밖으로 이어지면 그쪽 끝을 흐리게 해서 옆으로 밀 수 있다는 걸 보여 줍니다.
function navFade() {
  const nav = $("#categories");
  const more = nav.scrollWidth - nav.clientWidth - nav.scrollLeft;
  nav.classList.toggle("fade-right", more > 2);
  nav.classList.toggle("fade-left", nav.scrollLeft > 2);
}
function render() {
  const terms = search.value.toLowerCase().trim().split(/\s+/);
  shown = photos
    .filter((p) => {
      if ((category && category !== p.category) || (liked && !loved(p)))
        return false;
      if (filters.year && !p.taken?.startsWith(filters.year)) return false;
      if (filters.place && p.place !== filters.place) return false;
      if (filters.household === "none" ? groupsOf(p).length : filters.household && !groupsOf(p).includes(Number(filters.household))) return false;
      const text = [
        p.title,
        p.taken,
        dateLabel(p),
        p.place,
        p.people,
        categories[p.category],
        householdLabel(p),
      ]
        .join(" ")
        .toLowerCase();
      return terms.every((t) => text.includes(t));
    })
    .sort((a, b) => {
      if (!sort) return b.created_at.localeCompare(a.created_at);
      if (!a.taken || !b.taken) return Number(!!b.taken) - Number(!!a.taken);
      return a.taken.localeCompare(b.taken) * (sort === 1 ? -1 : 1);
    });
  $("#categories").innerHTML = categories
    .map(
      (label, i) =>
        '<button aria-pressed="' +
        (i === category) +
        '" data-cat="' +
        i +
        '">' +
        drawing(i) +
        label +
        "</button>",
    )
    .join("");
  requestAnimationFrame(navFade);
  $("#favorites").setAttribute("aria-pressed", liked);
  $("#sort span").textContent = sorts[sort];
  $("#clear").hidden = !search.value;
  const active = Object.entries(filters)
    .filter(([, v]) => v)
    .map(([k, v]) => (k === "household" ? (v === "none" ? "가족 구분 없음" : households[v - 1]) : v));
  $("#filters").classList.toggle("on", !!active.length);
  $("#summary").hidden = !active.length && !search.value;
  $("#summary").innerHTML =
    esc([...active, shown.length + "장"].join(" · ")) +
    "<button>초기화</button>";
  $("#summary button").onclick = reset;
  masonry();
  paintTabs();
  $("#listHead").hidden = !shown.length;
  empty.hidden = !!shown.length;
  if (!shown.length) {
    const first = !photos.length;
    empty.innerHTML =
      icon(first ? "images" : liked ? "heart" : "search") +
      "<h3>" +
      (first
        ? "첫 가족사진을 올려 보세요"
        : liked
          ? "좋아요를 누른 사진이 없어요"
          : "조건에 맞는 사진이 없어요") +
      "</h3><p>" +
      (first
        ? "가족과 함께한 순간들을 여기에 모아 두세요."
        : liked
          ? "마음에 드는 사진의 하트를 누르면 여기에 모여요."
          : "다른 검색어나 분류를 선택해 보세요.") +
      '</p><button class="secondary">' +
      (first ? "사진 올리기" : "전체 사진 보기") +
      "</button>";
    $("#empty button").onclick = first ? () => (canWrite() ? upload() : notify(lockedMessage())) : reset;
  }
}
function paintHeart(p) {
  const card = board.querySelector('[data-love="' + shown.indexOf(p) + '"]');
  if (card) {
    card.setAttribute("aria-pressed", loved(p));
    card.innerHTML = icon("heart");
  }
  const detailBtn = modal.querySelector(".like-detail");
  if (detailBtn && shown[detail] === p) {
    detailBtn.setAttribute("aria-pressed", loved(p));
    const likes = modal.querySelector(".likes");
    if (likes) {
      const wasOpen = likes.querySelector(".like-total")?.getAttribute("aria-expanded") === "true";
      likes.innerHTML = likesLine(p);
      bindLikes();
      if (wasOpen) likes.querySelector(".like-total[aria-expanded]")?.click();
    }
  }
}
function flip(p, on) {
  if (on) hearts.mine.add(p.id);
  else hearts.mine.delete(p.id);
  if (!demo) {
    hearts.counts.set(p.id, Math.max(0, heartCount(p) + (on ? 1 : -1)));
    const list = (hearts.who.get(p.id) || []).filter((id) => id !== me.profile?.id);
    if (on) list.unshift(me.profile.id);
    hearts.who.set(p.id, list);
  }
}
// 하트를 켤 때 한 번 톡 튀어 올라요.
function popHeart(p) {
  const btns = [board.querySelector('[data-love="' + shown.indexOf(p) + '"]'), modal.open && modal.querySelector(".like-detail")];
  for (const b of btns) {
    if (!b) continue;
    b.classList.remove("pop");
    void b.offsetWidth;
    b.classList.add("pop");
  }
}
async function toggle(p) {
  if (demo) {
    flip(p, !loved(p));
    if (loved(p)) popHeart(p);
    localStorage.setItem("demo-hearts", JSON.stringify([...hearts.mine]));
    return paintHeart(p);
  }
  if (!canWrite()) return notify(lockedMessage());
  const on = !loved(p);
  flip(p, on);
  paintHeart(p);
  if (on) popHeart(p);
  try {
    await setLike(p.id, on);
  } catch {
    flip(p, !on);
    paintHeart(p);
    notify("하트를 저장하지 못했어요");
  }
}
// 처음 불러오는 사진은 살짝 흐렸다가 선명해져요.
board.addEventListener("load", (e) => e.target.tagName === "IMG" && e.target.classList.add("loaded"), true);
board.onclick = async (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  if (btn.dataset.open !== undefined) return showPhoto(+btn.dataset.open);
  await toggle(shown[+btn.dataset.love]);
  if (liked) render();
};
function showPhoto(i) {
  detail = (i + shown.length) % shown.length;
  const p = shown[detail];
  const imgs = imagesOf(p);
  const many = imgs.length > 1;
  const buttons =
    shown.length > 1
      ? '<div class="pager"><button class="round prev" aria-label="이전 사진">' +
        icon("chevron-left") +
        '<span>이전 사진</span></button><button class="round next" aria-label="다음 사진"><span>다음 사진</span>' +
        icon("chevron-right") +
        "</button></div>"
      : "";
  popup(
    "",
    '<div class="stage"><div class="carousel" aria-label="사진 ' + imgs.length + '장">' +
      imgs.map((_, i) => '<div class="slide"><img tabindex="0" role="button" aria-label="' + esc(p.title) + (many ? " " + (i + 1) + "번째 사진" : "") + ' 확대해서 보기" alt="' + esc(p.title) + (many ? " " + (i + 1) + "번째 사진" : "") + '"></div>').join("") +
      "</div>" +
      (many
        ? '<div class="slide-count" aria-live="polite">1 / ' + imgs.length + "</div>" +
          '<div class="dots">' + imgs.map((_, i) => '<button type="button" data-dot="' + i + '" aria-label="' + (i + 1) + '번째 사진" aria-current="' + (i === 0) + '"></button>').join("") + "</div>"
        : "") +
      buttons +
      "<!--close--></div>" +
      '<div class="details insta">' +
      '<div class="row actions"><button class="round like-detail" aria-label="좋아요" aria-pressed="' +
      loved(p) +
      '">' +
      icon("heart") +
      '<span>좋아요</span></button><button id="sharePhoto" class="round" aria-label="이 사진 링크 보내기" title="이 사진 링크 보내기">' +
      icon("link") +
      '<span>보내기</span></button><button id="download" class="round" aria-label="원본 사진 저장" title="원본 사진 저장">' +
      icon("download") +
      "<span>저장</span></button>" +
      (canManage(p)
        ? '<button id="editPhoto" class="round admin-tool" aria-label="사진 정보 수정" title="사진 정보 수정">' +
          icon("pencil") +
          '<span>수정</span></button><button id="deletePhoto" class="round admin-tool danger" aria-label="사진 삭제" title="사진 삭제">' +
          icon("trash-2") +
          "<span>삭제</span></button>"
        : "") +
      "</div>" +
      '<div class="likes">' + likesLine(p) + "</div>" +
      '<div class="info"><h2>' +
      esc(p.title) +
      "</h2><p>" +
      esc(
        [dateLabel(p), p.place, categories[p.category], householdLabel(p)]
          .filter(Boolean)
          .join(" · "),
      ) +
      "</p>" +
      (p.people ? "<p>" + esc(p.people) + "</p>" : "") +
      (demo
        ? ""
        : '<p class="byline">올린 사람 · ' +
          (p.uploaded_by ? esc(profileName(p.uploaded_by) ?? "알 수 없음") : '<span class="none">기록 없음</span>') +
          "</p>") +
      '</div></div><section class="comments"><h3>댓글</h3><div class="comment-list" aria-live="polite">댓글을 불러오는 중이에요.</div>' + (canWrite() ? '<form class="comment-form" data-draft><span class="avatar" aria-hidden="true">' + esc(commentName().slice(0, 1)) + '</span><textarea name="body" maxlength="1000" required rows="1" aria-label="' + esc(commentName()) + ' 이름으로 댓글 달기" placeholder="댓글 달기…"></textarea><button class="primary" type="submit">게시</button><p class="comment-error" role="status"></p></form>' : '<p class="comment-locked">' + esc(lockedMessage()) + "</p>") + "</section>",
  );
  bindLikes();
  const section = modal.querySelector(".comments");
  const list = section.querySelector(".comment-list");
  const form = section.querySelector("form");
  // 작성자는 지금 프로필 이름으로 정해져요(서버도 다시 채웁니다). 입력칸은 글이 길어지면 늘어나요.
  const field = form?.elements.body;
  if (field) field.oninput = () => {
    field.style.height = "auto";
    field.style.height = Math.min(field.scrollHeight + 2, 160) + "px";
  };
  async function refreshComments() {
    try {
      const comments = await getComments(p.id);
      if (!section.isConnected) return;
      list.innerHTML = comments.length ? comments.map(comment => '<article class="comment"><strong>' + esc(comment.author) + '</strong><time>' + esc(new Date(comment.created_at).toLocaleDateString("ko-KR")) + '</time>' + (canRemoveComment(comment) ? '<button type="button" class="comment-delete" data-comment="' + esc(comment.id) + '" aria-label="' + esc(comment.author) + '님 댓글 삭제">삭제</button>' : '') + (!demo && !comment.profile_id ? '<span class="no-profile">프로필 기록 없음</span>' : '') + '<p>' + esc(comment.body) + '</p></article>').join("") : '<p>첫 댓글을 남겨보세요.</p>';
    } catch {
      if (section.isConnected) list.textContent = "댓글을 불러오지 못했어요. 다시 열어 주세요.";
    }
  }
  refreshComments();
  list.onclick = async (event) => {
    const btn = event.target.closest(".comment-delete");
    if (!btn || btn.disabled) return;
    if (btn.dataset.confirm !== "yes") {
      btn.dataset.confirm = "yes";
      btn.textContent = "정말 삭제";
      return;
    }
    btn.disabled = true;
    try {
      await deleteComment(btn.dataset.comment);
      await refreshComments();
      notify("댓글을 삭제했어요");
    } catch (error) {
      btn.disabled = false;
      notify(error.message || "댓글을 삭제하지 못했어요");
    }
  };
  if (canManage(p)) {
    $("#editPhoto").onclick = () => editPhoto(p);
    $("#deletePhoto").onclick = () => removePhoto(p, list.querySelectorAll(".comment").length);
  }
  if (form) form.onsubmit = async event => {
    event.preventDefault();
    const name = commentName();
    const body = form.elements.body.value.trim();
    if (!name || !body) return;
    const button = form.querySelector("button");
    button.disabled = true;
    form.querySelector(".comment-error").textContent = "";
    try {
      await saveComment(p.id, name, body);
      form.elements.body.value = "";
      form.elements.body.style.height = "";
      await refreshComments();
    } catch {
      form.querySelector(".comment-error").textContent = "댓글을 저장하지 못했어요. 다시 시도해 주세요.";
    } finally { button.disabled = false; }
  };
  // 사진 넘겨 보기: 미리보기를 먼저 보이고, 지금 보는 장의 원본을 불러옵니다.
  const carousel = modal.querySelector(".carousel");
  const slides = [...carousel.querySelectorAll("img")];
  const made = [];
  const originals = new Map();
  for (const [n, im] of imgs.entries()) {
    const el = slides[n];
    if (im.src) el.src = im.src;
    else {
      im.loading ??= getFile(im).then((blob) => (im.src = URL.createObjectURL(blob)));
      im.loading.then((src) => { if (el.isConnected && !el.dataset.full) el.src = src; }).catch(() => { im.loading = null; });
    }
  }
  function original(n) {
    if (!originals.has(n))
      originals.set(n, getFile(imgs[n], true)
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          made.push(url);
          if (slides[n].isConnected) { slides[n].src = url; slides[n].dataset.full = "1"; }
          return url;
        })
        .catch(() => { if (slides[n].isConnected) slides[n].alt = "원본을 불러오지 못했습니다"; originals.delete(n); }));
    return originals.get(n);
  }
  let current = 0, settle;
  function show(n) {
    if (!carousel.isConnected || !Number.isInteger(n) || n < 0 || n >= imgs.length) return;
    current = n;
    original(n);
    if (!many) return;
    modal.querySelector(".slide-count").textContent = n + 1 + " / " + imgs.length;
    modal.querySelectorAll("[data-dot]").forEach((d) => d.setAttribute("aria-current", Number(d.dataset.dot) === n));
  }
  // 버튼·키로 넘길 때는 스크롤이 목표 장에 닿을 때까지 중간 위치를 무시해요.
  let target = null;
  carousel.addEventListener("pointerdown", () => (target = null));
  slideTo = (n) => {
    if (n < 0 || n >= imgs.length) return false;
    target = n;
    carousel.scrollTo({ left: n * carousel.clientWidth, behavior: calm() ? "auto" : "smooth" });
    show(n);
    return true;
  };
  carousel.addEventListener("scroll", () => {
    clearTimeout(settle);
    settle = setTimeout(() => {
      if (!carousel.isConnected || !carousel.clientWidth) return;
      const n = Math.min(imgs.length - 1, Math.max(0, Math.round(carousel.scrollLeft / carousel.clientWidth)));
      if (target !== null) {
        if (n !== target) return;
        target = null;
      }
      if (n !== current) show(n);
    }, 60);
  });
  modal.querySelectorAll("[data-dot]").forEach((d) => (d.onclick = () => slideTo(Number(d.dataset.dot))));
  // 사진을 톡 누르면 그 장만 화면 가득 띄워 손가락으로 확대·축소할 수 있어요.
  carousel.onclick = (e) => {
    const n = slides.indexOf(e.target);
    if (n < 0) return;
    openZoom(slides[n].src, original(n), slides[n].alt, slides[n]);
  };
  carousel.onkeydown = (e) => {
    if ((e.key !== "Enter" && e.key !== " ") || !slides.includes(e.target)) return;
    e.preventDefault();
    e.target.click();
  };
  slideAt = () => current;
  show(0);
  $("#sharePhoto").onclick = () => sharePhoto(p);
  $("#download").onclick = async () => {
    const n = current;
    const href = await original(n);
    if (!href) {
      notify("원본을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요");
      return;
    }
    const a = document.createElement("a");
    a.href = href;
    a.download = p.title + (many ? "-" + (n + 1) : "") + "." + imgs[n].ext;
    a.click();
  };
  cleanup = () => {
    clearTimeout(settle);
    made.forEach((u) => URL.revokeObjectURL(u));
    slideTo = () => false;
    slideAt = () => 0;
  };
  if (buttons) {
    // 화살표: 이 게시물의 사진을 먼저 넘기고, 끝에 닿으면 이전·다음 게시물로
    $(".prev").onclick = () => slideTo(slideAt() - 1) || showPhoto(detail - 1);
    $(".next").onclick = () => slideTo(slideAt() + 1) || showPhoto(detail + 1);
  }
  $(".like-detail").onclick = async () => {
    await toggle(p);
    if (liked && !loved(p)) {
      modal.close();
      render();
    }
  };
}
function filterDialog() {
  const select = (key, label, values) =>
    "<label>" +
    label +
    '<select name="' +
    key +
    '"><option value="">전체</option>' +
    [...new Set(values.filter(Boolean))]
      .map(
        (v) =>
          "<option " +
          (filters[key] === v ? "selected" : "") +
          ">" +
          esc(v) +
          "</option>",
      )
      .join("") +
    "</select></label>";
  popup(
    "상세 필터",
    "<form>" +
      '<label>가족<select name="household"><option value="">전체</option>' +
      photoGroupOrder.map((n) => '<option value="' + n + '"' + (filters.household === String(n) ? " selected" : "") + ">" + households[n - 1] + "</option>").join("") +
      (photos.some((p) => !groupsOf(p).length) ? '<option value="none"' + (filters.household === "none" ? " selected" : "") + ">구분 없음</option>" : "") +
      "</select></label>" +
      select(
        "year",
        "촬영 연도",
        photos
          .map((p) => p.taken?.slice(0, 4))
          .sort()
          .reverse(),
      ) +
      select("place", "장소", photos.map((p) => p.place).sort()) +
      '<div class="row"><button type="button" class="secondary" id="reset">초기화</button><button class="primary">적용하기</button></div></form>',
  );
  $("#reset").onclick = () =>
    modal.querySelectorAll("select").forEach((s) => (s.value = ""));
  $("form").onsubmit = (e) => {
    e.preventDefault();
    filters = Object.fromEntries(new FormData(e.target));
    modal.close();
    render();
  };
}
function share() {
  if (demo) {
    popup(
      "가족 초대",
      '<p>지금은 예시 사진을 둘러보는 미리보기입니다. 가족용 사진첩에서는 초대 링크 하나로 사진을 보고 올릴 수 있어요.</p><button class="primary">확인</button>',
    );
    $("dialog .primary").onclick = () => modal.close();
    return;
  }
  popup(
    "가족 초대",
    '<p>사진첩 주소를 복사해 가족에게 보내세요. 처음 열 때 필요한 가족 비밀번호는 따로 알려주세요.</p><input readonly aria-label="초대 링크" class="share"><button class="primary">' +
      icon("copy") +
      "사진첩 주소 복사</button>",
  );
  const input = $(".share");
  input.value = location.origin + location.pathname;
  input.onclick = () => input.select();
  $("dialog .primary").onclick = async () => {
    try {
      await navigator.clipboard.writeText(input.value);
      modal.close();
      notify("사진첩 주소를 복사했어요");
    } catch {
      input.select();
      $("dialog .primary").textContent = "선택된 링크를 복사해 주세요";
    }
  };
}
const types = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
// Recode only entropy symbols of a single baseline JPEG scan. Keep every
// quantized coefficient and application segment. Skip multi-picture files.
function compactJPEG(a) {
  const word = i => a[i] * 256 + a[i + 1];
  if (word(0) !== 0xffd8) return;
  const headers = [a.subarray(0, 2)], components = new Map(), tables = new Map(), blocks = [];
  let p = 2, cols, rows, width, height, mx = 1, my = 1, scan;
  while (p < a.length) {
    const start = p, marker = a[p + 1], end = p + 2 + word(p + 2);
    if (a[p] !== 255 || end > a.length || end < p + 4) return;
    p += 4;
    if (marker === 0xda) {
      if (a[p++] !== 3 || components.size !== 3 || end !== p + 9) return;
      for (let i = 0; i < 3; i++) {
        const n = components.get(a[p++]), id = a[p++];
        if (!n || !tables.has(id >> 4) || !tables.has(16 + (id & 15))) return;
        for (let j = 0; j < n; j++) blocks.push([tables.get(id >> 4), tables.get(16 + (id & 15))]);
      }
      if (a[p] || a[p + 1] !== 63 || a[p + 2]) return;
      scan = a.subarray(start, end);
      p = end;
      break;
    }
    if (marker === 0xc4) {
      while (p < end) {
        const id = a[p++], decode = [], freq = new Uint32Array(256);
        if (p + 16 > end || tables.has(id)) return;
        let index = p + 16, code = 0;
        for (let len = 1; len <= 16; len++) {
          const count = a[p++];
          if (code + count >= 2 ** len || index + count > end) return;
          for (let j = 0; j < count; j++) decode[(1 << len) + code++] = a[index++];
          code *= 2;
        }
        tables.set(id, { decode, freq });
        p = index;
      }
    } else {
      if (marker === 0xc0) {
        if (width || a[p] !== 8 || a[p + 5] !== 3 || end !== p + 15) return;
        height = word(p + 1); width = word(p + 3);
        for (let i = p + 6; i < end; i += 3) {
          const x = a[i + 1] >> 4, y = a[i + 1] & 15;
          if (!x || !y || x > 4 || y > 4) return;
          mx = Math.max(mx, x); my = Math.max(my, y);
          components.set(a[i], x * y);
        }
      } else if (marker !== 0xdb && marker !== 0xfe && !(marker >= 0xe0 && marker <= 0xef && marker !== 0xe3)) return;
      if (marker === 0xe2 && word(p) === 0x4d50) return;
      headers.push(a.subarray(start, end));
    }
    p = end;
  }
  if (!scan || !width || !height || width * height > 17000000 || blocks.length > 10) return;
  cols = Math.ceil(width / (8 * mx)); rows = Math.ceil(height / (8 * my));
  const output = new Uint8Array(a.length);
  let used = 0, pending = 0, bits = 0;
  function write(value, n) {
    pending = (pending << n) | value;
    bits += n;
    while (bits >= 8) {
      bits -= 8;
      const b = (pending >>> bits) & 255;
      output[used++] = b;
      if (b === 255) output[used++] = 0;
      if (used >= output.length) throw Error('No saving');
    }
  }
  function pass(emit) {
    let pos = p, buf = 0, left = 0;
    function read(n) {
      while (left < n) {
        const b = a[pos++];
        if (b === undefined || (b === 255 && a[pos++] !== 0)) throw Error('Unsupported scan');
        buf = (buf << 8) | b; left += 8;
      }
      left -= n;
      return (buf >>> left) & ((1 << n) - 1);
    }
    function symbol(t) {
      let key = 1, s;
      do {
        if (key >= 65536) throw Error('Invalid code');
        key = key * 2 + read(1);
        s = t.decode[key];
      } while (s === undefined);
      if (emit) write(t.codes[s], t.lengths[s]);
      else t.freq[s]++;
      const size = s & 15, value = read(size);
      if (emit) write(value, size);
      return s;
    }
    for (let m = 0; m < cols * rows; m++) {
      for (const [dc, ac] of blocks) {
        if (symbol(dc) > 11) throw Error('Invalid DC');
        for (let k = 1; k < 64;) {
          const s = symbol(ac);
          if (!s) break;
          k += (s >> 4) + 1;
          if (k > 64 || (s & 15) > 10 || (!(s & 15) && s !== 240)) throw Error('Invalid AC');
        }
      }
    }
    if (pos + 2 !== a.length || word(pos) !== 0xffd9) throw Error('Extra image data');
  }
  pass(false);
  const dht = [];
  for (const [id, t] of tables) {
    const symbols = Array.from(t.freq.keys()).filter(s => t.freq[s]);
    if (!symbols.length) return;
    const queue = symbols.map(s => ({ weight: t.freq[s], ids: [s] }));
    queue.push({ weight: 0, ids: [256] }); // Reserve all-ones padding.
    const depth = new Uint8Array(257);
    while (queue.length > 1) {
      queue.sort((a, b) => b.weight - a.weight);
      const x = queue.pop(), y = queue.pop(), ids = x.ids.concat(y.ids);
      for (const i of ids) depth[i]++;
      queue.push({ weight: x.weight + y.weight, ids });
    }
    if (Math.max(...depth) > 16) return;
    const counts = new Uint16Array(16);
    t.codes = new Uint16Array(256); t.lengths = depth;
    let code = 0, len = 0;
    for (const s of symbols.sort((a, b) => depth[a] - depth[b])) {
      code <<= depth[s] - len; len = depth[s];
      t.codes[s] = code++;
      if (++counts[len - 1] > 255) return;
    }
    dht.push(id, ...counts, ...symbols);
  }
  pass(true);
  if (bits) write((1 << (8 - bits)) - 1, 8 - bits);
  const size = dht.length + 2;
  return new Blob([...headers, Uint8Array.of(255,196,size >> 8,size & 255,...dht), scan, output.subarray(0, used), Uint8Array.of(255,217)], { type: 'image/jpeg' });
}

// Repack PNG scanlines without converting colors or dropping ancillary chunks.
async function compactPNG(a) {
  const v = new DataView(a.buffer);
  if (v.getUint32(0) !== 0x89504e47 || v.getUint32(4) !== 0x0d0a1a0a) return;
  let start, stop, done = false;
  const parts = [];
  for (let i = 8; i < a.length;) {
    const n = v.getUint32(i), type = v.getUint32(i + 4), end = i + 12 + n;
    if (end > a.length || type === 0x6163544c) return;
    if (type === 0x49444154) {
      if (stop && stop !== i) return;
      start ??= i; stop = end;
      parts.push(a.subarray(i + 8, end - 4));
    }
    if (type === 0x49454e44) done = end === a.length;
    i = end;
  }
  if (!start || !done) return;
  let total = 0;
  const stream = new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))
    .pipeThrough(new TransformStream({ transform(chunk, controller) {
      total += chunk.length;
      if (total > 72000000) throw Error('Large image');
      controller.enqueue(chunk);
    }})).pipeThrough(new CompressionStream('deflate'));
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  if (data.length + 12 >= stop - start) return;
  const chunk = new Uint8Array(data.length + 12), view = new DataView(chunk.buffer);
  view.setUint32(0, data.length); view.setUint32(4, 0x49444154); chunk.set(data, 8);
  let crc = -1;
  for (let i = 4; i < chunk.length - 4; i++) {
    crc ^= chunk[i];
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  view.setUint32(chunk.length - 4, ~crc);
  return new Blob([a.subarray(0, start), chunk, a.subarray(stop)], { type: 'image/png' });
}

async function optimizePhoto(file, original) {
  const { width, height } = original;
  if (file.type === 'image/webp' || width * height > 17000000 || width > 8192) return file;
  let decoded, canvas;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = file.type === 'image/jpeg' ? compactJPEG(bytes) : await compactPNG(bytes);
    if (!result || !result.size || result.size >= file.size) return file;
    decoded = await createImageBitmap(result);
    if (width !== decoded.width || height !== decoded.height) return file;
    canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = Math.min(128, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    function strip(img, y, h) {
      ctx.clearRect(0, 0, width, h);
      ctx.drawImage(img, 0, y, width, h, 0, 0, width, h);
      return new Uint32Array(ctx.getImageData(0, 0, width, h).data.buffer);
    }
    for (let y = 0; y < height; y += 128) {
      const h = Math.min(128, height - y), a = strip(original, y, h), b = strip(decoded, y, h);
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return file;
    }
    if (ctx.isContextLost?.()) return file;
    return new File([result], file.name, { type: file.type, lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    decoded?.close();
    if (canvas) canvas.width = canvas.height = 0;
  }
}

async function prepare(file) {
  const image = await createImageBitmap(file);
  const ratio = image.height / image.width;
  if (ratio < 0.05 || ratio > 20) {
    image.close();
    throw Error("사진의 가로세로 비율을 확인해 주세요.");
  }
  const scale = Math.min(1, 960 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const optimized = await optimizePhoto(file, image);
  image.close();
  const preview = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.86),
  );
  if (!preview) throw Error("사진 변환 실패");
  return { preview, ratio, optimized };
}
function upload() {
  popup(
    "사진 올리기",
    '<form data-draft><input type="file" hidden id="files" accept="image/jpeg,image/png,image/webp" multiple><button type="button" class="drop">' +
      icon("image-plus") +
      "사진 고르기<small>한 번에 20장까지 올릴 수 있어요</small></button>" +
      '<label>제목<input name="title" autocomplete="off" maxlength="80" placeholder="예) 제주에서 보낸 여름"></label>' +
      householdPicker([me.profile?.household || Number(filters.household)].filter(Boolean)) +
      '<div class="row"><label>분류<select name="category">' +
      categories
        .slice(1)
        .map(
          (c, i) =>
            '<option value="' +
            (i + 1) +
            '" ' +
            ((category || 4) === i + 1 ? "selected" : "") +
            ">" +
            c +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      '<label>촬영일<input name="taken" autocomplete="off" placeholder="예) 2025" maxlength="10" inputmode="text"></label></div>' +
      '<label>장소<input name="place" autocomplete="off" placeholder="어디에서 찍었나요?" maxlength="80"></label>' +
      (demo
        ? "<small>미리보기에서는 이 브라우저에만 저장됩니다.</small>"
        : "<small>원본과 촬영 정보가 초대받은 가족에게 공유됩니다.</small>") +
      '<div class="error" role="alert"></div><button class="primary" id="save">올리기</button></form>',
  );
  const fileInput = $("#files"),
    drop = $(".drop"),
    error = $(".error"),
    save = $("#save");
  let files = [],
    urls = [];
  cleanup = () => urls.forEach((u) => URL.revokeObjectURL(u));
  function choose(list) {
    if (!list.length || busy) return;
    if (
      [...list].some(
        (f) => !types[f.type] || f.size > 20 * 1024 * 1024 || !f.size,
      )
    ) {
      error.textContent = "20MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요.";
      return;
    }
    if (list.length > 20) {
      error.textContent = "한 게시물에는 20장까지 올릴 수 있어요.";
      return;
    }
    cleanup();
    files = [...list];
    urls = files.slice(0, 5).map((f) => URL.createObjectURL(f));
    drop.innerHTML =
      '<span class="thumbs">' +
      urls.map((u) => '<img alt="" src="' + u + '">').join("") +
      "</span>" +
      (files.length > 1 ? files.length + "장을 한 게시물로 올려요 · 다시 선택<small>왼쪽부터 순서대로, 첫 장이 표지예요</small>" : "1장 선택됨 · 다시 선택");
    save.textContent = files.length > 1 ? files.length + "장 올리기" : "올리기";
    error.textContent = "";
  }
  exclusiveAll(modal.querySelector("form"));
  drop.onclick = () => fileInput.click();
  fileInput.onchange = () => choose(fileInput.files);
  drop.ondragover = (e) => e.preventDefault();
  drop.ondrop = (e) => {
    e.preventDefault();
    choose(e.dataTransfer.files);
  };
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const form = e.target;
    const data = Object.fromEntries(new FormData(form));
    const groups = pickedGroups(form);
    const date = data.taken.trim();
    if (!files.length) {
      error.textContent = "먼저 사진을 선택해 주세요.";
      modal.querySelector(".drop").focus();
      return;
    }
    if (!groups.length) {
      error.textContent = "가족을 하나 이상 골라 주세요.";
      return;
    }
    if (!validDate(date)) {
      error.textContent =
        "촬영일을 연도 또는 2025-05-08 형식으로 입력해 주세요.";
      modal.querySelector("[name=taken]").focus();
      return;
    }
    error.textContent = "";
    busy = true;
    const controls = modal.querySelectorAll("button,input,select");
    controls.forEach((el) => (el.disabled = true));
    const count = files.length;
    try {
      const items = [];
      for (const [n, file] of files.entries()) {
        save.textContent = "사진 준비 중 " + (n + 1) + " / " + count;
        const { preview, ratio, optimized } = await prepare(file);
        items.push({ file: optimized, preview, ratio, ext: types[file.type] });
      }
      const title =
        data.title.trim() ||
        files[0].name.replace(/\.[^.]+$/, "").slice(0, 80) ||
        "우리 가족";
      await savePost(
        {
          title,
          category: Number(data.category),
          households: groups,
          taken: date,
          place: data.place.trim(),
          people: "",
        },
        items,
        (n, total) => (save.textContent = "올리는 중 " + n + " / " + total),
      );
      const saved = items.reduce((sum, item, i) => sum + files[i].size - item.file.size, 0);
      files = [];
      modal.close();
      await load();
      const message = count > 1 ? count + "장을 한 게시물로 올렸어요" : "사진을 올렸어요";
      const saving = saved >= 1e6 ? (saved / 1e6).toFixed(2) + " MB" : saved >= 1000 ? (saved / 1000).toFixed(1) + " KB" : saved + " B";
      notify(message + (saved ? " · 무손실 압축으로 " + saving + " 절약" : " · 원본 유지"));
      if (!document.body.classList.contains("entry")) confetti();
    } catch {
      error.textContent =
        "저장하지 못했어요. 사진 형식이나 저장 공간, 연결 상태를 확인해 주세요.";
      save.textContent = "다시 시도";
    } finally {
      busy = false;
      controls.forEach((el) => (el.disabled = false));
    }
  };
}
// ---------- 컨페티 ----------
// 사진을 다 올리면 화면 아래 양쪽에서 색종이·하트·작은 폴라로이드가 터져요. '동작 줄이기'를 켠 분께는 보이지 않아요.
function confetti() {
  if (calm()) return;
  document.querySelector("#confetti")?.remove();
  const canvas = document.createElement("canvas");
  const c = canvas.getContext("2d");
  if (!c) return;
  canvas.id = "confetti";
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);
  const w = innerWidth,
    h = innerHeight,
    dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const rand = (a, b) => a + Math.random() * (b - a);
  const colors = ["#e5483b", "#f6b73c", "#7fae7a", "#6fb1d6", "#f29bb0", "#a06f52"];
  const kinds = ["paper", "paper", "paper", "dot", "heart", "photo"];
  const reach = Math.sqrt(h * 1500); // 화면 높이의 3/4쯤까지 솟는 속도
  const bits = Array.from({ length: Math.min(170, 90 + w / 10) }, (_, i) => {
    const left = i % 2 === 0;
    const angle = rand(0.95, 1.5);
    const speed = reach * rand(0.55, 1.08);
    return {
      x: left ? -8 : w + 8,
      y: h * 0.92,
      vx: Math.cos(angle) * speed * (left ? 1 : -1) * Math.min(1.5, Math.max(0.8, w / 480)),
      vy: -Math.sin(angle) * speed,
      wait: i % 4 < 2 ? rand(0, 0.08) : rand(0.28, 0.4), // 두 번에 나눠 펑, 펑
      turn: rand(0, 6.3),
      spin: rand(-7, 7),
      flip: rand(0, 6.3),
      flap: rand(5, 11),
      size: rand(7, 12),
      color: colors[i % colors.length],
      kind: kinds[Math.floor(Math.random() * kinds.length)],
    };
  });
  const draw = {
    paper: (s) => c.fillRect(-s / 2, -s * 0.32, s, s * 0.64),
    dot: (s) => (c.beginPath(), c.arc(0, 0, s * 0.38, 0, 7), c.fill()),
    heart: (s) => {
      c.beginPath();
      c.moveTo(0, s * 0.6);
      c.bezierCurveTo(-s * 1.1, -s * 0.15, -s * 0.5, -s * 0.85, 0, -s * 0.25);
      c.bezierCurveTo(s * 0.5, -s * 0.85, s * 1.1, -s * 0.15, 0, s * 0.6);
      c.fill();
    },
    photo: (s) => {
      const color = c.fillStyle;
      c.fillStyle = "#fffdf8";
      c.strokeStyle = "#cbbda9";
      c.lineWidth = 0.8;
      c.beginPath();
      c.rect(-s * 0.75, -s * 0.9, s * 1.5, s * 1.8);
      c.fill();
      c.stroke();
      c.fillStyle = color;
      c.fillRect(-s * 0.57, -s * 0.72, s * 1.14, s * 1.08);
    },
  };
  const life = 3.4;
  let last = performance.now(),
    age = 0;
  requestAnimationFrame(function frame(now) {
    const dt = Math.min(0.04, Math.max(0, (now - last) / 1000));
    last = now;
    age += dt;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    c.globalAlpha = Math.min(1, Math.max(0, (life - age) / 0.6));
    for (const b of bits) {
      if (age < b.wait) continue;
      b.vx *= 1 - 0.9 * dt;
      b.vy = Math.min(b.vy + 950 * dt, 260); // 종이처럼 천천히 떨어지게
      b.x += (b.vx + Math.sin(age * 3 + b.flip) * 22) * dt;
      b.y += b.vy * dt;
      b.turn += b.spin * dt;
      b.flip += b.flap * dt;
      c.save();
      c.translate(b.x, b.y);
      c.rotate(b.kind === "heart" || b.kind === "photo" ? Math.sin(b.turn) * 0.6 : b.turn);
      if (b.kind === "paper") c.scale(1, Math.cos(b.flip));
      c.fillStyle = b.kind === "heart" ? "#e5483b" : b.color;
      draw[b.kind](b.size);
      c.restore();
    }
    if (age < life) requestAnimationFrame(frame);
    else canvas.remove();
  });
}
function adminDialog() {
  popup(
    "관리자 로그인",
    '<form><p class="hint">관리자는 사진 정보를 고치고, 사진과 댓글을 지울 수 있어요.</p>' +
      '<label>이메일<input name="email" type="email" required autocomplete="username" autocapitalize="none" spellcheck="false"></label>' +
      '<label>비밀번호<input name="password" type="password" required autocomplete="current-password"></label>' +
      '<div class="error" role="alert"></div><button class="primary">로그인</button></form>',
  );
  const form = modal.querySelector("form");
  form.elements.email.focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    const button = form.querySelector(".primary");
    button.disabled = true;
    button.textContent = "확인 중…";
    form.querySelector(".error").textContent = "";
    try {
      await adminLogin(form.elements.email.value.trim(), form.elements.password.value);
    } catch (error) {
      form.querySelector(".error").textContent =
        error.message || "로그인하지 못했어요. 다시 시도해 주세요.";
      button.disabled = false;
      button.textContent = "로그인";
      form.elements.password.select();
    } finally {
      busy = false;
    }
  };
}
// ---------- 헤더의 내 이름 버튼과 메뉴 ----------
// 지금 누구로 들어와 있는지 늘 보이고, 초대·이름 바꾸기·관리자·로그아웃을 한곳에 모읍니다.
function meState() {
  const who = me.profile || me.pending;
  if (demo) return { name: "예시 모드", initial: "예", line: "예시 사진을 둘러보는 중이에요" };
  if (!who) return { name: "프로필 없음", initial: "?", line: "" };
  const group = households[who.household - 1];
  return {
    name: who.name,
    initial: [...who.name][0],
    line: me.pending ? "승인 대기 중 · 기기 번호 " + (me.pending.ticket || "") : group + (admin ? " · 관리자 모드" : ""),
  };
}
function paintMe() {
  const btn = $("#me");
  const st = meState();
  btn.querySelector(".avatar").textContent = st.initial;
  btn.querySelector(".me-name").textContent = st.name;
  btn.classList.toggle("pending", !!me.pending);
  btn.classList.toggle("admin", admin);
  btn.setAttribute("aria-label", "내 메뉴 · " + st.name + (me.pending ? " (승인 대기)" : "") + (admin ? " (관리자)" : ""));
}
function meMenu(show) {
  const menu = $("#meMenu");
  const was = !menu.hidden;
  menu.hidden = !show;
  $("#me").setAttribute("aria-expanded", show);
  if (!show) return void (was && releaseBack());
  if (!was) holdBack(() => meMenu(false));
  const st = meState();
  const item = (act, ico, label, cls = "") =>
    '<button type="button" role="menuitem" data-act="' + act + '"' + (cls ? ' class="' + cls + '"' : "") + ">" + icon(ico) + "<span>" + label + "</span></button>";
  menu.innerHTML =
    '<div class="me-head"><span class="avatar big' + (me.pending ? " pending" : "") + '" aria-hidden="true">' + esc(st.initial) + "</span><div><b>" + esc(st.name) + "</b>" +
    (st.line ? "<small>" + esc(st.line) + "</small>" : "") + "</div></div>" +
    item("invite", "link", "가족 초대") +
    (demo
      ? ""
      : item("switch", "arrow-left-right", "다른 이름으로 바꾸기") +
        "<hr>" +
        (admin
          ? item("profiles", "shield-check", "프로필 관리 · 저장 공간") + item("adminOff", "lock-keyhole", "관리자 모드 끄기")
          : item("adminLogin", "shield-check", "관리자 로그인")) +
        "<hr>" +
        item("logout", "log-out", "이 기기에서 로그아웃", "danger"));
  // 휴대폰에서는 버튼이 왼쪽에 있어 메뉴가 화면 밖으로 나가지 않게 옆으로 밀어 줍니다.
  menu.style.right = "0px";
  const r = menu.getBoundingClientRect(), pad = 12;
  const shift = r.left < pad ? pad - r.left : r.right > innerWidth - pad ? innerWidth - pad - r.right : 0;
  if (shift) menu.style.right = -shift + "px";
  menu.querySelector("button")?.focus();
}
function meAction(act, btn) {
  if (act === "logout" && btn.dataset.confirm !== "yes") {
    // 실수로 누르면 비밀번호를 다시 넣어야 하니 한 번 더 확인합니다.
    btn.dataset.confirm = "yes";
    btn.querySelector("span").textContent = "한 번 더 누르면 로그아웃돼요";
    return;
  }
  meMenu(false);
  if (act === "invite") share();
  if (act === "switch") switchProfile();
  if (act === "profiles") profileAdmin();
  if (act === "adminOff") adminLogout();
  if (act === "adminLogin") adminDialog();
  if (act === "logout") lockAlbum();
}
function editPhoto(p) {
  popup(
    "사진 정보 수정",
    '<form data-draft><label>제목<input name="title" autocomplete="off" maxlength="80" required value="' +
      esc(p.title) +
      '"></label>' +
      householdPicker(groupsOf(p)) +
      '<div class="row"><label>분류<select name="category">' +
      categories
        .slice(1)
        .map(
          (c, i) =>
            '<option value="' +
            (i + 1) +
            '" ' +
            (p.category === i + 1 ? "selected" : "") +
            ">" +
            c +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      '<label>촬영일<input name="taken" autocomplete="off" placeholder="예) 2025" maxlength="10" value="' +
      esc(p.taken) +
      '"></label></div>' +
      '<label>장소<input name="place" autocomplete="off" maxlength="80" value="' +
      esc(p.place) +
      '"></label>' +
      '<div class="error" role="alert"></div><div class="row actions-row"><button type="button" class="secondary" id="back">취소</button><button class="primary">저장</button></div></form>',
  );
  const form = modal.querySelector("form");
  const error = form.querySelector(".error");
  $("#back").onclick = () => showPhoto(shown.indexOf(p));
  exclusiveAll(form);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(form));
    const picked = pickedGroups(form);
    const fields = {
      title: data.title.trim(),
      category: Number(data.category),
      households: picked.length ? picked : null,
      taken: data.taken.trim(),
      place: data.place.trim(),
    };
    if (!fields.title) return (error.textContent = "제목을 입력해 주세요.");
    if (!validDate(fields.taken)) {
      error.textContent = "촬영일을 연도 또는 2025-05-08 형식으로 입력해 주세요.";
      form.elements.taken.focus();
      return;
    }
    busy = true;
    const controls = form.querySelectorAll("button,input,select");
    controls.forEach((el) => (el.disabled = true));
    error.textContent = "";
    try {
      const saved = await updatePhoto(p.id, fields);
      Object.assign(p, fields, saved, { src: p.src, loading: p.loading });
      busy = false;
      render();
      const index = shown.indexOf(p);
      if (index >= 0) showPhoto(index);
      else modal.close();
      notify("사진 정보를 고쳤어요");
    } catch (err) {
      error.textContent = err.message || "저장하지 못했어요. 다시 시도해 주세요.";
      controls.forEach((el) => (el.disabled = false));
    } finally {
      busy = false;
    }
  };
}
function removePhoto(p, commentCount) {
  popup(
    "사진 삭제",
    "<p>‘" +
      esc(p.title) +
      "’ 사진" +
      (commentCount ? "과 댓글 " + commentCount + "개를" : "을") +
      " 사진첩에서 지울까요? 원본 파일도 함께 지워지며 되돌릴 수 없어요.</p>" +
      '<div class="error" role="alert"></div><div class="row actions-row"><button type="button" class="secondary" id="back">취소</button><button class="primary danger" id="confirmDelete">삭제</button></div>',
  );
  $("#back").onclick = () => showPhoto(shown.indexOf(p));
  $("#confirmDelete").onclick = async () => {
    if (busy) return;
    busy = true;
    const buttons = modal.querySelectorAll("button");
    buttons.forEach((el) => (el.disabled = true));
    $("#confirmDelete").textContent = "지우는 중…";
    try {
      await deletePhoto(p);
      photos = photos.filter((item) => item !== p);
      hearts.mine.delete(p.id);
      hearts.counts.delete(p.id);
      hearts.who.delete(p.id);
      if (p.src?.startsWith("blob:")) URL.revokeObjectURL(p.src);
      busy = false;
      modal.close();
      render();
      notify("사진을 삭제했어요");
    } catch (err) {
      modal.querySelector(".error").textContent =
        err.message || "삭제하지 못했어요. 다시 시도해 주세요.";
      buttons.forEach((el) => (el.disabled = false));
      $("#confirmDelete").textContent = "다시 시도";
    } finally {
      busy = false;
    }
  };
}
// ---------- 개인 프로필 ----------
// 프로필은 '누가 올렸는지 구분하는 이름표'예요. 열람은 여전히 공용 비밀번호로 정해집니다.
function entryPanel(inner) {
  cleanup();
  document.body.classList.remove("loading");
  document.body.classList.add("entry");
  document.querySelectorAll(".head>*:not(#home),.toolbar").forEach((el) => (el.hidden = true));
  $("#pending").hidden = true;
  board.replaceChildren();
  empty.hidden = false;
  empty.innerHTML =
    '<div class="entry-panel profile-panel">' +
    '<h1 class="archive-title">임가(任家)의 기록</h1>' + inner + "</div>";
  return empty.querySelector(".entry-panel");
}
function profileChooser(state = { stage: "start" }) {
  const back = '<button type="button" class="text-button" data-back>← 뒤로</button>';
  if (state.stage === "start") {
    const panel = entryPanel(
      "<h3>누구신가요?</h3><p>사진과 댓글을 누가 남겼는지 알 수 있게 내 이름을 골라 주세요.</p>" +
        '<div class="choices">' +
        '<button type="button" class="choice" data-mode="first"><b>처음이에요</b><small>이 폰에서 처음 들어왔어요</small></button>' +
        '<button type="button" class="choice" data-mode="existing"><b>이미 프로필이 있어요</b><small>다른 폰에서 쓰던 내 이름이 있어요</small></button>' +
        "</div>",
    );
    panel.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => profileChooser({ stage: "household", mode: b.dataset.mode })));
    return;
  }
  if (state.stage === "household") {
    const panel = entryPanel(
      "<h3>어느 가족이세요?</h3><p>" + (state.mode === "first" ? "내 이름이 있는 곳을 골라 주세요." : "내 프로필이 있는 곳을 골라 주세요.") + "</p>" +
        '<div class="households">' + householdOrder.map((n) => '<button type="button" class="choice' + (n === 5 ? " elder" : "") + '" data-h="' + n + '"><b>' + households[n - 1] + "</b></button>").join("") + "</div>" + back,
    );
    panel.querySelectorAll("[data-h]").forEach((b) => (b.onclick = () => profileChooser({ ...state, stage: "roster", household: +b.dataset.h })));
    panel.querySelector("[data-back]").onclick = () => profileChooser();
    return;
  }
  if (state.stage === "roster") {
    const panel = entryPanel("<h3>" + households[state.household - 1] + "</h3><p>명단을 불러오는 중이에요…</p>");
    getRoster(state.household)
      .then((roster) => rosterStage(state, roster))
      .catch(() => {
        panel.querySelector("p").textContent = "명단을 불러오지 못했어요.";
        panel.insertAdjacentHTML("beforeend", back);
        panel.querySelector("[data-back]").onclick = () => profileChooser({ ...state, stage: "household" });
      });
  }
}
function rosterMeta(r) {
  const when = new Date(r.created_at).toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
  const who = r.seeded ? "기본 명단" : r.self_created ? "본인이 추가 · " + when : (r.creator ? r.creator + "님이 추가 · " : "추가 · ") + when;
  return who + (r.in_use ? " · 다른 기기에서 사용 중" : "");
}
function rosterStage(state, roster) {
  const first = state.mode === "first";
  const panel = entryPanel(
    "<h3>" + households[state.household - 1] + " 명단</h3>" +
      "<p>내 이름을 골라 주세요. " + (first ? "명단에 없을 때만 아래에서 이름을 추가해 주세요." : "이름을 고르면 관리자에게 승인 요청이 가요. 승인 전에는 사진 올리기·댓글·하트가 잠겨요.") + "</p>" +
      '<ul class="roster">' +
      (roster.length
        ? roster.map((r, i) => '<li><button type="button" class="person" data-i="' + i + '"><b>' + esc(r.name) + "</b><small>" + esc(rosterMeta(r)) + "</small></button></li>").join("")
        : '<li class="empty-roster">아직 이름이 없어요.</li>') +
      "</ul>" +
      (first
        ? '<form class="add-name" hidden><label>내 이름<input name="name" maxlength="20" required autocomplete="off" placeholder="예) 큰이모"></label><div class="error" role="alert"></div><button class="primary">이 이름으로 시작하기</button></form>' +
          '<button type="button" class="secondary add-toggle">+ 내 이름 추가</button>'
        : "") +
      '<label class="remember"><input type="checkbox" name="keep" checked><span>내 이름 기억하기<small>다음부터 이름을 다시 고르지 않아요</small></span></label>' +
      '<button type="button" class="text-button" data-back>← 다시 고르기</button>',
  );
  const keep = () => panel.querySelector("[name=keep]").checked;
  panel.querySelector("[data-back]").onclick = () => profileChooser({ ...state, stage: "household" });
  panel.querySelectorAll(".person").forEach((b) => (b.onclick = () => confirmPerson(state, roster[+b.dataset.i], keep())));
  if (!first) return;
  const form = panel.querySelector(".add-name");
  const toggleBtn = panel.querySelector(".add-toggle");
  toggleBtn.onclick = () => {
    form.hidden = false;
    toggleBtn.hidden = true;
    form.elements.name.focus();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const name = form.elements.name.value.trim().replace(/\s+/g, " ");
    const error = form.querySelector(".error");
    const same = roster.findIndex((r) => nameKey(r.name) === nameKey(name));
    if (same >= 0) return duplicate(panel, error, same);
    const button = form.querySelector(".primary");
    button.disabled = true;
    try {
      await chooseProfile("create", { household: state.household, name }, keep());
      location.reload();
    } catch (err) {
      button.disabled = false;
      if (err.exists) {
        // 그사이 누가 같은 이름을 만들었을 수 있으니 명단을 새로 불러옵니다.
        const fresh = await getRoster(state.household).catch(() => roster);
        rosterStage(state, fresh);
        const again = fresh.findIndex((r) => nameKey(r.name) === nameKey(name));
        return duplicate(empty.querySelector(".entry-panel"), null, again);
      }
      error.textContent = err.message;
    }
  };
}
function duplicate(panel, error, index) {
  const message = "이미 있어요. 목록에서 골라 주세요.";
  if (error) error.textContent = message;
  else notify(message);
  const target = panel.querySelector('.person[data-i="' + index + '"]');
  if (!target) return;
  target.classList.add("highlight");
  target.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" });
}
function confirmPerson(state, person, keep) {
  const first = state.mode === "first";
  const needsApproval = !first || person.in_use;
  const panel = entryPanel(
    "<h3>‘" + esc(person.name) + "’ 님이 맞나요?</h3>" +
      "<p>" + households[state.household - 1] + " · " + esc(rosterMeta(person)) + "</p>" +
      (needsApproval
        ? '<p class="notice">' + (first ? "이 이름은 이미 다른 기기에서 쓰고 있어요. 본인이 맞으면 " : "") +
          "관리자에게 승인 요청을 보내요. 관리자가 승인하면 바로 쓸 수 있고, 그 전에는 사진을 보기만 할 수 있어요.</p>"
        : "") +
      '<div class="error" role="alert"></div>' +
      '<button type="button" class="primary" data-yes>' + (needsApproval ? "승인 요청 보내기" : "네, 저예요") + "</button>" +
      '<button type="button" class="text-button" data-back>← 다시 고르기</button>',
  );
  panel.querySelector("[data-back]").onclick = () => profileChooser({ ...state, stage: "roster" });
  const yes = panel.querySelector("[data-yes]");
  yes.onclick = async () => {
    yes.disabled = true;
    try {
      await chooseProfile(first ? "claim" : "request", person, keep);
      location.reload();
    } catch (err) {
      yes.disabled = false;
      panel.querySelector(".error").textContent = err.message;
    }
  };
}
function continueScreen() {
  const panel = entryPanel(
    "<h3>‘" + esc(me.profile.name) + "’ 님으로 계속할까요?</h3><p>" + households[me.profile.household - 1] + " · 이 폰에 연결된 프로필이에요.</p>" +
      '<button type="button" class="primary" data-yes>네, 저예요</button>' +
      '<button type="button" class="secondary wide-button" data-no>다른 사람이에요</button>',
  );
  panel.querySelector("[data-yes]").onclick = () => {
    continueAsMe();
    me.askContinue = false;
    load();
  };
  panel.querySelector("[data-no]").onclick = switchProfile;
}
async function switchProfile() {
  try {
    await forgetProfile();
  } finally {
    location.reload();
  }
}
let approvalTimer = 0;
function pendingBar() {
  const bar = $("#pending");
  bar.hidden = demo || !me.pending;
  clearInterval(approvalTimer);
  if (bar.hidden) return;
  bar.innerHTML =
    "<p><b>‘" + esc(me.pending.name) + "’ 프로필 승인 대기 중</b>관리자가 승인하면 자동으로 사진 올리기·댓글·하트가 열려요. 이 화면을 그대로 두셔도 돼요." +
    ' <span class="pending-ticket">기기 번호 <span class="ticket">' + esc(me.pending.ticket || "") + "</span></span></p>" +
    '<button type="button" class="text-button" id="pendingSwitch">다른 이름 고르기</button>';
  bar.querySelector("#pendingSwitch").onclick = switchProfile;
  // 10초마다, 그리고 앱으로 돌아올 때마다 승인됐는지 조용히 확인해요.
  let checking = false;
  const check = async () => {
    if (checking || document.hidden || !me.pending) return;
    checking = true;
    try {
      const state = await checkApproval();
      if (state === "approved") {
        clearInterval(approvalTimer);
        sessionStorage.setItem("yims-family:approved", me.pending.name);
        location.reload();
      } else if (state === "gone") {
        clearInterval(approvalTimer);
        location.reload();
      }
    } finally {
      checking = false;
    }
  };
  approvalTimer = setInterval(check, 10000);
  document.onvisibilitychange = check;
}
function storageMeter(bytes) {
  const limit = 1_000_000_000; // Album estimate, excluding other projects sharing the plan
  const refresh = '<button type="button" class="text-button" id="refreshStorage">새로고침</button>';
  if (!Number.isSafeInteger(bytes) || bytes < 0) return '<p>저장 용량을 확인할 수 없어요. ' + refresh + '</p>';
  const percent = bytes / limit * 100;
  const mb = n => (n / 1e6).toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + ' MB';
  const status = bytes > limit ? mb(bytes - limit) + ' 초과' : '약 ' + mb(limit - bytes) + ' 남음';
  const color = percent >= 95 ? '#ae3b2e' : percent >= 80 ? '#a25e16' : '#516952';
  return '<section aria-label="사진 저장 용량" style="margin:16px 0;padding:16px;border-radius:14px;background:rgba(133,107,69,.08);line-height:1.5">' +
    '<div style="display:flex;align-items:center;justify-content:space-between"><b>사진 저장 공간</b>' + refresh + '</div>' +
    '<strong style="display:block;margin-top:8px;font-size:20px;color:' + color + '">' + status + '</strong>' +
    '<div role="meter" aria-label="앨범 사용률" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.min(100, percent).toFixed(2) + '" style="height:8px;margin:10px 0;border-radius:8px;background:rgba(100,80,56,.15);overflow:hidden">' +
    '<div style="height:100%;border-radius:inherit;background:' + color + ';width:' + Math.min(100, percent) + '%"></div></div>' +
    '<small>' + mb(bytes) + ' / 1 GB 사용 · ' + percent.toFixed(1) + '%</small>' +
    '<small style="display:block;margin-top:6px">원본과 미리보기 합계 기준이에요. 다른 프로젝트와 1 GB를 공유해 실제 남은 공간은 더 적을 수 있어요.</small></section>';
}
async function profileAdmin(flash = "") {
  const wasAt = modal.classList.contains("wide") ? modal.querySelector(".sheet-body")?.scrollTop || 0 : 0;
  popup("프로필 관리 · 저장 공간", '<p class="hint">불러오는 중이에요…</p>', "wide");
  let data;
  try {
    data = await adminOverview();
  } catch {
    modal.querySelector(".hint").textContent = "불러오지 못했어요. 관리자 로그인을 확인해 주세요.";
    return;
  }
  if (!modal.open) return;
  const time = (v) => new Date(v).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
  const pending = data.pending.length
    ? data.pending.map((d) =>
        '<li class="admin-row"><div><b>' + esc(d.name) + ' <span class="ticket">' + esc(d.ticket) + "</span></b> <small>" + households[d.household - 1] + " · 기기 번호 " + esc(d.ticket) + "</small><small>" +
        esc(d.label || "기기") + " · " + time(d.requested_at) + " 요청" +
        '</small></div><div class="row"><button class="primary small" data-approve="' + d.device + '" data-ticket="' + esc(d.ticket) + '" data-name="' + esc(d.name) + '">승인</button>' +
        '<button class="secondary small" data-reject="' + d.device + '">거절</button></div></li>').join("")
    : '<li class="admin-empty">승인 대기 중인 기기가 없어요.</li>';
  const groups = householdOrder.map((n) => {
    const h = households[n - 1];
    const people = data.profiles.filter((p) => p.household === n);
    if (!people.length) return "";
    return "<h4>" + h + "</h4><ul>" + people.map((p) =>
      '<li class="admin-row' + (p.active ? "" : " inactive") + '"><div><b>' + esc(p.name) + "</b>" + (p.active ? "" : " <small>비활성</small>") +
      "<small>" + (p.seeded ? "기본 명단" : "직접 추가 · " + time(p.created_at)) + " · 연결된 기기 " + p.devices.length + "대</small>" +
      p.devices.map((d) => '<small class="device">' + esc(d.label || "기기") + " · 마지막 접속 " + time(d.last_seen_at) +
        ' <button class="text-button danger" data-disconnect="' + d.device + '">연결 끊기</button></small>').join("") +
      '</div><button class="secondary small" data-active="' + p.id + '" data-on="' + !p.active + '">' + (p.active ? "비활성화" : "다시 사용") + "</button></li>").join("") + "</ul>";
  }).join("");
  modal.querySelector(".hint").outerHTML =
    storageMeter(data.storage_bytes) +
    (flash ? '<div class="code-box">' + flash + "</div>" : "") +
    "<h3>승인 대기</h3><ul>" + pending + "</ul><h3>가족 프로필</h3>" + groups;
  // 승인·비활성화 뒤 다시 그려도 보던 자리를 지켜요. 새로 알릴 내용이 있으면 맨 위를 보여 줍니다.
  if (wasAt && !flash) modal.querySelector(".sheet-body").scrollTop = wasAt;
  modal.querySelector("#refreshStorage").onclick = () => profileAdmin();
  const act = async (btn, fn, message) => {
    if (btn.dataset.confirm !== "yes" && btn.dataset.risky) {
      btn.dataset.confirm = "yes";
      btn.textContent = "한 번 더 누르면 " + btn.textContent;
      return;
    }
    btn.disabled = true;
    try {
      const out = await fn();
      if (message) notify(message);
      profileAdmin(typeof out === "string" ? out : "");
    } catch {
      btn.disabled = false;
      notify("처리하지 못했어요. 다시 시도해 주세요.");
    }
  };
  // 승인 한 번이면 끝: 그 기기가 바로 그 이름으로 열려요(접속자 화면은 몇 초 안에 알아서 바뀜).
  modal.querySelectorAll("[data-approve]").forEach((b) => (b.onclick = () => act(b, () => adminApprove(b.dataset.approve).then(() => {}), "‘" + b.dataset.name + "’ 님 기기를 승인했어요")));
  modal.querySelectorAll("[data-reject]").forEach((b) => { b.dataset.risky = "1"; b.onclick = () => act(b, () => adminReject(b.dataset.reject), "요청을 거절했어요"); });
  modal.querySelectorAll("[data-disconnect]").forEach((b) => { b.dataset.risky = "1"; b.onclick = () => act(b, () => adminDisconnect(b.dataset.disconnect), "기기 연결을 끊었어요"); });
  modal.querySelectorAll("[data-active]").forEach((b) => {
    if (b.dataset.on === "false") b.dataset.risky = "1";
    b.onclick = () => act(b, () => adminSetActive(b.dataset.active, b.dataset.on === "true"), b.dataset.on === "true" ? "프로필을 다시 켰어요" : "프로필을 비활성화했어요");
  });
}
function attach() {
  $("#home").onclick = () => setTab("photos");
  $("#tabs").onclick = (e) => {
    const btn = e.target.closest("button[data-tab]");
    if (btn) goTab(btn.dataset.tab);
  };
  swipeTabs();
  $("#tabUpload").onclick = () => $("#upload").click();
  $("#today").onclick = () => slideshow(todayPhoto());
  $("#families").onclick = (e) => {
    const btn = e.target.closest("[data-family]");
    if (!btn) return;
    filters.household = filters.household === btn.dataset.family ? "" : btn.dataset.family;
    render();
  };
  $("#size").onclick = (e) => {
    const btn = e.target.closest("[data-size]");
    if (!btn) return;
    const top = $("#listHead").getBoundingClientRect().top;
    root.classList.toggle("big", btn.dataset.size === "big");
    try { localStorage.setItem("yims-family:size", btn.dataset.size); } catch {}
    paintSize();
    render();
    // 크기가 바뀌어도 누르던 자리가 그대로 있게 해요.
    scrollBy(0, $("#listHead").getBoundingClientRect().top - top);
  };
  paintSize();
  $("#slideshow").onclick = () => slideshow();
  $("#upload").onclick = () => (canWrite() ? upload() : notify(lockedMessage()));
  pendingBar();
  paintMe();
  $("#me").onclick = () => meMenu($("#meMenu").hidden);
  $("#meMenu").onclick = (e) => {
    const btn = e.target.closest("[data-act]");
    if (btn) meAction(btn.dataset.act, btn);
  };
  document.body.classList.toggle("admin", admin);
  $("#categories").onscroll = navFade;
  addEventListener("resize", navFade);
  $("#categories").onclick = (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    category = +btn.dataset.cat;
    const offset = $("#categories").scrollLeft;
    render();
    $("#categories").scrollLeft = offset;
    $("#categories [aria-pressed=true]").scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  };
  $("#favorites").onclick = () => {
    liked = !liked;
    tab = liked ? "liked" : "photos";
    render();
  };
  $("#filters").onclick = filterDialog;
  search.oninput = render;
  $("#clear").onclick = () => {
    search.value = "";
    render();
    search.focus();
  };
  const menu = $("#options");
  function sortMenu(show) {
    menu.hidden = !show;
    $("#sort").setAttribute("aria-expanded", show);
    menu.innerHTML = sorts
      .map(
        (s, i) =>
          '<button aria-pressed="' + (sort === i) + '">' + s + "</button>",
      )
      .join("");
  }
  $("#sort").onclick = () => sortMenu(menu.hidden);
  menu.onclick = (e) => {
    if (e.target.closest("button")) {
      sort = sorts.indexOf(e.target.textContent);
      sortMenu(false);
      render();
    }
  };
  document.onclick = (e) => {
    if (!menu.hidden && !e.target.closest(".sort")) sortMenu(false);
    if (!$("#meMenu").hidden && !e.target.closest(".me-menu")) meMenu(false);
  };
  document.onkeydown = (e) => {
    if (e.key === "Escape") {
      sortMenu(false);
      if (!$("#meMenu").hidden) { meMenu(false); $("#me").focus(); }
    }
    if (!modal.open || !modal.classList.contains("viewer") || zoom.open) return;
    if (e.target.matches("input, textarea, select")) return;
    if (e.key === "ArrowLeft" && !slideTo(slideAt() - 1)) showPhoto(detail - 1);
    if (e.key === "ArrowRight" && !slideTo(slideAt() + 1)) showPhoto(detail + 1);
  };
  window.onresize = () => {
    if (cols !== Number(getComputedStyle(board).getPropertyValue("--cols")))
      render();
  };
}
async function load() {
  let error = false;
  try {
    photos = await openAlbum();
  } catch {
    photos = null;
    error = true;
  }
  // 좋아요까지 다 불러온 뒤 화면을 그릴 때 로딩을 끝냅니다(그 전에 풀면 로딩 그림이 흐트러져요).
  if (!photos) document.body.classList.remove("loading");
  document.body.classList.toggle("entry", !photos);
  if (!photos) {
    document
      .querySelectorAll(".head>*:not(#home),.toolbar")
      .forEach((el) => (el.hidden = true));
    board.replaceChildren();
    empty.hidden = false;
    empty.innerHTML =
      '<div class="entry-panel">' +
      '<h1 class="archive-title">임가(任家)의 기록</h1>' +
      "<h3>" +
      (error ? "사진첩에 연결하지 못했어요" : "가족 비밀번호") +
      "</h3><p>" +
      (error
        ? "잠시 후 다시 시도해 주세요."
        : "가족에게 받은 여섯 자리 비밀번호를 입력해 주세요.") +
      "</p>" +
      // 가족은 비밀번호만 넣으면 돼요. 예시 보기는 헷갈리지 않게 작은 글자 링크로 둡니다.
      (error
        ? '<button class="secondary" id="entryAlt">다시 시도</button>'
        : '<button type="button" class="text-button demo-link" id="entryAlt">가족이 아니신가요? 예시 사진만 둘러보기</button>') +
      "</div>";
    if (!error) {
      const form = document.createElement("form");
      form.className = "join";
      form.innerHTML = `
        <input type="password" inputmode="numeric" required autocomplete="current-password" autocapitalize="none" spellcheck="false" placeholder="숫자 6자리" aria-label="가족 비밀번호">
        <label class="remember"><input type="checkbox" checked><span>비밀번호 기억하기<small>다음부터 비밀번호 없이 바로 열려요</small></span></label>
        <div class="error" role="alert"></div>
        <button class="primary">사진첩 열기</button>`;
      const input = form.querySelector("input");
      const submit = form.querySelector("button");
      const message = form.querySelector(".error");
      input.oninput = () => { message.textContent = ""; };
      form.onsubmit = async (event) => {
        event.preventDefault();
        if (submit.disabled) return;
        submit.disabled = true;
        try {
          const key = invitationToken(input.value.trim()) || await unlock(input.value);
          if (key) {
            enterAlbum(key, form.querySelector("[type=checkbox]").checked);
            return;
          }
          message.textContent = "비밀번호가 맞지 않아요. 다시 입력해 주세요.";
          input.select();
        } catch {
          message.textContent = "저장 설정을 확인하고 다시 시도해 주세요.";
        }
        submit.disabled = false;
      };
      empty.querySelector("#entryAlt").before(form);
      if (invite) empty.querySelector("p").textContent = "비밀번호가 틀렸거나 변경됐어요. 여러 번 실패하면 10분 후 다시 시도해 주세요.";
    }
    $("#entryAlt").onclick = () => {
      if (!error) location.hash = "demo";
      location.reload();
    };
    return;
  }
  if (!demo) {
    if (me.needsProfile) return profileChooser();
    if (me.askContinue) return continueScreen();
    try {
      Object.assign(hearts, await loadLikes());
    } catch {
      notify("하트를 불러오지 못했어요");
    }
  }
  showAlbum();
}
function showAlbum() {
  const approved = sessionStorage.getItem("yims-family:approved");
  if (approved) {
    sessionStorage.removeItem("yims-family:approved");
    setTimeout(() => notify("승인됐어요! 이제 사진 올리기·댓글·하트를 쓸 수 있어요"), 300);
  }
  document.body.classList.remove("loading", "entry");
  document.querySelectorAll(".head>*:not(#home),.toolbar").forEach((el) => (el.hidden = false));
  $("#demo").hidden = !demo;
  attach();
  reset();
  openShared();
}
// ---------- 사진 한 장 링크 ----------
// 주소 끝의 ?p=<게시물ID> 로 그 사진을 바로 엽니다. 열람은 여전히 가족 비밀번호를 통과해야 해요.
let sharedId = new URLSearchParams(location.search).get("p");
if (sharedId && !/^[\w-]{1,64}$/.test(sharedId)) sharedId = null;
function openShared() {
  if (!sharedId) return;
  const id = sharedId;
  sharedId = null;
  history.replaceState(history.state, "", location.pathname + location.hash);
  const i = shown.findIndex((p) => p.id === id);
  if (i >= 0) showPhoto(i);
  else notify("공유된 사진을 찾을 수 없어요. 지워졌을 수 있어요");
}
async function sharePhoto(p) {
  const url = location.origin + location.pathname + "?p=" + p.id + (demo ? "#demo" : "");
  // 휴대폰에서는 공유 창(카카오톡 등)을, 컴퓨터에서는 주소 복사를 씁니다.
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try {
      await navigator.share({ title: "임가(任家)의 기록 · " + p.title, url });
      return;
    } catch (err) {
      if (err?.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    notify("사진 링크를 복사했어요. 단톡방에 붙여 넣어 보내세요");
  } catch {
    prompt("이 링크를 복사해 보내세요", url);
  }
}
window.onhashchange = () => location.reload();
load();
