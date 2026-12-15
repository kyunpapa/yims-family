// The name is public. Keep the credential in the fragment so HTTP requests omit it.
export const invitationName = "yim's family";
const prefix = "#yims-family/";
const tokenFormat = /^[a-f0-9]{64}$/;

export function invitationToken(value) {
  const start = value.indexOf("#");
  if (start === -1) return null;
  const hash = value.slice(start);
  const token = hash.startsWith(prefix)
    ? hash.slice(prefix.length)
    : new URLSearchParams(hash.slice(1)).get("invite");
  return token && tokenFormat.test(token) ? token : null;
}

export function invitationHash(token) {
  if (!tokenFormat.test(token)) throw new Error("초대 코드를 확인해 주세요.");
  return prefix + token;
}
