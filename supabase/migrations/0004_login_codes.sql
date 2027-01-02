-- 아이폰 홈화면 앱 로그인용 일회용 코드 (#80).
-- 로그인된 대시보드에서 발급하고, 앱의 로그인 화면에서 한 번만 쓴다. 원문은 저장하지 않고
-- 서버 비밀키로 만든 HMAC-SHA-256만 저장한다. 메뉴바 토큰(swiftbar_tokens)과는 관계없다.

-- 계정당 하나. 새로 발급하면 이전 코드는 덮어써져 무효가 된다.
create table if not exists public.login_codes (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  code_hash   text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  expires_at  timestamptz not null
);

-- 접속 주소(HMAC)별 입력 시도 횟수. 서버리스라 메모리 대신 DB에 센다.
create table if not exists public.login_code_attempts (
  ip_hash       text primary key check (ip_hash ~ '^[0-9a-f]{64}$'),
  window_start  timestamptz not null default now(),
  attempts      integer not null default 1
);

alter table public.login_codes enable row level security;
alter table public.login_code_attempts enable row level security;
revoke all on public.login_codes, public.login_code_attempts from public, anon, authenticated;
grant all on public.login_codes, public.login_code_attempts to service_role;

-- 시도 횟수 확인과 코드 사용을 한 트랜잭션에서 처리한다.
-- 주소마다 10분에 10번까지. 코드는 delete ... returning 으로 지우면서 꺼내므로 동시에 들어와도 한 요청만 성공한다.
-- status: ok(owner_id 있음) | invalid(없음·만료·이미 사용) | limited
create or replace function public.redeem_login_code(p_code_hash text, p_ip_hash text)
returns table (status text, owner_id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_attempts integer;
  v_owner uuid;
begin
  insert into public.login_code_attempts as a (ip_hash)
  values (p_ip_hash)
  on conflict (ip_hash) do update set
    attempts = case when a.window_start <= now() - interval '10 minutes' then 1 else a.attempts + 1 end,
    window_start = case when a.window_start <= now() - interval '10 minutes' then now() else a.window_start end
  returning a.attempts into v_attempts;

  if v_attempts > 10 then
    return query select 'limited'::text, null::uuid;
    return;
  end if;

  delete from public.login_codes c
  where c.code_hash = p_code_hash and c.expires_at > now()
  returning c.user_id into v_owner;

  -- 지난 기록 정리. 다른 요청이 잡고 있는 행은 건너뛰어 서로 기다리지 않는다.
  delete from public.login_code_attempts a
  where a.ip_hash in (
    select o.ip_hash from public.login_code_attempts o
    where o.window_start <= now() - interval '1 day'
    limit 100
    for update skip locked
  );

  return query select case when v_owner is null then 'invalid' else 'ok' end, v_owner;
end;
$$;

revoke all on function public.redeem_login_code(text, text) from public, anon, authenticated;
grant execute on function public.redeem_login_code(text, text) to service_role;
