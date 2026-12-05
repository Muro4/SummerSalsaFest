import { pageMetadata } from "@/lib/metadata";

export const generateMetadata = pageMetadata("gallery");

export default function Layout({ children }) {
  return children;
}
