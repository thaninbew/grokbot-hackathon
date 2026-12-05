import { createCn } from "cn/config"

export const cn = createCn({
  extend: { classGroups: { "font-size": [{ text: ["2xs", "caption", "body", "callout", "headline"] }] } },
})

/** Root-relative URL under the Next basePath (set when deployed under a sub-path), for fetch, img and plain links. */
export function withBasePath(path: string): string {
  return `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${path}`
}
