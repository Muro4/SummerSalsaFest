import { pageMetadata } from "@/lib/metadata";

export const generateMetadata = pageMetadata("login");

export default function Layout({ children }) {
  return children;
}
