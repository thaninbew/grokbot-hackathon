export { cn } from "cn"

/** Root-relative URL under the Next basePath (set for tailnet previews), for fetch, img and plain links. */
export function withBasePath(path: string): string {
  return `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${path}`
}
