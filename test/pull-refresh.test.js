import { describe, expect, it } from "vitest";
import { PULL_TRIGGER_PX, pullDistance } from "@/lib/pull-refresh";

describe("당겨서 새로고침 거리", () => {
  it("아래로 충분히 당기면 기준을 넘고, 최대 거리에서 멈춘다", () => {
    expect(pullDistance(0, 60)).toBeLessThan(PULL_TRIGGER_PX);
    expect(pullDistance(10, 140)).toBeGreaterThanOrEqual(PULL_TRIGGER_PX);
    expect(pullDistance(0, 1)).toBeGreaterThan(0); // 첫 움직임이 작아도 당기기로 본다
    expect(pullDistance(0, 5000)).toBe(pullDistance(0, 1000));
  });

  it("위로 밀거나 옆으로 더 움직이면 당기기가 아니다", () => {
    expect(pullDistance(0, -50)).toBe(0);
    expect(pullDistance(0, 0)).toBe(0);
    expect(pullDistance(80, 40)).toBe(0);
    expect(pullDistance(-80, 40)).toBe(0);
  });
});
