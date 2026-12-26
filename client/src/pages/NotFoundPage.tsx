import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <section className="mx-auto flex max-w-2xl flex-col items-center px-6 pb-16 pt-28 text-center sm:pt-36">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-800">
        404
      </p>
      <h1 className="mt-4 text-4xl font-semibold tracking-tight text-navy-950">
        Page not found
      </h1>
      <p className="mt-4 text-navy-600">
        The page you are looking for does not exist.
      </p>
      <Link
        to="/"
        className="mt-8 rounded-full bg-navy-900 px-6 py-3 text-sm font-medium text-white transition hover:bg-navy-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2"
      >
        Return home
      </Link>
    </section>
  );
}
