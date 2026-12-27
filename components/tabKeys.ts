import type { KeyboardEvent } from "react";

/**
 * role="tablist"의 화살표 키. ←/→로 옆 탭, Home/End로 처음·끝 탭으로 옮기고 그 탭을 고른다.
 * 탭마다 tabIndex를 고른 탭만 0, 나머지는 -1로 두어 Tab 한 번에 탭 묶음을 지나가게 쓴다
 */
export function onTabListKeyDown(e: KeyboardEvent<HTMLElement>) {
  const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
  const at = tabs.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  const next =
    e.key === "ArrowRight" ? (at + 1) % tabs.length
    : e.key === "ArrowLeft" ? (at - 1 + tabs.length) % tabs.length
    : e.key === "Home" ? 0
    : e.key === "End" ? tabs.length - 1
    : null;
  if (next === null) return;
  e.preventDefault();
  tabs[next].focus();
  tabs[next].click();
}
