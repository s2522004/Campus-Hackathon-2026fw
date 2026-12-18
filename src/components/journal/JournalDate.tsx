import { stampDays } from "@/domain/journal";
import type { TaskLog } from "@/domain/types";

const weekdays = "日月火水木金土";
const dayName = (d:string) => weekdays[new Date(d+"T12:00:00").getDay()];

export function FlowerSeal({small=false}: {small?:boolean}) {
  return <svg viewBox="0 0 64 64" aria-hidden="true" className={`flower-seal ${small ? "size-7" : "w-full max-w-12"}`}>
    <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <path strokeWidth="2.5" strokeDasharray="68 2 31 1 80" d="M31 3C48 2 61 15 61 31S49 61 32 61 3 48 3 32 15 4 31 3Z"/>
      <circle cx="32" cy="32" r="25" strokeDasharray="1 4" strokeWidth="1.6"/>
      {Array.from({length:8},(_,i) => <path key={i} transform={`rotate(${i*45} 32 32)`}
        strokeWidth="2.4" d="M28 22Q23 10 32 10Q41 10 36 22" />)}
      <path d="m24 32 6 6 11-13" strokeWidth="4"/>
    </g>
  </svg>;
}

export function JournalDate({today,logs,userId,total,done}: {
  today:string; logs:TaskLog[]; userId:string; total:number; done:number;
}) {
  const days = stampDays(today,logs,userId);
  const [year,month,date] = today.split("-");
  return <section aria-label="今日の手帳" className="journal-sheet grid items-center gap-4 px-4 py-5 sm:px-7 lg:grid-cols-[2fr_3fr] lg:gap-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <time dateTime={today} className="flex items-center gap-3 text-indigo-900">
        <span className="journal-title text-5xl font-bold tracking-tight sm:text-6xl">{date}</span>
        <span className="grid gap-0.5">
          <span className="text-xs font-semibold tracking-wider">{year}年 {Number(month)}月</span>
          <span className="journal-title text-xl font-bold">{dayName(today)}曜日</span>
        </span>
      </time>
      <a href="#today-tasks" className="grid min-h-11 content-center justify-items-end text-indigo-800">
        <span className="text-xs font-semibold">今日やること ↓</span>
        <span className="text-sm font-bold">{total ? done===total ? "すべて完了" : `残り ${total-done} 件` : "予定なし"}</span>
      </a>
    </div>
    <div className="border-t border-dashed border-indigo-200 pt-3 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-1 text-xs">
        <h2 className="font-bold tracking-wider text-indigo-800">7日間の足あと</h2>
        <span className="text-slate-600">1つできたら花印</span>
      </div>
      <ol className="grid grid-cols-7 gap-1 text-center">
        {days.map(({day,marked}) => <li key={day} aria-current={day===today ? "date" : undefined}
          className="grid min-w-0 justify-items-center gap-1 text-xs text-slate-600 aria-[current=date]:font-bold aria-[current=date]:text-indigo-800">
          <span>{Number(day.slice(8))}<span className="hidden min-[390px]:inline"> {dayName(day)}</span></span>
          <span className="relative grid aspect-square w-full max-w-12 place-items-center">
            <span className="sr-only">{marked ? "達成あり" : "達成記録なし"}</span>
            {marked ? <FlowerSeal/> : <span className="block size-[85%] rounded-full border border-dashed border-indigo-300" />}
          </span>
          {day===today && <span className="h-0.5 w-5 bg-indigo-600"/>}
        </li>)}
      </ol>
    </div>
  </section>;
}
