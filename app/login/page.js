import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import CodeForm from "./code-form";
import LoginForm from "./login-form";
import styles from "./login.module.css";

export const metadata = { title: "로그인 · Briefo" };

async function LoginBody({ searchParams }) {
  if (await getUser()) redirect("/");
  const { error } = await searchParams;
  return (
    <>
      <div className={styles.methods}>
        <section>
          <p className={styles.sub}>이메일로 받은 링크로 로그인합니다. 처음이면 계정이 만들어집니다.</p>
          <LoginForm linkError={error === "link"} />
        </section>
        <section className={styles.byCode}>
          <p className={styles.sub}>
            아이폰 홈화면 앱이라면 코드로 로그인하세요. 컴퓨터에서 로그인한 Briefo에서 &quot;연동 → 아이폰&quot;을 누르면 코드가 나옵니다.
          </p>
          <CodeForm />
        </section>
      </div>
      <Link href="/" className={styles.back}>
        로그인 없이 지수 보기
      </Link>
    </>
  );
}

export default function LoginPage({ searchParams }) {
  return (
    <main className={styles.wrap}>
      <h1 className={styles.title}>Briefo</h1>
      <Suspense fallback={null}>
        <LoginBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
