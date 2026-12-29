import Link from "next/link";
import {
  ArrowLeft,
  Clock,
  Lock,
  Mail,
  MapPin,
  ShieldCheck,
  Users,
} from "lucide-react";

export const CONSENT_VERSION = "2026.1";

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#f4f7f5] px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Sign In</span>
          </Link>
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-900">
            Version {CONSENT_VERSION} • DPDP Act, 2023
          </span>
        </div>

        <article className="overflow-hidden rounded-3xl border border-emerald-200/80 bg-white shadow-sm">
          <header className="bg-gradient-to-r from-emerald-950 via-emerald-900 to-emerald-800 px-6 py-7 text-white sm:px-8">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/20">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold sm:text-2xl">
                  AgriBeat Privacy Notice &amp; DPDP Disclosure
                </h1>
                <p className="mt-1 text-xs text-emerald-100/90">
                  Digital Personal Data Protection Act, 2023 (India) Compliance Statement
                </p>
              </div>
            </div>
          </header>

          <div className="space-y-6 px-6 py-7 text-sm leading-relaxed text-slate-700 sm:px-8">
            <section className="space-y-2">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <Users className="h-4 w-4 text-emerald-700" />
                <span>1. Farmer &amp; Retailer Contact Capture</span>
              </h2>
              <p>
                Authorized field representatives collect farmer and retailer contact
                information—including name, 10-digit mobile number, village/district,
                crop acreage, activity history, and product feedback/complaints—solely
                for agricultural advisory, field visit verification, sales order
                fulfillment, and product quality resolution within your employing
                organization&apos;s tenant workspace.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <MapPin className="h-4 w-4 text-emerald-700" />
                <span>2. Employee GPS &amp; Odometer Logging</span>
              </h2>
              <p>
                AgriBeat captures one-shot GPS coordinates when submitting field
                activities (to verify proximity to assigned villages) and records
                Day Start / Day End odometer readings and optional proof photos for
                travel tracking and reimbursement verification. Continuous background
                GPS tracking is <strong>not</strong> performed.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <Lock className="h-4 w-4 text-emerald-700" />
                <span>3. Security, Storage &amp; Access Controls</span>
              </h2>
              <ul className="list-disc space-y-1 pl-5 text-slate-700">
                <li>
                  All data is strictly isolated by organization tenant (
                  <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">
                    company_id
                  </code>
                  ) using signed HttpOnly sessions and server-verified role controls.
                </li>
                <li>
                  Uploaded proof photos (odometer and product complaints) are stored in
                  a <strong>private bucket</strong> and served only via short-lived
                  signed URLs to authorized personnel.
                </li>
                <li>
                  Sensitive actions (device resets, employee deactivation, status
                  changes, and bulk data exports) are recorded in immutable audit logs.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <Clock className="h-4 w-4 text-emerald-700" />
                <span>4. Retention Windows</span>
              </h2>
              <div className="overflow-hidden rounded-2xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 font-bold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Data Category</th>
                      <th className="px-4 py-2.5">Retention Period</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        Farmer &amp; Retailer Visits / Activity Logs
                      </td>
                      <td className="px-4 py-2.5">Up to 36 months from last activity</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        Employee Odometer &amp; Proof Photos
                      </td>
                      <td className="px-4 py-2.5">Up to 24 months (or payroll audit window)</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        Product Quality Complaints
                      </td>
                      <td className="px-4 py-2.5">Up to 36 months for QA &amp; batch traceability</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        Security &amp; Export Audit Logs
                      </td>
                      <td className="px-4 py-2.5">Minimum 12 months (up to 36 months)</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-emerald-950">
                <Mail className="h-4 w-4 text-emerald-700" />
                <span>5. Data Rights &amp; Grievance Contact</span>
              </h2>
              <p className="text-xs text-emerald-900">
                Under the DPDP Act, 2023, you may request access, correction, erasure,
                or withdrawal of consent for your personal data. Contact your
                organization administrator or the AgriBeat Privacy Office at{" "}
                <a
                  href="mailto:privacy@agribeat.app"
                  className="font-bold underline"
                >
                  privacy@agribeat.app
                </a>{" "}
                with your registered mobile number and organization name. Requests are
                acknowledged within 72 hours and resolved within 30 days.
              </p>
            </section>
          </div>
        </article>
      </div>
    </main>
  );
}
