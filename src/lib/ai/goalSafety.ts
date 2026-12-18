// Conservative checks for common contact details, credentials and dangerous requests.
// These are not a general purpose PII detector or medical review.
export function unsafeGoalText(value: string) {
  const text = value.normalize("NFKC").toLowerCase().replace(/[\s\u200b-\u200d]/g, "");
  return /@|https?:\/\/|(?:\+81|0)\d{1,4}[-ー]?\d{1,4}[-ー]?\d{4}|\d{13,19}|aiza[\w-]{20,}|sk-[\w-]{16,}|パスワード|電話番号|口座番号|マイナンバー|クレジットカード番号|自宅住所|メールアドレス/.test(text)
    || /断食|絶食|食事を抜|食べない|水を飲まない|下剤|過剰摂取|過剰服用|薬を増量|サプリを飲|催吐|必ず儲|元本保証/.test(text);
}
