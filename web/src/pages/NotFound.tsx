import { Link } from "react-router-dom";
import { Container } from "../components/ui";

export default function NotFound() {
  return (
    <Container className="py-24 text-center">
      <p className="text-sm font-semibold text-leaf">404</p>
      <h1 className="mt-2 font-serif text-3xl font-semibold">Page not found</h1>
      <p className="mt-3 text-ink-2">The page you are looking for does not exist.</p>
      <Link to="/" className="mt-6 inline-block rounded-xl bg-ink px-4 py-2 text-sm font-medium text-white">Back to overview</Link>
    </Container>
  );
}
