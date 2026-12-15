import Link from "next/link";

export default function NotFound() {
  return (
    <section className="intro">
      <h1>That role isn’t here.</h1>
      <p className="dim">
        It may have closed, or the link is wrong. <Link href="/">See all open roles</Link>
      </p>
    </section>
  );
}
