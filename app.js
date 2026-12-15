import { invitationName, invitationToken } from "./invitation.js";
import { categories, drawing } from "./art.js";
import { unlock } from "./unlock.js?v=family3";
import { enterAlbum, lockAlbum, openAlbum, savePhoto, getFile, getComments, saveComment, demo, invite, admin, adminLogin, adminLogout, updatePhoto, deletePhoto, deleteComment } from "./album.js?v=admin1";

const $ = (s) => document.querySelector(s);
const icon = (n) =>
  '<svg class="icon" aria-hidden="true"><use href="./icons.svg?v=admin1#' +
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
      : p.taken.replaceAll("-", ". ")
    : "날짜 미상";
const validDate = (date) =>
  !date ||
  /^[1-9]\d{3}$/.test(date) ||
  (/^[1-9]\d{3}-\d\d-\d\d$/.test(date) &&
    !isNaN(Date.parse(date)) &&
    new Date(date).toISOString().startsWith(date));
const favKey = demo ? "demo-hearts" : "family-hearts";
const likes = new Set(
  JSON.parse(
    localStorage.getItem(favKey) ??
      (demo ? '["sample-2","sample-8","sample-12"]' : "[]"),
  ),
);
const sorts = ["최신순", "촬영일 최신순", "촬영일 오래된순"];
const modal = $("#modal"),
  search = $("#search"),
  board = $("#board"),
  empty = $("#empty");
let photos = [],
  shown = [],
  category = 0,
  liked = false,
  sort = 0,
  filters = {},
  cols = 0,
  timer,
  detail = 0,
  cleanup = () => {},
  busy = false;
