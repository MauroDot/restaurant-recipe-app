import Link from "next/link";

export default function PrivacyPage() {
  return (
    <main className="flex flex-1 justify-center bg-zinc-50 px-4 py-12 dark:bg-black">
      <article className="w-full max-w-2xl">
        <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">Mauro Interactive · Updated December 6, 2026</p>
        <h1 className="mb-4 text-3xl font-bold text-black dark:text-zinc-50">
          Restaurant Recipe &amp; Menu Management Privacy Policy
        </h1>
        <div className="flex flex-col gap-6 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
          <section>
            <h2 className="mb-1 font-semibold text-black dark:text-zinc-50">Accounts and kitchen records</h2>
            <p>
              Google Firebase handles sign-in. The app stores your account email, restaurant profile, recipes,
              inventory and purchase records, ratings and feedback, and the invoices and attachments you save.
              We use these records to run your account, organize kitchen work, and show costs and purchase history.
              Records associated with a restaurant can be available to authorized people in that restaurant.
            </p>
          </section>
          <section>
            <h2 className="mb-1 font-semibold text-black dark:text-zinc-50">When you use scanning or recipe features</h2>
            <p>
              If you use invoice scanning, the image or PDF you submit goes to Anthropic&apos;s Claude API to read
              the invoice. Recipe generation sends the ingredient list and options such as cuisine and serving count.
              Recipe improvements send the original recipe and a summary of submitted feedback, including
              relevant written notes. Leave unrelated personal information out of invoices and notes where possible.
              Separately, the app records usage counts to enforce limits on these features.
            </p>
          </section>
          <section>
            <h2 className="mb-1 font-semibold text-black dark:text-zinc-50">Hosting and storage</h2>
            <p>
              Firebase stores account information, app records, and saved invoice files in Google Cloud. Render
              hosts the app and the invoice and recipe-generation services. Vercel hosts the older web address
              while it remains available. Hosting and service providers may process technical information such as
              network addresses and requests to operate, protect, and troubleshoot the service.
            </p>
          </section>
          <section>
            <h2 className="mb-1 font-semibold text-black dark:text-zinc-50">Access, correction, or deletion</h2>
            <p>
              To ask about your information or request access, correction, or deletion, email{" "}
              <a href="mailto:privacy@maurointeractive.com" className="font-medium underline">privacy@maurointeractive.com</a>.
              Include the email used for your account, but don&apos;t send passwords, payment details, or invoice copies.
              Removing a login does not necessarily remove records shared with a restaurant or copies that others
              have already exported.
            </p>
          </section>
        </div>
        <p className="mt-12 text-center text-sm text-zinc-600 dark:text-zinc-400">
          <Link href="/login" className="font-medium underline">Back to login</Link>
          {" · "}
          <a href="https://maurointeractive.com/privacy/" className="font-medium underline">Mauro Interactive privacy directory</a>
        </p>
      </article>
    </main>
  );
}
