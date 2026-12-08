-- Briefo.js 초기 스키마
-- Supabase 대시보드 → SQL Editor 에 붙여 넣어 한 번 실행하거나, supabase CLI의 `supabase db push` 로 적용합니다.

-- 1) 사용자별 관심종목 --------------------------------------------------------
create table if not exists public.watchlist_items (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  market      text not null check (market in ('KR', 'US')),
  symbol      text not null,
  name        text not null,
  exchange    text check (exchange in ('NAS', 'NYS', 'AMS')),
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  unique (user_id, market, symbol)
);

create index if not exists watchlist_items_user_idx on public.watchlist_items (user_id, position);

alter table public.watchlist_items enable row level security;

create policy "본인 관심종목 조회" on public.watchlist_items
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "본인 관심종목 추가" on public.watchlist_items
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "본인 관심종목 수정" on public.watchlist_items
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "본인 관심종목 삭제" on public.watchlist_items
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 2) 새 사용자에게 기본 관심종목 채우기 (lib/catalog.js 의 DEFAULT_WATCHLIST 와 같은 목록)
create or replace function public.seed_default_watchlist()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.watchlist_items (user_id, market, symbol, name, exchange, position)
  values
    (new.id, 'KR', '005930', '삼성전자', null, 1),
    (new.id, 'KR', '000660', 'SK하이닉스', null, 2),
    (new.id, 'KR', '009150', '삼성전기', null, 3),
    (new.id, 'KR', '035420', 'NAVER', null, 4),
    (new.id, 'KR', '005380', '현대차', null, 5),
    (new.id, 'US', 'NVDA', '엔비디아', 'NAS', 6),
    (new.id, 'US', 'MU', '마이크론', 'NAS', 7),
    (new.id, 'US', 'GOOG', '알파벳 (GOOG)', 'NAS', 8)
  on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_seed_watchlist on auth.users;
create trigger on_auth_user_created_seed_watchlist
  after insert on auth.users
  for each row execute function public.seed_default_watchlist();

-- 3) KIS 접근 토큰 공유 (서버 전용: RLS 켜고 정책 없음 → secret/service_role 키로만 접근)
create table if not exists public.kis_token (
  id          integer primary key check (id = 1),
  token       text not null,
  expires_at  timestamptz not null,
  updated_at  timestamptz not null default now()
);

alter table public.kis_token enable row level security;

-- 4) 새 테이블을 Data API에 노출 (Supabase 2026-10-30 변경 이후 필수: 자동 GRANT 없음)
grant select, insert, update, delete on public.watchlist_items to authenticated;
grant all on public.watchlist_items, public.kis_token to service_role;