const notify = (message) => {
  clearTimeout(timer);
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  timer = setTimeout(() => ($("#toast").hidden = true), 2600);
};
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
function popup(title, body) {
  cleanup();
  cleanup = () => {};
  modal.className = title ? "" : "viewer";
  const close =
    '<button type="button" class="close" aria-label="닫기">' +
    icon("x") +
    "</button>";
  modal.innerHTML = title
    ? '<div class="modal-head"><h2>' + title + "</h2>" + close + "</div>" + body
    : body.replace("<!--close-->", close);
  modal.setAttribute("aria-label", title || "사진 크게 보기");
  modal.querySelector(".close").onclick = () => {
    if (!busy) modal.close();
  };
  if (!modal.open) modal.showModal();
}
modal.oncancel = (e) => {
  if (busy) e.preventDefault();
};
modal.onclose = () => {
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
  )
    modal.close();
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
      '<button class="love" data-love="' +
      i +
      '" aria-label="' +
      esc(p.title) +
      ' 좋아요" aria-pressed="' +
      likes.has(p.id) +
      '">' +
      icon("heart") +
      "</button>" +
      '<div class="caption"><span>' +
      esc(p.title) +
      '</span></div><div class="meta"><time>' +
      esc(dateLabel(p)) +
      "</time>" +
      (p.place ? "<span>" + esc(p.place) + "</span>" : "") +
      "</div></article>";
  }
  board.innerHTML = html.map((column) => "<div>" + column + "</div>").join("");
  board
    .querySelectorAll("img[data-id]")
    .forEach((img) => observer.observe(img));
}
function reset() {
  search.value = "";
  category = 0;
  liked = false;
  filters = {};
  sort = 0;
  $("#categories").scrollLeft = 0;
  render();
}
function render() {
  const terms = search.value.toLowerCase().trim().split(/\s+/);
  shown = photos
    .filter((p) => {
      if ((category && category !== p.category) || (liked && !likes.has(p.id)))
        return false;
      if (filters.year && !p.taken?.startsWith(filters.year)) return false;
      if (filters.place && p.place !== filters.place) return false;
      if (filters.people && !names(p).includes(filters.people)) return false;
      const text = [
        p.title,
        p.taken,
        dateLabel(p),
        p.place,
        p.people,
        categories[p.category],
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
  $("#favorites").setAttribute("aria-pressed", liked);
  $("#sort span").textContent = sorts[sort];
  $("#clear").hidden = !search.value;
  const active = Object.values(filters).filter(Boolean);
  $("#filters").classList.toggle("on", !!active.length);
  $("#summary").hidden = !active.length && !search.value;
  $("#summary").innerHTML =
    esc([...active, shown.length + "장"].join(" · ")) +
    "<button>초기화</button>";
  $("#summary button").onclick = reset;
  masonry();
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
          ? "사진의 하트를 눌러 이 브라우저에 모아 보세요."
          : "다른 검색어나 분류를 선택해 보세요.") +
      '</p><button class="secondary">' +
      (first ? "사진 올리기" : "전체 사진 보기") +
      "</button>";
    $("#empty button").onclick = first ? upload : reset;
  }
}
function toggle(p) {
  if (likes.has(p.id)) likes.delete(p.id);
  else likes.add(p.id);
  localStorage.setItem(favKey, JSON.stringify([...likes]));
}
board.onclick = (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  if (btn.dataset.open !== undefined) return showPhoto(+btn.dataset.open);
  const p = shown[+btn.dataset.love];
  toggle(p);
  if (liked) render();
  else btn.setAttribute("aria-pressed", likes.has(p.id));
};
function showPhoto(i) {
  detail = (i + shown.length) % shown.length;
  const p = shown[detail];
  const buttons =
    shown.length > 1
      ? '<button class="round prev" aria-label="이전 사진">' +
        icon("chevron-left") +
        '</button><button class="round next" aria-label="다음 사진">' +
        icon("chevron-right") +
        "</button>"
      : "";
  popup(
    "",
    '<div class="stage"><img alt="' +
      esc(p.title) +
      '">' +
      buttons +
      "<!--close--></div>" +
      '<div class="details"><div><h2>' +
      esc(p.title) +
      "</h2><p>" +
      esc(
        [dateLabel(p), p.place, categories[p.category]]
          .filter(Boolean)
          .join(" · "),
      ) +
      "</p><p>" +
      esc(p.people) +
      "</p></div>" +
      '<div class="row"><button class="round like-detail" aria-label="좋아요" aria-pressed="' +
      likes.has(p.id) +
      '">' +
      icon("heart") +
      '</button><button id="download" class="round" aria-label="원본 다운로드" title="원본 다운로드">' +
      icon("download") +
      "</button>" +
      (admin
        ? '<button id="editPhoto" class="round admin-tool" aria-label="사진 정보 수정" title="사진 정보 수정">' +
          icon("pencil") +
          '</button><button id="deletePhoto" class="round admin-tool danger" aria-label="사진 삭제" title="사진 삭제">' +
          icon("trash-2") +
          "</button>"
        : "") +
      '</div></div><section class="comments"><h3>댓글</h3><div class="comment-list" aria-live="polite">댓글을 불러오는 중이에요.</div><form class="comment-form"><label>이름<input name="author" maxlength="30" required autocomplete="name"></label><label>댓글<textarea name="body" maxlength="1000" required rows="3"></textarea></label><button class="primary" type="submit">댓글 남기기</button><p class="comment-error" role="status"></p></form></section>',
  );
  const section = modal.querySelector(".comments");
  const list = section.querySelector(".comment-list");
  const form = section.querySelector("form");
  const author = form.elements.author;
  author.value = localStorage.getItem("family-comment-author") || "";
  async function refreshComments() {
    try {
      const comments = await getComments(p.id);
      if (!section.isConnected) return;
      list.innerHTML = comments.length ? comments.map(comment => '<article class="comment"><strong>' + esc(comment.author) + '</strong><time>' + esc(new Date(comment.created_at).toLocaleDateString("ko-KR")) + '</time>' + (admin && comment.id != null ? '<button type="button" class="comment-delete" data-comment="' + esc(comment.id) + '" aria-label="' + esc(comment.author) + '님 댓글 삭제">삭제</button>' : '') + '<p>' + esc(comment.body) + '</p></article>').join("") : '<p>첫 댓글을 남겨보세요.</p>';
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
  if (admin) {
    $("#editPhoto").onclick = () => editPhoto(p);
    $("#deletePhoto").onclick = () => removePhoto(p, list.querySelectorAll(".comment").length);
  }
  form.onsubmit = async event => {
    event.preventDefault();
    const name = author.value.trim();
    const body = form.elements.body.value.trim();
    if (!name || !body) return;
    const button = form.querySelector("button");
    button.disabled = true;
    form.querySelector(".comment-error").textContent = "";
    try {
      await saveComment(p.id, name, body);
      localStorage.setItem("family-comment-author", name);
      form.elements.body.value = "";
      await refreshComments();
    } catch {
      form.querySelector(".comment-error").textContent = "댓글을 저장하지 못했어요. 다시 시도해 주세요.";
    } finally { button.disabled = false; }
  };
  let objectUrl;
  const img = $(".stage img");
  if (p.src) img.src = p.src;
  const original = getFile(p, true)
    .then((blob) => {
      if (!img.isConnected) return;
      objectUrl = URL.createObjectURL(blob);
      img.src = objectUrl;
      return objectUrl;
    })
    .catch(() => {
      if (img.isConnected) img.alt = "원본을 불러오지 못했습니다";
    });
  $("#download").onclick = async () => {
    const href = await original;
    if (!href) {
      $("#download").textContent = "오류";
      return;
    }
    const a = document.createElement("a");
    a.href = href;
    a.download = p.title + "." + p.ext;
    a.click();
  };
  cleanup = () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  };
  if (buttons) {
    $(".prev").onclick = () => showPhoto(detail - 1);
    $(".next").onclick = () => showPhoto(detail + 1);
  }
  $(".like-detail").onclick = () => {
    toggle(p);
    $(".like-detail").setAttribute("aria-pressed", likes.has(p.id));
    if (liked) {
      modal.close();
      render();
    } else
      board
        .querySelector('[data-love="' + detail + '"]')
        .setAttribute("aria-pressed", likes.has(p.id));
  };
}
const names = (p) =>
  (p.people || "")
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean);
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
      select(
        "year",
        "촬영 연도",
        photos
          .map((p) => p.taken?.slice(0, 4))
          .sort()
          .reverse(),
      ) +
      select("place", "장소", photos.map((p) => p.place).sort()) +
      select("people", "인물", photos.flatMap(names).sort()) +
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
      invitationName,
      '<p>지금은 예시 사진을 둘러보는 미리보기입니다. 가족용 사진첩에서는 초대 링크 하나로 사진을 보고 올릴 수 있어요.</p><button class="primary">확인</button>',
    );
    $("dialog .primary").onclick = () => modal.close();
    return;
  }
  popup(
    invitationName,
    '<p>사진첩 주소를 복사해 가족에게 보내세요. 처음 열 때 필요한 가족 비밀번호는 따로 알려주세요.</p><input readonly aria-label="초대 링크" class="share"><button class="primary">' +
      icon("copy") +
      "사진첩 주소 복사</button><button id=lockAlbum class=lock-action>이 기기에서 로그아웃</button>" +
      (admin
        ? '<button id="adminEntry" class="lock-action">관리자 모드 끄기</button>'
        : '<button id="adminEntry" class="lock-action">관리자 로그인</button>'),
  );
  $("#adminEntry").onclick = admin ? adminLogout : adminDialog;
  const input = $(".share");
  $("#lockAlbum").onclick = lockAlbum;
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
  image.close();
  const preview = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.86),
  );
  if (!preview) throw Error("사진 변환 실패");
  return { preview, ratio };
}
function upload() {
  popup(
    "사진 올리기",
    '<form><input type="file" hidden id="files" accept="image/jpeg,image/png,image/webp" multiple><button type="button" class="drop">' +
      icon("image-plus") +
      "사진 선택 또는 끌어놓기<small>JPG, PNG, WebP · 한 장당 20MB 이하</small></button>" +
      '<label>제목<input name="title" maxlength="80" placeholder="예) 제주에서 보낸 여름"></label>' +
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
      '<label>촬영일<input name="taken" placeholder="2025 또는 2025-05-08" maxlength="10" inputmode="text"></label></div>' +
      '<label>장소<input name="place" placeholder="어디에서 찍었나요?" maxlength="80"></label>' +
      '<label>인물<input name="people" placeholder="엄마, 아빠, 지우" maxlength="200"></label>' +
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
    cleanup();
    files = [...list];
    urls = files.slice(0, 5).map((f) => URL.createObjectURL(f));
    drop.innerHTML =
      '<span class="thumbs">' +
      urls.map((u) => '<img alt="" src="' + u + '">').join("") +
      "</span>" +
      files.length +
      "장 선택됨 · 다시 선택";
    save.textContent = files.length + "장 올리기";
    error.textContent = "";
  }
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
    const date = data.taken.trim();
    if (!files.length) {
      error.textContent = "먼저 사진을 선택해 주세요.";
      return;
    }
    if (!validDate(date)) {
      error.textContent =
        "촬영일을 연도 또는 2025-05-08 형식으로 입력해 주세요.";
      return;
    }
    error.textContent = "";
    busy = true;
    const controls = modal.querySelectorAll("button,input,select");
    controls.forEach((el) => (el.disabled = true));
    const count = files.length;
    try {
      while (files.length) {
        const file = files[0];
        save.textContent =
          count - files.length + 1 + " / " + count + "장 저장 중…";
        const { preview, ratio } = await prepare(file);
        const title =
          data.title.trim() ||
          file.name.replace(/\.[^.]+$/, "").slice(0, 80) ||
          "우리 가족";
        await savePhoto(
          {
            title,
            category: Number(data.category),
            taken: date,
            place: data.place.trim(),
            people: data.people.trim(),
            ratio,
            ext: types[file.type],
          },
          file,
          preview,
        );
        files.shift();
      }
      modal.close();
      await load();
      notify(count + "장을 저장했어요");
    } catch {
      if (files.length < count) {
        drop.textContent = files.length + "장 남음 · 다시 선택";
        await load();
      }
      error.textContent =
        "저장하지 못했어요. 사진 형식이나 저장 공간, 연결 상태를 확인해 주세요.";
      save.textContent = "다시 시도";
    } finally {
      busy = false;
      controls.forEach((el) => (el.disabled = false));
    }
  };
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
function adminMenu() {
  popup(
    "관리자 모드",
    '<p>사진을 열면 <b>수정</b>·<b>삭제</b> 버튼이, 댓글 옆에는 <b>삭제</b> 버튼이 보여요. 이 탭을 닫으면 관리자 모드도 꺼집니다.</p>' +
      '<button class="primary" id="adminOff">관리자 모드 끄기</button>',
  );
  $("#adminOff").onclick = adminLogout;
}
function editPhoto(p) {
  popup(
    "사진 정보 수정",
    '<form><label>제목<input name="title" maxlength="80" required value="' +
      esc(p.title) +
      '"></label>' +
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
      '<label>촬영일<input name="taken" placeholder="2025 또는 2025-05-08" maxlength="10" value="' +
      esc(p.taken) +
      '"></label></div>' +
      '<label>장소<input name="place" maxlength="80" value="' +
      esc(p.place) +
      '"></label>' +
      '<label>인물<input name="people" maxlength="200" placeholder="엄마, 아빠, 지우" value="' +
      esc(p.people) +
      '"></label>' +
      '<div class="error" role="alert"></div><div class="row actions-row"><button type="button" class="secondary" id="back">취소</button><button class="primary">저장</button></div></form>',
  );
  const form = modal.querySelector("form");
  const error = form.querySelector(".error");
  $("#back").onclick = () => showPhoto(shown.indexOf(p));
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(form));
    const fields = {
      title: data.title.trim(),
      category: Number(data.category),
      taken: data.taken.trim(),
      place: data.place.trim(),
      people: data.people.trim(),
    };
    if (!fields.title) return (error.textContent = "제목을 입력해 주세요.");
    if (!validDate(fields.taken))
      return (error.textContent =
        "촬영일을 연도 또는 2025-05-08 형식으로 입력해 주세요.");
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
      likes.delete(p.id);
      localStorage.setItem(favKey, JSON.stringify([...likes]));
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
function attach() {
  $("#home").onclick = reset;
  $("#upload").onclick = upload;
  $("#invite").onclick = share;
  $("#admin").hidden = !admin;
  $("#admin").onclick = adminMenu;
  document.body.classList.toggle("admin", admin);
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
  };
  document.onkeydown = (e) => {
    if (e.key === "Escape") sortMenu(false);
    if (!modal.open || !modal.classList.contains("viewer")) return;
    if (e.target.matches("input, textarea, select")) return;
    if (e.key === "ArrowLeft") showPhoto(detail - 1);
    if (e.key === "ArrowRight") showPhoto(detail + 1);
  };
  window.onresize = () => {
    if (cols !== Number(getComputedStyle(board).getPropertyValue("--cols")))
      masonry();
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
  document.body.classList.remove("loading");
  document.body.classList.toggle("entry", !photos);
  if (!photos) {
    document
      .querySelectorAll(".head>*:not(#home),.toolbar")
      .forEach((el) => (el.hidden = true));
    board.replaceChildren();
    empty.hidden = false;
    empty.innerHTML =
      '<div class="entry-photo" aria-hidden="true"></div><div class="entry-panel">' +
      '<h1 class="archive-title">임가(任家)의 기록</h1>' +
      "<h3>" +
      (error ? "사진첩에 연결하지 못했어요" : "가족 비밀번호") +
      "</h3><p>" +
      (error
        ? "잠시 후 다시 시도해 주세요."
        : "가족에게 받은 여섯 자리 비밀번호를 입력해 주세요.") +
      '</p><button class="secondary">' +
      (error ? "다시 시도" : "예시 사진 둘러보기") +
      "</button></div>";
    if (!error) {
      const form = document.createElement("form");
      form.className = "join";
      form.innerHTML = `
        <input type="password" inputmode="numeric" required autocomplete="current-password" autocapitalize="none" spellcheck="false" placeholder="숫자 6자리" aria-label="가족 비밀번호">
        <label class="remember"><input type="checkbox" checked>이 브라우저에서 자동 입장</label>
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
      empty.querySelector(".secondary").before(form);
      if (invite) empty.querySelector("p").textContent = "비밀번호가 틀렸거나 변경됐어요. 여러 번 실패하면 10분 후 다시 시도해 주세요.";
    }
    $("#empty .entry-panel > button").onclick = () => {
      if (!error) location.hash = "demo";
      location.reload();
    };
    return;
  }
  $("#demo").hidden = !demo;
  attach();
  reset();
}
window.onhashchange = () => location.reload();
load();
