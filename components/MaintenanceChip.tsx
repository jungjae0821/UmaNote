"use client";

import { useEffect, useState } from "react";
import { maintenanceChip, type MaintenanceWindow } from "@/lib/maintenanceStatus";
import { useNow } from "@/lib/useToday";

/**
 * 홈 제목 줄 오른쪽의 점검 칩. 홈은 1시간 캐시라서 점검 시간대는 마운트한 뒤 따로 받아 오고,
 * 점검 중인지는 서버 시각으로 1분마다 다시 판정한다. 점검이 없으면 아무것도 그리지 않는다
 */
export function MaintenanceChip() {
  const now = useNow();
  const [windows, setWindows] = useState<MaintenanceWindow[] | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/notices/maintenance")
      .then((r) => (r.ok ? r.json() : []))
      .then((w: MaintenanceWindow[]) => alive && setWindows(Array.isArray(w) ? w : []))
      .catch(() => alive && setWindows([]));
    return () => {
      alive = false;
    };
  }, []);

  if (now === null || !windows) return null;
  const chip = maintenanceChip(windows, now);
  if (!chip) return null;

  return (
    <a href={chip.url} target="_blank" rel="noreferrer" className={`maint-chip${chip.live ? " live" : ""}`}>
      {chip.text}
    </a>
  );
}
