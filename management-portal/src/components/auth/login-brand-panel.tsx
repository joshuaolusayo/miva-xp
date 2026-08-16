import { ShieldCheck, MonitorSmartphone, ClipboardCheck } from 'lucide-react';

const HIGHLIGHTS = [
  { icon: ShieldCheck, title: 'Role-based access', desc: 'Fine-grained permissions across every centre and examination.' },
  { icon: MonitorSmartphone, title: 'Live device oversight', desc: 'Monitor connected devices and session health in real time.' },
  { icon: ClipboardCheck, title: 'Full audit trail', desc: 'Every administrative action is logged automatically.' },
];

/** The right-hand marketing/brand panel on the login screen — split out so login/page.tsx stays focused on the form. */
export function LoginBrandPanel() {
  return (
    <div className="hidden lg:block lg:w-[54%] p-4">
      <div
        className="relative h-full w-full rounded-3xl overflow-hidden flex flex-col justify-between p-12 xl:p-16"
        style={{
          background:
            'radial-gradient(120% 120% at 100% 0%, rgba(189,158,127,0.22) 0%, rgba(189,158,127,0) 55%), linear-gradient(160deg, #0d2c48 0%, #082339 55%, #051726 100%)',
        }}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(189,158,127,0.18) 0%, transparent 70%)' }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -left-16 bottom-1/4 h-56 w-56 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(189,158,127,0.1) 0%, transparent 70%)' }}
        />

        <div className="relative">
          <span className="inline-block text-accent text-[11px] font-bold uppercase tracking-[0.25em] mb-4">
            Nationwide CBT Infrastructure
          </span>
          <h2 className="text-white text-3xl xl:text-4xl font-bold tracking-tight leading-tight max-w-md">
            One platform to run every examination centre, everywhere.
          </h2>
          <p className="text-white/45 text-sm mt-4 max-w-sm leading-relaxed">
            Onboard centres, schedule examinations, monitor devices, and keep a complete audit trail — all from a
            single console.
          </p>
        </div>

        <div className="relative space-y-4">
          {HIGHLIGHTS.map((h) => (
            <div key={h.title} className="flex items-start gap-4 rounded-2xl bg-white/[0.04] border border-white/[0.08] p-4">
              <div className="h-9 w-9 rounded-xl flex items-center justify-center flex-shrink-0 bg-accent/15 border border-accent/25">
                <h.icon className="h-4 w-4 text-accent" />
              </div>
              <div>
                <p className="text-white text-sm font-semibold">{h.title}</p>
                <p className="text-white/40 text-xs mt-0.5 leading-relaxed">{h.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
