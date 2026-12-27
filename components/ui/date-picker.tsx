'use client';

import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover';
import {
  cn,
  formatDateInputDisplay,
  formatDateTimeInputDisplay,
  isSundayFirstLocale,
  resolveDateLocale
} from '@/lib/utils';

const emptySubscribe = () => () => {};

function useClientDateLocale(): string {
  return useSyncExternalStore(
    emptySubscribe,
    () => resolveDateLocale(),
    () => 'es-AR'
  );
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toYmd(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function getTodayYmd(): string {
  const now = new Date();
  return toYmd(now.getFullYear(), now.getMonth(), now.getDate());
}

function parseYmd(value: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function parseTime(value: string): { hour: number; minute: number } {
  const m = /T(\d{2}):(\d{2})/.exec(value.trim());
  if (!m) {
    const now = new Date();
    return { hour: now.getHours(), minute: now.getMinutes() };
  }
  return {
    hour: Math.min(23, Math.max(0, Number(m[1]))),
    minute: Math.min(59, Math.max(0, Number(m[2])))
  };
}

function CalendarGrid({
  selectedYmd,
  viewYear,
  viewMonth,
  min,
  locale,
  onPrevMonth,
  onNextMonth,
  onSelect
}: {
  selectedYmd: string;
  viewYear: number;
  viewMonth: number;
  min?: string;
  locale: string;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onSelect: (ymd: string) => void;
}) {
  const todayYmd = getTodayYmd();
  const sundayFirst = isSundayFirstLocale(locale);

  const monthLabel = useMemo(() => {
    const raw = new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(new Date(Date.UTC(viewYear, viewMonth, 1)));
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, [locale, viewYear, viewMonth]);

  const weekdays = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      timeZone: 'UTC'
    });
    // 2024-01-07 is Sunday, 2024-01-08 is Monday
    const startDay = sundayFirst ? 7 : 8;
    return Array.from({ length: 7 }, (_, i) => {
      const label = fmt
        .format(new Date(Date.UTC(2024, 0, startDay + i)))
        .replace('.', '')
        .slice(0, 2);
      return label.charAt(0).toUpperCase() + label.slice(1);
    });
  }, [locale, sundayFirst]);

  const cells = useMemo(() => {
    const firstDow = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const offset = sundayFirst ? firstDow : (firstDow + 6) % 7;
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const out: Array<number | null> = Array(offset).fill(null);
    for (let d = 1; d <= daysInMonth; d += 1) out.push(d);
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [viewYear, viewMonth, sundayFirst]);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={onPrevMonth}
          aria-label="Mes anterior"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="text-sm font-medium">{monthLabel}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={onNextMonth}
          aria-label="Mes siguiente"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center">
        {weekdays.map((wd, idx) => (
          <div
            key={`${wd}-${idx}`}
            className="py-1 text-[11px] font-medium text-muted-foreground"
          >
            {wd}
          </div>
        ))}

        {cells.map((day, idx) => {
          if (day === null) {
            return <div key={`empty-${idx}`} className="h-8" />;
          }
          const ymd = toYmd(viewYear, viewMonth, day);
          const isSelected = ymd === selectedYmd;
          const isToday = ymd === todayYmd;
          const isDisabled = Boolean(min && ymd < min);

          return (
            <button
              key={ymd}
              type="button"
              disabled={isDisabled}
              onClick={() => onSelect(ymd)}
              className={cn(
                'flex h-8 w-full items-center justify-center rounded-md text-xs font-medium tabular-nums transition-colors duration-150',
                isSelected
                  ? 'bg-primary text-primary-foreground'
                  : 'text-foreground hover:bg-secondary',
                isToday && !isSelected && 'ring-1 ring-primary/50',
                isDisabled && 'pointer-events-none opacity-35'
              )}
            >
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DatePicker({
  id,
  value,
  onChange,
  min,
  disabled = false,
  clearable = false,
  placeholder = 'Elegir fecha',
  className
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  disabled?: boolean;
  clearable?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const locale = useClientDateLocale();
  const [open, setOpen] = useState(false);

  const initialParsed = parseYmd(value) ?? parseYmd(getTodayYmd())!;
  const [view, setView] = useState({
    year: initialParsed.year,
    month: initialParsed.month
  });

  const handleOpenChange = (next: boolean) => {
    if (next) {
      const p = parseYmd(value) ?? parseYmd(min || '') ?? parseYmd(getTodayYmd())!;
      setView({ year: p.year, month: p.month });
    }
    setOpen(next);
  };

  const shiftMonth = (delta: number) => {
    setView((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  };

  const display = value ? formatDateInputDisplay(value, locale) : '';
  const todayYmd = getTodayYmd();
  const canPickToday = !min || todayYmd >= min;

  return (
    <div className="relative flex w-full items-center">
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            disabled={disabled}
            className={cn(
              'h-10 w-full justify-start px-3 font-normal tabular-nums',
              !display && 'text-muted-foreground',
              clearable && value && !disabled && 'pr-8',
              className
            )}
          >
            <Calendar className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{display || placeholder}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="z-[60] w-[280px] p-3"
        >
          <CalendarGrid
            selectedYmd={value}
            viewYear={view.year}
            viewMonth={view.month}
            min={min}
            locale={locale}
            onPrevMonth={() => shiftMonth(-1)}
            onNextMonth={() => shiftMonth(1)}
            onSelect={(ymd) => {
              onChange(ymd);
              setOpen(false);
            }}
          />
          <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2">
            {clearable && value ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
              >
                Limpiar
              </Button>
            ) : (
              <span />
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={!canPickToday}
              onClick={() => {
                onChange(todayYmd);
                setOpen(false);
              }}
            >
              Hoy
            </Button>
          </div>
        </PopoverContent>
      </Popover>

      {clearable && value && !disabled && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Limpiar fecha"
          className="absolute right-2 rounded p-0.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

export function DateTimePicker({
  id,
  value,
  onChange,
  disabled = false,
  className
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const locale = useClientDateLocale();
  const [open, setOpen] = useState(false);

  const parsedDate = parseYmd(value) ?? parseYmd(getTodayYmd())!;
  const selectedYmd = toYmd(parsedDate.year, parsedDate.month, parsedDate.day);
  const { hour, minute } = parseTime(value);

  const [view, setView] = useState({
    year: parsedDate.year,
    month: parsedDate.month
  });

  const handleOpenChange = (next: boolean) => {
    if (next) {
      const p = parseYmd(value) ?? parseYmd(getTodayYmd())!;
      setView({ year: p.year, month: p.month });
    }
    setOpen(next);
  };

  const shiftMonth = (delta: number) => {
    setView((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  };

  const updateDateTime = (ymd: string, h: number, m: number) => {
    onChange(`${ymd}T${pad2(h)}:${pad2(m)}`);
  };

  const display = formatDateTimeInputDisplay(value, locale);

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          className={cn(
            'h-10 w-full justify-start px-3 font-normal tabular-nums',
            className
          )}
        >
          <Calendar className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{display}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="z-[60] w-[280px] p-3">
        <CalendarGrid
          selectedYmd={selectedYmd}
          viewYear={view.year}
          viewMonth={view.month}
          locale={locale}
          onPrevMonth={() => shiftMonth(-1)}
          onNextMonth={() => shiftMonth(1)}
          onSelect={(ymd) => updateDateTime(ymd, hour, minute)}
        />
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2.5">
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Hora"
              value={hour}
              onChange={(e) =>
                updateDateTime(selectedYmd, Number(e.target.value), minute)
              }
              className="h-8 rounded-md border border-input bg-card px-2 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {pad2(h)}
                </option>
              ))}
            </select>
            <span className="text-xs text-muted-foreground">:</span>
            <select
              aria-label="Minutos"
              value={minute}
              onChange={(e) =>
                updateDateTime(selectedYmd, hour, Number(e.target.value))
              }
              className="h-8 rounded-md border border-input bg-card px-2 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {MINUTES.map((m) => (
                <option key={m} value={m}>
                  {pad2(m)}
                </option>
              ))}
            </select>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => {
              const now = new Date();
              const ymd = toYmd(now.getFullYear(), now.getMonth(), now.getDate());
              updateDateTime(ymd, now.getHours(), now.getMinutes());
              setView({ year: now.getFullYear(), month: now.getMonth() });
            }}
          >
            Ahora
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
