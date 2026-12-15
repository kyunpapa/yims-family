export const categories = [
  "전체",
  "가족여행",
  "기념일",
  "명절",
  "일상",
  "옛날 사진",
];
const art = [
  '<g fill="currentColor" stroke="none"><rect x="4" y="4" width="9" height="9" rx="2.5"/><rect x="15" y="4" width="9" height="9" rx="2.5"/><rect x="4" y="15" width="9" height="9" rx="2.5"/><rect x="15" y="15" width="9" height="9" rx="2.5"/></g>',
  '<g transform="rotate(-10 14 14)"><path d="M10 10V5Q10 3 12 3H16Q18 3 18 5V10M8 23V25M20 23V25"/><rect fill="#83c2ec" x="3.5" y="8" width="21" height="15" rx="3.5"/><path d="M9 8V23M19 8V23"/><path fill="#ffd476" d="M10 12L15 11 16 15 11 16Z"/></g>',
  '<path d="M14 12V7"/><path d="M14 2Q9 8 14 8Q19 8 14 2" fill="#ffb531" stroke="#dc722b"/><path d="M5 14H23V24H5Z" fill="#ffa09d"/><path d="M5 19H23" stroke="#fff2da" stroke-width="2"/><path fill="#fff6eb" d="M4 13Q4 10 7 10H21Q24 10 24 13V15Q23 18 20 15Q17 18 14 15Q11 18 8 15Q4 18 4 13Z"/><path d="M3 24H25"/>',
  '<path d="M11 10L7 4L12 5L14 3L17 5L21 4L17 10Z" fill="#ed8e84"/><path fill="#ffc861" d="M10 10C1 14 1 25 11 25H17C27 25 27 14 18 10Z"/><path stroke="#d05144" d="M9 10H19M14 10L9 17M14 10L20 17" stroke-width="2.2"/><circle cx="14" cy="17" r="3" fill="#e55b4c" stroke="#ffecd0"/>',
  '<g stroke="#dd8d24" stroke-width="2"><path d="M14 2V5M14 23V26M2 14H5M23 14H26M5.5 5.5L8 8M20 20L22.5 22.5M5.5 22.5L8 20M20 8L22.5 5.5"/><circle fill="#ffce49" cx="14" cy="14" r="6.6" stroke-width="1.3"/></g><path d="M11.5 13V13.5M16.5 13V13.5M13 16Q14 17 15 16"/>',
  '<g transform="rotate(9 14 14)"><rect x="5" y="4" width="19" height="21" rx="1.8" fill="#f9edda"/><path d="M8 7H21V19H8Z" fill="#b4cddd"/><circle cx="17" cy="11" r="1.5" fill="#ffe297" stroke="none"/><path d="M8 16L12 12L16 16L18 14L21 17V19H8Z" fill="#8faf78"/></g>',
];
export function drawing(i) {
  return (
    '<svg aria-hidden="true" width="23" height="23" viewBox="0 0 28 28" stroke="#654738" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none">' +
    art[i] +
    "</svg>"
  );
}
