import { pageMetadata } from "@/lib/metadata";

export const generateMetadata = pageMetadata("cart");

export default function Layout({ children }) {
  return children;
}
