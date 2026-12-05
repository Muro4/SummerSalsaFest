import { pageMetadata } from "@/lib/metadata";

export const generateMetadata = pageMetadata("info");

export default function Layout({ children }) {
  return children;
}
