import Link from "next/link";

export default function HomePage() {
  return (
    <main className="min-h-screen px-6 py-8">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 border-b border-slate-200 pb-5">
          <p className="text-sm font-semibold text-blue-700">Getaka Concierge</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-normal text-slate-950">
            Staff Operations Workbench
          </h1>
        </header>

        <section className="grid gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold text-slate-950">Manual/Demo Intake</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Capture a Messenger-shaped or demo customer message into the inquiry log.
            </p>
            <Link
              className="mt-4 inline-flex rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
              href="/intake"
            >
              Capture inquiry
            </Link>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold text-slate-950">Inquiry Log</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Review captured inquiries with source, channel, status, timestamp, and config version.
            </p>
            <Link
              className="mt-4 inline-flex rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
              href="/inquiries"
            >
              Open inquiry log
            </Link>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold text-slate-950">Configuration Reference</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Review active business configuration versions, categories, required fields,
              route targets, review rules, and approved guidance.
            </p>
            <Link
              className="mt-4 inline-flex rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
              href="/configuration"
            >
              Open configuration
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
