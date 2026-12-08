-- 신규 가입자 기본 관심종목에 AIPO(Defiance AI & Power Infrastructure ETF, 나스닥) 추가
-- lib/catalog.js 의 DEFAULT_WATCHLIST 와 같은 목록. 기존 사용자의 관심종목은 바꾸지 않는다.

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
    (new.id, 'US', 'GOOG', '알파벳 (GOOG)', 'NAS', 8),
    (new.id, 'US', 'AIPO', 'AIPO (AI·전력 인프라 ETF)', 'NAS', 9)
  on conflict do nothing;
  return new;
end;
$$;
