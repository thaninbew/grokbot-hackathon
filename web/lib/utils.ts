export { cn } from "cn"

/** Root-relative URL under the Next basePath (set when deployed under a sub-path), for fetch, img and plain links. */
export function withBasePath(path: string): string {
  return `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${path}`
}
