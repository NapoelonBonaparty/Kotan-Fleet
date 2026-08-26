import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

export function LiveClock() {
  const [time, setTime] = useState<Date>(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Formato idéntico al solicitado: 25 ago 2026 | 6:44:27 PM
  const fechaStr = time
    .toLocaleDateString("es-MX", {
      day: "numeric",
      month: "short",
      year: "numeric",
    })
    .replace(/\./g, "");

  const horaStr = time
    .toLocaleTimeString("es-MX", {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    })
    .toUpperCase();

  return (
    <div
      className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full border border-[#00C04B]/35 bg-[#00C04B]/10 px-2.5 sm:px-3.5 py-1 text-xs sm:text-sm font-bold text-[#00C04B] shadow-xs select-none tracking-tight transition-all hover:bg-[#00C04B]/15 hover:border-[#00C04B]/50"
      title="Hora en tiempo real"
    >
      <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-[#00C04B]" />
      <span className="tabular-nums font-bold">
        <span className="hidden min-[480px]:inline">{fechaStr} | </span>
        {horaStr}
      </span>
    </div>
  );
}
