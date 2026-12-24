// 라우트 테스트용 메모리 Supabase (#66).
// 로그인 세션 클라이언트의 watchlist_items 조회·추가·수정·삭제를 supabase/migrations/0001_init.sql의 RLS처럼
// "내 행만" 으로 제한해 흉내 낸다. 실제 RLS 정책을 검증하는 것은 아니다. 라우트가 세션 클라이언트를 쓰는지,
// 추가할 때 세션 사용자의 user_id를 넣는지를 본다.

export function createFakeSupabase() {
  const state = { userId: null, rows: [], nextId: 1 };

  const pick = (row, cols) => Object.fromEntries(cols.split(",").map((c) => [c.trim(), row[c.trim()]]));

  function query() {
    const q = { op: "select", cols: null, orders: [], filters: [], max: Infinity, one: false };
    const visible = () => state.rows.filter((r) => state.userId !== null && r.user_id === state.userId);

    function run() {
      const matched = visible().filter((r) => q.filters.every(([c, v]) => r[c] === v));
      if (q.op === "insert") {
        // with check (auth.uid() = user_id)
        if (!state.userId || q.values.user_id !== state.userId) return { data: null, error: { code: "42501" } };
        if (visible().some((r) => r.market === q.values.market && r.symbol === q.values.symbol)) {
          return { data: null, error: { code: "23505" } };
        }
        const row = { id: state.nextId++, ...q.values };
        state.rows.push(row);
        return { data: q.cols ? pick(row, q.cols) : null, error: null };
      }
      if (q.op === "delete") {
        state.rows = state.rows.filter((r) => !matched.includes(r));
        return { data: null, error: null };
      }
      if (q.op === "update") {
        matched.forEach((r) => Object.assign(r, q.values));
        return { data: null, error: null };
      }
      const sorted = [...matched].sort((a, b) => {
        for (const [col, asc] of q.orders) if (a[col] !== b[col]) return (a[col] - b[col]) * (asc ? 1 : -1);
        return 0;
      });
      const data = sorted.slice(0, q.max).map((r) => pick(r, q.cols));
      return { data: q.one ? (data[0] ?? null) : data, error: null };
    }

    const api = {
      select: (cols) => ((q.cols = cols), api),
      insert: (values) => ((q.op = "insert"), (q.values = values), api),
      update: (values) => ((q.op = "update"), (q.values = values), api),
      delete: () => ((q.op = "delete"), api),
      eq: (col, v) => (q.filters.push([col, v]), api),
      order: (col, { ascending = true } = {}) => (q.orders.push([col, ascending]), api),
      limit: (n) => ((q.max = n), api),
      single: () => ((q.one = true), api),
      maybeSingle: () => ((q.one = true), api),
      then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject),
    };
    return api;
  }

  return {
    state,
    client: {
      auth: { getClaims: async () => ({ data: state.userId ? { claims: { sub: state.userId } } : null }) },
      from(table) {
        if (table !== "watchlist_items") throw new Error(`예상하지 못한 테이블: ${table}`);
        return query();
      },
    },
    login(userId) {
      state.userId = userId;
    },
    /** items: [{ user_id, market, symbol, name, position }] */
    seed(items) {
      state.rows = items.map((x, i) => ({ id: i + 1, exchange: null, ...x }));
      state.nextId = items.length + 1;
    },
  };
}
