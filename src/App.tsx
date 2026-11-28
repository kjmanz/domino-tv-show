import { useBroadcastStore } from './store/useBroadcastStore';

export default function App() {
  const courseTitle = useBroadcastStore((s) => s.courseTitle);
  const phase = useBroadcastStore((s) => s.phase);

  return (
    <main className="flex h-full w-full flex-col items-center justify-center bg-slate-950 text-slate-100">
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 px-8 py-6 text-center shadow-2xl">
        <p className="mb-2 inline-block rounded bg-red-600 px-2.5 py-0.5 text-xs font-black tracking-widest text-white">
          LIVE
        </p>
        <h1 className="telop-outline text-2xl font-black tracking-wide text-white">
          THE 史上最大ドミノ倒し
        </h1>
        <p className="mt-2 text-sm text-slate-300">
          {courseTitle} / status: <span className="font-digital">{phase}</span>
        </p>
      </div>
    </main>
  );
}
