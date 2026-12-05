import Image from "next/image"
import { ImageIcon } from "lucide-react"

export function HeroBackdrop({ src }: { src?: string }) {
  return (
    <div aria-hidden="true" className="absolute inset-0 -z-10 h-svh min-h-[680px] overflow-hidden bg-[#060a14]">
      {src ? (
        <Image src={src} alt="" fill priority className="object-cover" />
      ) : (
        <>
          <div className="absolute inset-0 bg-linear-160 from-[#060a14] via-[#121826] to-[#1f2937]" />
          <div className="absolute right-6 bottom-[56%] flex items-center gap-2 rounded-lg border border-dashed border-white/25 px-3 py-2 font-mono text-xs text-white/50">
            <ImageIcon className="size-4" />
            Hero image
          </div>
        </>
      )}
      <div className="absolute inset-0 backdrop-blur-[18px] [mask-image:linear-gradient(to_bottom,transparent_45%,#000_68%)]" />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(255_255_255/0)_50%,rgb(244_244_245/0.45)_63%,rgb(255_255_255/0.9)_78%,#fff_88%)] dark:bg-[linear-gradient(to_bottom,rgb(11_11_12/0)_50%,rgb(11_11_12/0.6)_70%,#0b0b0c_88%)]" />
    </div>
  )
}
