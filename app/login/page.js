import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import LoginForm from "./login-form";
import styles from "./login.module.css";

export const metadata = { title: "로그인 · Briefo" };

async function LoginBody({ searchParams }) {
  if (await getUser()) redirect("/");
  const { error } = await searchParams;
  return <LoginForm linkError={error === "link"} />;
}

export default function LoginPage({ searchParams }) {
  return (
    <main className={styles.wrap}>
      <h1 className={styles.title}>Briefo</h1>
      <p className={styles.sub}>이메일로 받은 링크로 로그인합니다. 처음이면 계정이 만들어집니다.</p>
      <Suspense fallback={null}>
        <LoginBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
