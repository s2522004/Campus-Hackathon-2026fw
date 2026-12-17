import { LoginForm } from "@/components/auth/LoginForm";

const errors: Record<string, string> = {
  cancelled: "認証がキャンセルされたか、許可されませんでした。",
  missing: "認証コードが見つかりません。もう一度ログインしてください。",
  auth: "ログインできませんでした。同じブラウザでやり直してください。",
  setup: "ユーザー情報を準備できませんでした。通信とデータベースの設定を確認してください。",
  expired: "セッションが終了しました。もう一度ログインしてください。",
  config: "ログインの設定が完了していません。",
};

export default async function Login({ searchParams }: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await searchParams;
  const reason = typeof error === "string" && Object.hasOwn(errors, error) ? error : "auth";
  return <LoginForm message={error ? errors[reason] : ""} retry={reason === "setup"} />;
}
